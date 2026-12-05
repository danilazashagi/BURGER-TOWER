// Shadow-only proxies (load time). A boxy part (every vertex within a bevel depth of its bounding box surface, and
// nearly the box's volume) casts the same shadow as a plain box, so its bevelled triangles are replaced by 12 box triangles in the shadow
// pass; touching boxes with the same cross-section merge. Every other part (spheres, cylinders, slopes, welded
// shapes) is copied exactly, so no visible shadow changes shape. The proxy is one mesh on SHADOW_LAYER: the main
// camera (layer 0) never draws it, the sun's shadow camera (layers 0 + 1) does; the source meshes stop casting.

import * as THREE from 'three';

export const SHADOW_LAYER = 1;

const frontMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
frontMat.name = 'shadowProxy';
const doubleMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
doubleMat.name = 'shadowProxy2';

/** Dev A/B: `?noshadowproxy` keeps the source meshes casting. */
const OFF = typeof location !== 'undefined' && /[?&]noshadowproxy\b/.test(location.search);

export interface ProxyStats { srcTris: number; proxyTris: number; boxes: number; keptTris: number; prismTris: number; ms: number }

/** Max bevel / chamfer depth a box may fill (m). */
const EPS = 0.05;
/** Min volume share of its bounding box for a part to count as a box. */
const VOL_MIN = 0.85;
/** Prisms: triangles not parallel to the axis (caps, end bevels) must lie this close to an end (m). */
const END = 0.2;

const tmpM = new THREE.Matrix4();
const v = new THREE.Vector3();

/**
 * Builds the proxy of every shadow-casting mesh under `root` that `accept` allows, adds it to `root` and turns
 * their castShadow off. Returns null (and changes nothing) when there is nothing to replace.
 */
