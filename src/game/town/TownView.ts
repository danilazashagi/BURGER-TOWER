// Burger Town view-window helpers (perf): the ground rectangle the camera sees, prop-instance culling to that
// window, a shadow frustum fitted to it, static merging of business stages, and the occluder fade (welcome arch).
// The camera pose relative to the follow focus is fixed (fixed yaw / pitch / distance), so the view rectangle and
// the shadow extents are computed once per resize and then only translated. Nothing here allocates per frame.

import * as THREE from 'three';

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/**
 * Ground rectangle seen by `camera` (already placed and looking at `focus`), relative to the focus:
 * [minX, minZ, maxX, maxZ]. Rays that do not hit the ground are clamped to `far` metres.
 */
export function viewRectRel(camera: THREE.PerspectiveCamera, focus: THREE.Vector3, out: number[], far = 80): void {
  camera.updateMatrixWorld();
  out[0] = out[1] = Infinity;
  out[2] = out[3] = -Infinity;
  for (const [cx, cy] of CORNERS) {
    tmpV.set(cx, cy, 0.5).unproject(camera).sub(camera.position).normalize();
    const t = tmpV.y < -0.05 ? -camera.position.y / tmpV.y : far;
    const x = camera.position.x + tmpV.x * Math.min(t, far) - focus.x;
    const z = camera.position.z + tmpV.z * Math.min(t, far) - focus.z;
    out[0] = Math.min(out[0], x); out[1] = Math.min(out[1], z);
    out[2] = Math.max(out[2], x); out[3] = Math.max(out[3], z);
  }
}

/**
 * Fits the directional shadow camera to a world rectangle (+ casters up to `height`), given the light offset from
 * its target. Extents are snapped to 2 m so a resize never shimmers mid-walk.
 */
export function fitShadow(sun: THREE.DirectionalLight, lightOffset: THREE.Vector3, rect: readonly number[], targetX: number, targetZ: number, height: number): void {
  // light view matrix at the origin-relative pose (target at 0)
  tmpM.lookAt(lightOffset, tmpV2.set(0, 0, 0), THREE.Object3D.DEFAULT_UP).setPosition(lightOffset).invert();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, zMin = Infinity, zMax = -Infinity;
  for (let i = 0; i < 8; i++) {
    tmpV.set((i & 1 ? rect[2] : rect[0]) - targetX, i & 4 ? height : 0, (i & 2 ? rect[3] : rect[1]) - targetZ).applyMatrix4(tmpM);
    x0 = Math.min(x0, tmpV.x); x1 = Math.max(x1, tmpV.x);
    y0 = Math.min(y0, tmpV.y); y1 = Math.max(y1, tmpV.y);
    zMin = Math.min(zMin, tmpV.z); zMax = Math.max(zMax, tmpV.z);
  }
  const s = (v: number, up: boolean): number => (up ? Math.ceil(v / 2) : Math.floor(v / 2)) * 2;
  const sc = sun.shadow.camera;
  sc.left = s(x0, false); sc.right = s(x1, true); sc.bottom = s(y0, false); sc.top = s(y1, true);
  sc.near = Math.max(0.5, -zMax - 20);
  sc.far = -zMin + 4;
  sc.updateProjectionMatrix();
}

/**
 * Fits the shadow camera to what the camera can actually see: the view frustum cut to the slab y 0…`height`
 * (each corner ray where it crosses y = height and the ground; rays are clamped to `far`), plus `pad` metres in
 * light space for PCF taps and casters at the window edge. Casters between the sun and that volume share its
 * light-space x / y, and `near` reaches 20 m further toward the sun. Relative to the focus (the pose is fixed).
 */
export function fitShadowToView(sun: THREE.DirectionalLight, lightOffset: THREE.Vector3, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, height: number, pad: number, far = 80): void {
  camera.updateMatrixWorld();
  tmpM.lookAt(lightOffset, tmpV2.set(0, 0, 0), THREE.Object3D.DEFAULT_UP).setPosition(lightOffset).invert();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, zMin = Infinity, zMax = -Infinity;
  const cy = camera.position.y;
  for (const [cx, cz] of CORNERS) {
    tmpV.set(cx, cz, 0.5).unproject(camera).sub(camera.position).normalize();
    for (const h of [0, height]) {
      // ray parameter where it crosses y = h (above the camera or never: clamp to far)
      const t = tmpV.y < -0.02 && cy > h ? Math.min(far, (h - cy) / tmpV.y) : far;
      tmpV2.set(camera.position.x + tmpV.x * t - focus.x, cy + tmpV.y * t, camera.position.z + tmpV.z * t - focus.z).applyMatrix4(tmpM);
      x0 = Math.min(x0, tmpV2.x); x1 = Math.max(x1, tmpV2.x);
      y0 = Math.min(y0, tmpV2.y); y1 = Math.max(y1, tmpV2.y);
      zMin = Math.min(zMin, tmpV2.z); zMax = Math.max(zMax, tmpV2.z);
    }
  }
  const s = (v: number, up: boolean): number => (up ? Math.ceil(v / 2) : Math.floor(v / 2)) * 2;
  const sc = sun.shadow.camera;
  sc.left = s(x0 - pad, false); sc.right = s(x1 + pad, true); sc.bottom = s(y0 - pad, false); sc.top = s(y1 + pad, true);
  sc.near = Math.max(0.5, -zMax - 20);
  sc.far = -zMin + 4;
  sc.updateProjectionMatrix();
}