export function addShadowProxy(root: THREE.Object3D, accept: (m: THREE.Mesh) => boolean, stats?: ProxyStats): THREE.Object3D | null {
  if (OFF) return null;
  const t0 = performance.now();
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (!m.castShadow || Array.isArray(m.material) || !m.layers.isEnabled(0) || !accept(m)) return;
    meshes.push(m);
  });
  if (!meshes.length) return null;

  // triangles in root space (+ a double-sided flag per triangle)
  let nt = 0;
  for (const m of meshes) { const g = m.geometry; nt += (g.index ? g.index.count : g.getAttribute('position').count) / 3; }
  const P = new Float32Array(nt * 9);
  const dbl = new Uint8Array(nt);
  let t = 0;
  for (const m of meshes) {
    const g = m.geometry, pos = g.getAttribute('position'), idx = g.index;
    tmpM.multiplyMatrices(inv, m.matrixWorld);
    const ds = (m.material as THREE.Material).side !== THREE.FrontSide ? 1 : 0;
    const flip = tmpM.determinant() < 0; // mirrored part: keep the outward winding
    const n = (idx ? idx.count : pos.count) / 3;
    for (let i = 0; i < n; i++, t++) {
      dbl[t] = ds;
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i * 3 + k) : i * 3 + k).applyMatrix4(tmpM);
        const kk = flip && k > 0 ? 3 - k : k;
        P[t * 9 + kk * 3] = v.x; P[t * 9 + kk * 3 + 1] = v.y; P[t * 9 + kk * 3 + 2] = v.z;
      }
    }
  }

  // connected parts: weld positions (2 mm), union-find over triangles' corners
  const ids = new Map<number, number>();
  const vid = new Int32Array(nt * 3);
  for (let i = 0; i < nt * 3; i++) {
    const qx = Math.round(P[i * 3] * 500) + 65536, qy = Math.round(P[i * 3 + 1] * 500) + 65536, qz = Math.round(P[i * 3 + 2] * 500) + 65536;
    const key = (qx * 131072 + qy) * 131072 + qz;
    let id = ids.get(key);
    if (id === undefined) { id = ids.size; ids.set(key, id); }
    vid[i] = id;
  }
  const par = new Int32Array(ids.size);
  for (let i = 0; i < par.length; i++) par[i] = i;
  const find = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < nt; i++) {
    const a = find(vid[i * 3]), b = find(vid[i * 3 + 1]), c = find(vid[i * 3 + 2]);
    par[b] = a; par[find(c)] = a;
  }
  const comps = new Map<number, number[]>();
  for (let i = 0; i < nt; i++) {
    const r = find(vid[i * 3]);
    let l = comps.get(r);
    if (!l) { l = []; comps.set(r, l); }
    l.push(i);
  }

  const boxes: number[][] = []; // [minx, miny, minz, maxx, maxy, maxz, doubleSided]
  const keep: number[] = [];
  const prisms: number[][] = [[], []]; // rebuilt prism triangles (9 floats each) per double-sided flag
  // the box a part can be replaced by: [x0, y0, z0, x1, y1, z1, doubleSided], or null. A box with bevels /
  // chamfers up to `eps` deep: every corner within eps of the box surface and nearly the box's volume (rejects
  // spheres, cylinders, wedges, shells and open pieces). Max error = eps, about 2 px at the plaza camera.
  const boxOf = (tris: number[]): number[] | null => {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, ds = 0;
    for (const i of tris) {
      ds |= dbl[i];
      for (let k = 0; k < 3; k++) {
        const o = i * 9 + k * 3;
        x0 = Math.min(x0, P[o]); x1 = Math.max(x1, P[o]);
        y0 = Math.min(y0, P[o + 1]); y1 = Math.max(y1, P[o + 1]);
        z0 = Math.min(z0, P[o + 2]); z1 = Math.max(z1, P[o + 2]);
      }
    }
    const minE = Math.min(x1 - x0, y1 - y0, z1 - z0);
    const eps = Math.min(EPS, Math.max(0.004, 0.4 * minE));
    if (tris.length < 10 || minE <= 0.02) return null;
    for (const i of tris) {
      for (let k = 0; k < 3; k++) {
        const o = i * 9 + k * 3;
        const d = Math.min(P[o] - x0, x1 - P[o], P[o + 1] - y0, y1 - P[o + 1], P[o + 2] - z0, z1 - P[o + 2]);
        if (d > eps) return null;
      }
    }
    // volume by the divergence theorem: an open bottom (at y0) adds nothing
    if (Math.abs(volumeOf(P, tris, y0)) < VOL_MIN * (x1 - x0) * (y1 - y0) * (z1 - z0)) return null;
    return [x0, y0, z0, x1, y1, z1, ds];
  };
  for (const tris of comps.values()) {
    const box = boxOf(tris);
    if (box) { boxes.push(box); continue; }
    // a welded chain of blocks (wall courses, posts): split at the planes of its end faces along the long axis
    // and replace every closed block that is a box; the rest stays exact
    const split = splitAlongCaps(P, tris);
    if (split) {
      const got = split.map((g) => boxOf(g));
      if (got.some((b2) => b2)) {
        got.forEach((b2, k) => { if (b2) boxes.push(b2); else for (const i of split[k]) keep.push(i); });
        continue;
      }
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let ds = 0;
    for (const i of tris) { ds |= dbl[i]; for (let k = 0; k < 9; k++) { const c = P[i * 9 + k]; if (c < lo[k % 3]) lo[k % 3] = c; if (c > hi[k % 3]) hi[k % 3] = c; } }
    const pr = prism(P, tris, lo, hi);
    if (pr && pr.length < tris.length * 9) for (const f of pr) prisms[ds].push(f);
    else for (const i of tris) keep.push(i);
  }
  if (!boxes.length && !prisms[0].length && !prisms[1].length) return null;

  // merge touching boxes with the same cross-section (their union is exactly the merged box)
  const same = (a: number, b: number) => Math.abs(a - b) < 0.006;
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < boxes.length; i++) {
      const A = boxes[i];
      for (let j = i + 1; j < boxes.length; j++) {
        const B = boxes[j];
        if (A[6] !== B[6] || !same(A[1], B[1]) || !same(A[4], B[4])) continue;
        let axis = -1;
        if (same(A[2], B[2]) && same(A[5], B[5]) && A[0] <= B[3] + 0.01 && B[0] <= A[3] + 0.01) axis = 0;
        else if (same(A[0], B[0]) && same(A[3], B[3]) && A[2] <= B[5] + 0.01 && B[2] <= A[5] + 0.01) axis = 2;
        if (axis < 0) continue;
        A[axis] = Math.min(A[axis], B[axis]); A[axis + 3] = Math.max(A[axis + 3], B[axis + 3]);
        boxes.splice(j, 1);
        changed = true;
        j--;
      }
    }
  }

  const build = (double: number): THREE.Mesh | null => {
    const bs = boxes.filter((b) => b[6] === double);
    const ks = keep.filter((i) => dbl[i] === double);
    const pr = prisms[double];
    if (!bs.length && !ks.length && !pr.length) return null;
    const out = new Float32Array((bs.length * 12 + ks.length) * 9 + pr.length);
    let o = 0;
    const quad = (a: number[], b: number[], c: number[], d: number[]) => { for (const p of [a, b, c, a, c, d]) { out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2]; } };
    for (const [x0, y0, z0, x1, y1, z1] of bs) {
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // +z
      quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); // -z
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); // +x
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // -x
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); // +y
      quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // -y
    }
    for (const i of ks) for (let k = 0; k < 9; k++) out[o++] = P[i * 9 + k];
    for (const f of pr) out[o++] = f;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(out, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, double ? doubleMat : frontMat);
    m.name = '_shadow_proxy';
    m.castShadow = true;
    m.receiveShadow = false;
    m.layers.set(SHADOW_LAYER);
    return m;
  };
  const group = new THREE.Group();
  group.name = '_shadow_proxy';
  for (const d of [0, 1]) { const m = build(d); if (m) group.add(m); }
  // root space: the proxy is a child of root with an identity transform
  group.userData.sources = meshes; // dev A/B (TownScene.debugShadowAB)
  root.add(group);
  for (const m of meshes) m.castShadow = false;
  if (stats) {
    stats.ms += performance.now() - t0;
    stats.srcTris += nt;
    stats.boxes += boxes.length;
    stats.keptTris += keep.length;
    stats.prismTris += (prisms[0].length + prisms[1].length) / 9;
    stats.proxyTris += boxes.length * 12 + keep.length + (prisms[0].length + prisms[1].length) / 9;
  }
  return group;
}

/**
 * Splits a part along its longest axis at the planes of its axis-facing faces (the touching end faces of welded
 * blocks). Each piece must lie inside its own slab (no triangle crossing a plane); null if there is nothing to
 * split or a triangle crosses.
 */
function splitAlongCaps(P: Float32Array, tris: number[]): number[][] | null {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of tris) for (let k = 0; k < 9; k++) { const c = P[i * 9 + k]; if (c < lo[k % 3]) lo[k % 3] = c; if (c > hi[k % 3]) hi[k % 3] = c; }
  const a = hi[0] - lo[0] >= hi[1] - lo[1] && hi[0] - lo[0] >= hi[2] - lo[2] ? 0 : hi[1] - lo[1] >= hi[2] - lo[2] ? 1 : 2;
  const planes: number[] = [];
  for (const i of tris) {
    const o = i * 9;
    const c0 = P[o + a];
    if (Math.abs(P[o + 3 + a] - c0) > 0.001 || Math.abs(P[o + 6 + a] - c0) > 0.001) continue;
    if (c0 - lo[a] < 0.01 || hi[a] - c0 < 0.01) continue;
    if (!planes.some((p) => Math.abs(p - c0) < 0.002)) planes.push(c0);
    if (planes.length > 256) return null;
  }
  if (!planes.length) return null;
  planes.sort((x, y) => x - y);
  const groups: number[][] = planes.map(() => []);
  groups.push([]);
  for (const i of tris) {
    const o = i * 9;
    const c = (P[o + a] + P[o + 3 + a] + P[o + 6 + a]) / 3;
    let g = 0;
    while (g < planes.length && c > planes[g] + 0.0005) g++;
    // a face lying on a plane belongs to the block on its outward side: decided by its normal
    if (g < planes.length && Math.abs(c - planes[g]) <= 0.0005) {
      const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2];
      const bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
      const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx][a];
      if (n < 0) g++; // faces −a: the end face of the block after the plane
    }
    const from = g === 0 ? lo[a] : planes[g - 1], to = g === planes.length ? hi[a] : planes[g];
    for (let k = 0; k < 3; k++) { const v2 = P[o + k * 3 + a]; if (v2 < from - 0.002 || v2 > to + 0.002) return null; }
    groups[g].push(i);
  }
  return groups.filter((g) => g.length);
}

/** Volume of a triangle list (9 floats each) relative to the plane y = y0 (divergence theorem over (y − y0) n_y). */
function volumeOf(P: ArrayLike<number>, tris: Iterable<number>, y0: number): number {
  let vol = 0;
  for (const i of tris) {
    const o = i * 9;
    const ax = P[o + 3] - P[o], az = P[o + 5] - P[o + 2];
    const bx = P[o + 6] - P[o], bz = P[o + 8] - P[o + 2];
    vol += ((P[o + 1] + P[o + 4] + P[o + 7]) / 3 - y0) * (az * bx - ax * bz) * 0.5;
  }
  return vol;
}

/**
 * A straight extrusion along one axis (a long moulded wall rail, subdivided along its length, ends open or capped):
 * every triangle is either parallel to the axis or part of an end (cap, end bevels within END of it), and each
 * profile edge is covered exactly once over its span. The same surface is then one quad per profile edge plus the
 * original end triangles.
 * Returns the rebuilt triangles, or null when the part is not such a prism.
 */