interface CullSet { ims: THREE.InstancedMesh[]; mats: Float32Array[]; xs: Float32Array; zs: Float32Array; r: Float32Array }

/**
 * Keeps big instanced prop sets (trees, hedges, lamps…) down to the instances inside the view window. All
 * matrices are stored once; a refresh compacts the visible ones to the front of each InstancedMesh (count),
 * only when the window has moved by more than `step` metres.
 */
export class PropCuller {
  private sets: CullSet[] = [];
  private last = [NaN, NaN, NaN, NaN];
  private step = 1.5;
  total = 0;
  shown = 0;

  /** `placements` = [x, y, z, yawDeg, scale] * n; `ims` already hold every instance. `r` = footprint radius. */
  add(ims: THREE.InstancedMesh[], placements: readonly number[], radius: number): void {
    const n = placements.length / 5;
    const xs = new Float32Array(n), zs = new Float32Array(n), r = new Float32Array(n);
    for (let i = 0; i < n; i++) { xs[i] = placements[i * 5]; zs[i] = placements[i * 5 + 2]; r[i] = radius * (placements[i * 5 + 4] || 1); }
    const mats = ims.map((im) => new Float32Array(im.instanceMatrix.array as Float32Array));
    for (const im of ims) {
      im.frustumCulled = false; // the window cull replaces it (the full-set bounding sphere would always pass)
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.sets.push({ ims, mats, xs, zs, r });
    this.total += n;
  }

  /** World rect [minX, minZ, maxX, maxZ]. */
  cull(x0: number, z0: number, x1: number, z1: number, force = false): void {
    const L = this.last;
    if (!force && Math.abs(L[0] - x0) < this.step && Math.abs(L[1] - z0) < this.step && Math.abs(L[2] - x1) < this.step && Math.abs(L[3] - z1) < this.step) return;
    // refresh with a half-step margin so the next refresh happens before anything pops at the edge
    const m = this.step;
    L[0] = x0; L[1] = z0; L[2] = x1; L[3] = z1;
    this.shown = 0;
    for (const s of this.sets) {
      let c = 0;
      const n = s.xs.length;
      for (let i = 0; i < n; i++) {
        const r = s.r[i] + m;
        if (s.xs[i] < x0 - r || s.xs[i] > x1 + r || s.zs[i] < z0 - r || s.zs[i] > z1 + r) continue;
        if (c !== i) for (let k = 0; k < s.ims.length; k++) (s.ims[k].instanceMatrix.array as Float32Array).set(s.mats[k].subarray(i * 16, i * 16 + 16), c * 16);
        c++;
      }
      for (const im of s.ims) {
        im.count = c;
        im.visible = c > 0;
        if (c) { im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, c * 16); im.instanceMatrix.needsUpdate = true; }
      }
      this.shown += c;
    }
  }

  /** Every instance visible (GPU warm-up). */
  showAll(): void {
    for (const s of this.sets) for (let k = 0; k < s.ims.length; k++) {
      const im = s.ims[k];
      (im.instanceMatrix.array as Float32Array).set(s.mats[k]);
      im.count = s.xs.length;
      im.visible = true;
      im.instanceMatrix.clearUpdateRanges();
      im.instanceMatrix.needsUpdate = true;
    }
    this.last[0] = NaN;
  }
}

/**
 * Merges the static meshes under `node` into one mesh per material (positions / normals / uvs / colors baked to
 * `node` space). Children matched by `keep` (spinners, bobbers, crowd, skinned) stay as they are. Returns the
 * number of draw calls saved.
 */
export function mergeStatic(node: THREE.Object3D, keep: (o: THREE.Object3D) => boolean): number {
  node.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const groups = new Map<string, { mat: THREE.Material; meshes: THREE.Mesh[]; cast: boolean }>();
  const visit = (o: THREE.Object3D): void => {
    for (const c of o.children) {
      if (keep(c)) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m.visible) {
        const g = m.geometry;
        const sig = `${m.material.uuid}|${g.index ? 'i' : 'n'}|${['normal', 'uv', 'color'].filter((a) => g.getAttribute(a)).join(',')}`;
        let e = groups.get(sig);
        if (!e) { e = { mat: m.material, meshes: [], cast: false }; groups.set(sig, e); }
        e.meshes.push(m);
        e.cast ||= m.castShadow;
      }
      visit(c);
    }
  };
  visit(node);
  let saved = 0;
  for (const [sig, e] of groups) {
    if (e.meshes.length < 2) continue;
    const attrs = sig.split('|')[2].split(',').filter(Boolean);
    let nv = 0, ni = 0;
    for (const m of e.meshes) { nv += m.geometry.getAttribute('position').count; ni += m.geometry.index ? m.geometry.index.count : 0; }
    const pos = new Float32Array(nv * 3);
    const nor = attrs.includes('normal') ? new Float32Array(nv * 3) : null;
    const uv = attrs.includes('uv') ? new Float32Array(nv * 2) : null;
    const colSize = attrs.includes('color') ? e.meshes[0].geometry.getAttribute('color').itemSize : 0;
    const col = colSize ? new Float32Array(nv * colSize) : null;
    const idx = ni ? (nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)) : null;
    let vo = 0, io = 0;
    const nm = new THREE.Matrix3();
    for (const m of e.meshes) {
      const g = m.geometry;
      const xf = tmpM.multiplyMatrices(inv, m.matrixWorld);
      nm.getNormalMatrix(xf);
      const P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'), C = g.getAttribute('color');
      if (C && C.itemSize !== colSize) continue;
      for (let i = 0; i < P.count; i++) {
        tmpV.fromBufferAttribute(P, i).applyMatrix4(xf).toArray(pos, (vo + i) * 3);
        if (nor && N) tmpV.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, (vo + i) * 3);
        if (uv && U) { uv[(vo + i) * 2] = U.getX(i); uv[(vo + i) * 2 + 1] = U.getY(i); }
        if (col && C) for (let k = 0; k < colSize; k++) col[(vo + i) * colSize + k] = C.getComponent(i, k);
      }
      if (idx && g.index) { for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo; io += g.index.count; }
      vo += P.count;
      m.removeFromParent();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, vo * 3), 3));
    if (nor) geo.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, vo * 3), 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv.subarray(0, vo * 2), 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, vo * colSize), colSize));
    if (idx) geo.setIndex(new THREE.BufferAttribute(idx.subarray(0, io), 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, e.mat);
    mesh.name = `${node.name}_merged`;
    mesh.castShadow = e.cast;
    mesh.receiveShadow = true;
    node.add(mesh);
    saved += e.meshes.length - 1;
  }
  return saved;
}

/**
 * Fades an occluder (the Old Town welcome arch) while it sits between the camera and the player. Its materials
 * are cloned and made transparent once at load, so a fade never recompiles a program.
 */
export class Occluder {
  private mats: THREE.Material[] = [];
  private box = new THREE.Box3();
  private a = 1;
  constructor(readonly node: THREE.Object3D, private minOpacity = 0.22) {
    node.updateWorldMatrix(true, true);
    this.box.setFromObject(node);
    const map = new Map<THREE.Material, THREE.Material>();
    node.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      let c = map.get(m.material);
      if (!c) { c = m.material.clone(); c.transparent = true; map.set(m.material, c); this.mats.push(c); }
      m.material = c;
    });
  }

  /** Camera and player ground positions (world); dt for the exponential fade. */
  update(dt: number, cam: THREE.Vector3, px: number, pz: number): void {
    const b = this.box;
    // fades while it stands between the camera and a player close behind it (it then covers the player or the
    // ground right in front of them; on portrait the arch fills the bottom of the screen)
    const hit = px > b.min.x - 1.5 && px < b.max.x + 1.5 && b.max.z > pz - 0.5 && b.min.z < cam.z && b.min.z - pz < 9;
    const to = hit ? this.minOpacity : 1;
    this.a += (to - this.a) * (1 - Math.exp(-dt * 10));
    if (Math.abs(this.a - to) < 0.005) this.a = to;
    const op = this.a;
    for (const m of this.mats) { m.opacity = op; m.depthWrite = op > 0.99; }
  }
}