function prism(P: Float32Array, tris: number[], lo: number[], hi: number[]): number[] | null {
  const q = (v: number) => Math.round(v * 500);
  const nrm = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, w = (a + 2) % 3;
    const L = hi[a] - lo[a];
    if (L < 1) continue; // only long parts gain anything
    const caps: number[] = [];
    const edges = new Map<string, { pu: number; pw: number; qu: number; qw: number; area: number; nu: number; nw: number; a0: number; a1: number }>();
    let ok = true;
    for (const i of tris) {
      const o = i * 9;
      const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2];
      const bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
      nrm[0] = ay * bz - az * by; nrm[1] = az * bx - ax * bz; nrm[2] = ax * by - ay * bx;
      const len = Math.hypot(nrm[0], nrm[1], nrm[2]);
      if (len < 1e-9) continue;
      const na = nrm[a] / len;
      if (Math.abs(na) > 0.002) {
        // end caps and their bevels: kept exactly, but only near the two ends
        for (let k = 0; k < 3; k++) { const c = P[o + k * 3 + a]; if (c - lo[a] > END && hi[a] - c > END) { ok = false; break; } }
        if (!ok) break;
        caps.push(i);
        continue;
      }
      // parallel to the axis: its cross-section is a segment; take the two extreme projected corners
      let best = -1, bi = 0, bj = 1;
      for (let k = 0; k < 3; k++) for (let m = k + 1; m < 3; m++) {
        const d = Math.hypot(P[o + k * 3 + u] - P[o + m * 3 + u], P[o + k * 3 + w] - P[o + m * 3 + w]);
        if (d > best) { best = d; bi = k; bj = m; }
      }
      if (best < 0.002) { ok = false; break; }
      let pu = P[o + bi * 3 + u], pw = P[o + bi * 3 + w], qu = P[o + bj * 3 + u], qw = P[o + bj * 3 + w];
      if (q(pu) > q(qu) || (q(pu) === q(qu) && q(pw) > q(qw))) { [pu, qu] = [qu, pu]; [pw, qw] = [qw, pw]; }
      const key = `${q(pu)},${q(pw)},${q(qu)},${q(qw)}`;
      let e = edges.get(key);
      if (!e) { e = { pu, pw, qu, qw, area: 0, nu: 0, nw: 0, a0: Infinity, a1: -Infinity }; edges.set(key, e); }
      e.area += len / 2;
      for (let k = 0; k < 3; k++) { const c = P[o + k * 3 + a]; if (c < e.a0) e.a0 = c; if (c > e.a1) e.a1 = c; }
      e.nu += nrm[u] / 2; e.nw += nrm[w] / 2;
      if (edges.size > 64) { ok = false; break; }
    }
    if (!ok || !edges.size) continue;
    // each profile edge covered once over its whole span (no notches, no double layers)
    for (const e of edges.values()) {
      const full = Math.hypot(e.qu - e.pu, e.qw - e.pw) * (e.a1 - e.a0);
      if (Math.abs(e.area - full) > 0.02 * full) { ok = false; break; }
    }
    if (!ok) continue;
    const out: number[] = [];
    const pt = (cu: number, cw: number, ca: number) => { const v3 = [0, 0, 0]; v3[a] = ca; v3[u] = cu; v3[w] = cw; out.push(v3[0], v3[1], v3[2]); };
    for (const i of caps) for (let k = 0; k < 9; k++) out.push(P[i * 9 + k]);
    for (const e of edges.values()) {
      // quad p→q along the axis, wound so its normal agrees with the source faces' normal
      const v3 = [0, 0, 0]; v3[u] = e.qu - e.pu; v3[w] = e.qw - e.pw;
      const d3 = [0, 0, 0]; d3[a] = 1;
      // n = (q − p) × axis (component-wise in world axes)
      const n = [v3[1] * d3[2] - v3[2] * d3[1], v3[2] * d3[0] - v3[0] * d3[2], v3[0] * d3[1] - v3[1] * d3[0]];
      const flip = n[u] * e.nu + n[w] * e.nw < 0;
      const [au, aw, bu, bw] = flip ? [e.qu, e.qw, e.pu, e.pw] : [e.pu, e.pw, e.qu, e.qw];
      // (a, b) × axis outward: triangles (a0, b0, b1), (a0, b1, a1) have normal (b − a) × axis
      pt(au, aw, e.a0); pt(bu, bw, e.a0); pt(bu, bw, e.a1);
      pt(au, aw, e.a0); pt(bu, bw, e.a1); pt(au, aw, e.a1);
    }
    return out;
  }
  return null;
}
