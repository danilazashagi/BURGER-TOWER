// v0.3 finish boxes (visual only): the finished burger pops into N boxed products that burst out of the tower,
// land in a neat pile on the belt end (spring squash) and whoosh off to the side ("to the warehouse").
// - At most FEEL.boxes.maxVisible boxes are drawn (the readout shows the real count).
// - One InstancedMesh per material: the procedural box is one mesh / one draw call; the TA's `prod_burger` node from
//   products.glb (lazy, optional) replaces it when it has arrived (one InstancedMesh per GLB material).
// - Pooled state, no allocations per frame; the instanced shadow pass shares INSTANCED_DEPTH with the food.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FEEL } from '../config/feel';
import { INSTANCED_DEPTH, canvasTexture, uploadInstances } from '../render/geo';

const B = FEEL.boxes;
const MAX = B.maxVisible;

const enum Phase { Off, Fly, Rest, Leave, Gone }

interface Box {
  phase: Phase;
  t: number;
  delay: number;
  from: THREE.Vector3;
  ctrl: THREE.Vector3;
  to: THREE.Vector3;
  pos: THREE.Vector3;
  rotY: number;
  rot0: number;
  spin: number;
  sq: number;
  sqV: number;
  scale: number;
}

const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpBox = new THREE.Box3();
const tmpV = new THREE.Vector3();

/** Quadratic Bezier into `out`. */
function bez(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, u: number, out: THREE.Vector3): THREE.Vector3 {
  const k = 1 - u;
  return out.set(k * k * a.x + 2 * k * u * b.x + u * u * c.x, k * k * a.y + 2 * k * u * b.y + u * u * c.y, k * k * a.z + 2 * k * u * b.z + u * u * c.z);
}
const easeOutBack = (u: number) => { const c = 1.7; const v = u - 1; return 1 + (c + 1) * v * v * v + c * v * v; };

// ---------------------------------------------------------------- procedural "Bun Bros" burger box
const BOX_H = 0.78;

/** Atlas cells (px) of the 512² box texture: side, front (badge), top (lid badge), bottom. */
const CELL = { side: [0, 0], front: [256, 0], top: [0, 256], bottom: [256, 256] } as const;

function drawBoxAtlas(ctx: CanvasRenderingContext2D): void {
  const font = '"Nunito UI", "Arial Black", sans-serif';
  const body = (x: number, y: number, lid: boolean) => {
    const g = ctx.createLinearGradient(0, y, 0, y + 256);
    g.addColorStop(0, '#ff5a3c'); g.addColorStop(1, '#d92e1f');
    ctx.fillStyle = g; ctx.fillRect(x, y, 256, 256);
    if (!lid) return;
    // lid part (top 38 %) a touch lighter, a dark seam + a mustard band under it
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(x, y, 256, 96);
    ctx.fillStyle = '#7a160c'; ctx.fillRect(x, y + 94, 256, 6);
    ctx.fillStyle = '#ffc21c'; ctx.fillRect(x, y + 108, 256, 18);
    ctx.fillStyle = '#ffe58a'; ctx.fillRect(x, y + 108, 256, 4);
  };
  const badge = (cx: number, cy: number, r: number, small: boolean) => {
    ctx.fillStyle = '#7a160c'; ctx.beginPath(); ctx.arc(cx, cy + 4, r, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffc21c'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff1a8'; ctx.beginPath(); ctx.arc(cx, cy, r - 8, 0, 7); ctx.fill();
    // little burger glyph: bun dome, patty, bun base
    const s = r / 70;
    ctx.fillStyle = '#f29a32';
    ctx.beginPath(); ctx.ellipse(cx, cy - 16 * s, 34 * s, 22 * s, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#5a2c12'; ctx.fillRect(cx - 36 * s, cy - 14 * s, 72 * s, 12 * s);
    ctx.fillStyle = '#6cc83a'; ctx.fillRect(cx - 38 * s, cy - 18 * s, 76 * s, 5 * s);
    ctx.fillStyle = '#f29a32'; ctx.fillRect(cx - 34 * s, cy, 68 * s, 9 * s);
    ctx.fillStyle = '#d92e1f';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // the word fits the inner disc at its baseline row (shrinks until it does)
    let size = Math.round((small ? 21 : 25) * s * 1.4);
    const ty = 30 * s;
    for (; size > 8; size--) {
      ctx.font = `1000 ${size}px ${font}`;
      const dy = ty + size * 0.45, rr = r - 12;
      if (dy < rr && ctx.measureText('BUN BROS').width <= 2 * Math.sqrt(rr * rr - dy * dy)) break;
    }
    ctx.fillText('BUN BROS', cx, cy + ty);
  };
  body(CELL.side[0], CELL.side[1], true);
  body(CELL.front[0], CELL.front[1], true);
  badge(CELL.front[0] + 128, CELL.front[1] + 184, 62, true);
  body(CELL.top[0], CELL.top[1], false);
  badge(CELL.top[0] + 128, CELL.top[1] + 128, 92, false);
  ctx.fillStyle = '#a8241a'; ctx.fillRect(CELL.bottom[0], CELL.bottom[1], 256, 256);
}

/** Rounded box with per-face planar UVs into the atlas cells; bottom centre at the origin. */
function buildBoxGeometry(w: number): THREE.BufferGeometry {
  const h = BOX_H, d = w;
  const g = new RoundedBoxGeometry(w, h, d, 3, 0.075);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const per = pos.count / 6; // RoundedBoxGeometry: non-indexed, faces in order +x, -x, +y, -y, +z, -z
  const cl = (v: number) => Math.min(1, Math.max(0, v));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const side = Math.floor(i / per);
    let u = 0, v = 0, cell: readonly [number, number] = CELL.side;
    switch (side) {
      case 0: u = cl((d / 2 - z) / d); v = cl((y + h / 2) / h); break;            // +x, seen from +x: right = -z
      case 1: u = cl((z + d / 2) / d); v = cl((y + h / 2) / h); break;            // -x
      case 2: u = cl((x + w / 2) / w); v = cl((d / 2 - z) / d); cell = CELL.top; break;
      case 3: u = cl((x + w / 2) / w); v = cl((z + d / 2) / d); cell = CELL.bottom; break;
      case 4: u = cl((x + w / 2) / w); v = cl((y + h / 2) / h); cell = CELL.front; break; // +z faces the camera
      default: u = cl((w / 2 - x) / w); v = cl((y + h / 2) / h); cell = CELL.front; break;
    }
    // canvas pixel (cx + u * 256, cy + (1 - v) * 256) -> texture uv (flipY)
    uv.setXY(i, (cell[0] + u * 256) / 512, 1 - (cell[1] + (1 - v) * 256) / 512);
  }
  g.clearGroups();
  g.translate(0, h / 2, 0);
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- products.glb (optional, lazy)
let productsPromise: Promise<THREE.Object3D | null> | null = null;
/** Loads products.glb once (null when missing / failing: the procedural box stays). */
export function loadProducts(): Promise<THREE.Object3D | null> {
  if (productsPromise) return productsPromise;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('procedural')) return (productsPromise = Promise.resolve(null));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  productsPromise = loader.loadAsync(`${import.meta.env.BASE_URL}models/products.glb`)
    .then((g) => g.scene as THREE.Object3D)
    .catch((e: unknown) => {
      console.info('products.glb not available, the finish uses the procedural box:', e instanceof Error ? e.message : e);
      return null;
    });
  return productsPromise;
}

/** Bakes the meshes under `node` into per-material float geometries in the node's space, scaled to `width` across
 *  and moved so the bottom centre is at the origin. Null if the node has no usable mesh. */
function bakeProduct(node: THREE.Object3D, width: number): { parts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }>; height: number } | null {
  node.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const g = m.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      if (a.array instanceof Float32Array && !a.normalized) continue;
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
    }
    g.applyMatrix4(tmpM.multiplyMatrices(inv, m.matrixWorld));
    const list = byMat.get(m.material) ?? [];
    list.push(g);
    byMat.set(m.material, list);
  });
  if (!byMat.size) return null;
  const parts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
  for (const [mat, list] of byMat) {
    const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (geo) parts.push({ geo, mat });
  }
  if (!parts.length) return null;
  tmpBox.makeEmpty();
  for (const p of parts) { p.geo.computeBoundingBox(); tmpBox.union(p.geo.boundingBox!); }
  const size = tmpBox.getSize(tmpV);
  const s = width / Math.max(1e-3, size.x, size.z);
  const cx = (tmpBox.min.x + tmpBox.max.x) / 2, cz = (tmpBox.min.z + tmpBox.max.z) / 2, y0 = tmpBox.min.y;
  for (const p of parts) {
    p.geo.translate(-cx, -y0, -cz).scale(s, s, s);
    p.geo.computeBoundingSphere();
  }
  return { parts, height: size.y * s };
}

// ---------------------------------------------------------------- the finish boxes
export class BoxFinish {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private boxes: Box[] = [];
  private n = 0;
  private boxH = BOX_H;
  private center = new THREE.Vector3();
  private leaving = false;
  /** Seconds since the last box landed in the pile (-1 = not all landed yet). */
  private restT = -1;
  /** True from the first departure ("whoosh"). */
  get left(): boolean { return this.leaving; }
  /** All boxes rest in the pile (time since, s; -1 before). */
  get restTime(): number { return this.restT; }
  get active(): boolean { return this.n > 0; }
  /** True once products.glb's `prod_burger` replaced the procedural box. */
  glb = false;
  /** Number of the drawn boxes; height of the pile top above the belt (u). */
  get count(): number { return this.n; }
  get pileTop(): number {
    let top = 0;
    for (let i = 0; i < this.n; i++) top = Math.max(top, this.boxes[i].to.y + this.boxH - this.center.y);
    return top;
  }
  /** Called when a box lands / the whoosh starts (sounds, particles at Game). */
  onLand: ((at: THREE.Vector3, index: number) => void) | null = null;
  onLeave: (() => void) | null = null;

  constructor(scene: THREE.Scene) {
    const tex = canvasTexture(512, 512, drawBoxAtlas);
    tex.anisotropy = 8;
    const FONT = '1000 40px "Nunito UI"';
    if (typeof document !== 'undefined' && !document.fonts.check(FONT)) {
      void document.fonts.load(FONT).then(() => { drawBoxAtlas((tex.image as HTMLCanvasElement).getContext('2d')!); tex.needsUpdate = true; }).catch(() => undefined);
    }
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0 });
    mat.name = 'productBox';
    this.setParts([{ geo: buildBoxGeometry(B.boxWidth), mat }], BOX_H);
    for (let i = 0; i < MAX; i++) {
      this.boxes.push({
        phase: Phase.Off, t: 0, delay: 0, from: new THREE.Vector3(), ctrl: new THREE.Vector3(), to: new THREE.Vector3(),
        pos: new THREE.Vector3(), rotY: 0, rot0: 0, spin: 0, sq: 0, sqV: 0, scale: 0,
      });
    }
    scene.add(this.group);
  }

  private setParts(parts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }>, height: number): void {
    for (const m of this.meshes) { m.removeFromParent(); m.dispose(); }
    this.meshes = parts.map(({ geo, mat }) => {
      const m = new THREE.InstancedMesh(geo, mat, MAX);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      m.customDepthMaterial = INSTANCED_DEPTH;
      m.name = 'productBoxes';
      this.group.add(m);
      return m;
    });
    this.boxH = height;
  }

  /**
   * Swaps in `prod_burger` from products.glb when it exists (call between runs). Returns the new meshes (to compile)
   * or null when nothing changed.
   */
  applyGlb(root: THREE.Object3D | null): THREE.Object3D | null {
    if (!root || this.glb || this.n > 0) return null;
    const node = root.getObjectByName('prod_burger');
    const baked = node ? bakeProduct(node, B.boxWidth) : null;
    if (!baked) return null;
    this.setParts(baked.parts, baked.height);
    this.glb = true;
    return this.group;
  }

  /** Hides every box (level load). */
  reset(): void {
    for (const b of this.boxes) b.phase = Phase.Off;
    this.n = 0;
    this.restT = -1;
    this.leaving = false;
    for (const m of this.meshes) m.count = 0;
  }

  /**
   * The burger pops: `n` boxes (capped) burst out of the drawn tower (plate at `base`, drawn height `towerH`) and fly
   * into pile slots centred on `base` (belt top).
   */
  burst(count: number, base: THREE.Vector3, towerH: number): void {
    this.reset();
    const n = Math.max(1, Math.min(MAX, count));
    this.n = n;
    this.center.copy(base);
    const S = B.spacing;
    // pile slots, layer by layer (bottom first): 4 x 2, then 3 x 2, then 2 x 1, each layer centred; a partial
    // layer fills the front row first
    const layers: Array<[number, number]> = [[4, 2], [3, 2], [2, 1], [1, 1]];
    let i = 0;
    for (let L = 0; L < layers.length && i < n; L++) {
      const [cols, rows] = layers[L];
      const k = Math.min(cols * rows, n - i);
      const front = Math.min(cols, k), back = k - front;
      const row = (cnt: number, z: number) => {
        for (let c = 0; c < cnt; c++, i++) this.boxes[i].to.set(base.x + (c - (cnt - 1) / 2) * S, base.y + L * this.boxH, base.z + z);
      };
      if (rows === 2 && back > 0) { row(back, -S / 2); row(front, S / 2); } else row(front, 0);
    }
    for (let j = 0; j < n; j++) {
      const b = this.boxes[j];
      // launched from its section of the tower (bottom slots from the bottom), outward with an arc
      const f = (j + 0.5) / n;
      b.from.set(base.x, base.y + 0.3 + towerH * f, base.z);
      const mid = Math.max(b.from.y, b.to.y) + B.flyArc;
      b.ctrl.set((b.from.x + b.to.x) / 2 + (b.to.x - base.x) * 0.6, mid, (b.from.z + b.to.z) / 2 + 0.4);
      b.phase = Phase.Fly;
      b.t = 0;
      b.delay = j * B.stagger;
      b.rot0 = (Math.random() - 0.5) * 2.2;
      b.rotY = b.rot0;
      b.spin = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 4);
      b.sq = 0; b.sqV = 0; b.scale = 0;
      b.pos.copy(b.from);
    }
  }

  /** Every box leaves for the warehouse now (top boxes first). */
  leave(): void {
    if (this.leaving || !this.n) return;
    this.leaving = true;
    const [ox, oy, oz] = B.leaveTo;
    for (let j = 0; j < this.n; j++) {
      const b = this.boxes[j];
      if (b.phase === Phase.Fly) { b.pos.copy(b.to); b.scale = 1; }
      b.phase = Phase.Leave;
      b.t = 0;
      b.delay = (this.n - 1 - j) * B.leaveStagger;
      b.from.copy(b.pos);
      b.to.set(this.center.x + ox + (j % 3) * 0.8, this.center.y + oy + (j % 4) * 0.4, this.center.z + oz - (j % 2) * 1.2);
      b.ctrl.set(b.from.x + 1.5, b.from.y + 2.6, b.from.z + 0.5);
      b.rot0 = b.rotY;
      b.spin = 7 + (j % 3) * 2;
    }
    this.onLeave?.();
  }

  /** Skip: the pile is done at once (no departure animation; nothing is drawn). */
  skip(): void {
    this.reset();
  }

  update(dt: number): void {
    if (!this.n) return;
    let landedNow = 0, gone = 0;
    for (let j = 0; j < this.n; j++) {
      const b = this.boxes[j];
      if (b.phase === Phase.Fly) {
        if (b.delay > 0) { b.delay -= dt; b.scale = 0; continue; }
        b.t += dt;
        const u = Math.min(1, b.t / B.flyTime);
        bez(b.from, b.ctrl, b.to, u * u * (3 - 2 * u) * 0.35 + u * 0.65, b.pos);
        b.scale = Math.min(1, easeOutBack(Math.min(1, u / 0.3)) * 0.85 + 0.15 * u);
        b.rotY = b.rot0 * (1 - u) * (1 - u) + b.spin * u * (1 - u) * 0.25;
        if (u >= 1) {
          b.phase = Phase.Rest;
          b.pos.copy(b.to);
          b.rotY = 0.06 * Math.sin(j * 2.3);
          b.scale = 1;
          b.sqV += B.squash;
          this.onLand?.(b.pos, j);
        }
      } else if (b.phase === Phase.Leave) {
        if (b.delay > 0) { b.delay -= dt; } else {
          b.t += dt;
          const u = Math.min(1, b.t / B.leaveTime);
          bez(b.from, b.ctrl, b.to, u * u, b.pos); // ease-in: a whoosh
          b.rotY = b.rot0 + b.spin * u * u * 0.4;
          b.scale = 1 - 0.35 * u;
          if (u >= 1) b.phase = Phase.Gone;
        }
      }
      // landing squash spring (critically-ish damped, dt-based)
      if (b.sq !== 0 || b.sqV !== 0) {
        b.sqV += (-B.squashK * b.sq - B.squashDamp * b.sqV) * dt;
        b.sq += b.sqV * dt;
        if (Math.abs(b.sq) < 1e-4 && Math.abs(b.sqV) < 1e-3) { b.sq = 0; b.sqV = 0; }
      }
      if (b.phase === Phase.Rest) landedNow++;
      else if (b.phase === Phase.Gone) gone++;
    }
    if (this.restT >= 0) this.restT += dt;
    else if (landedNow === this.n) this.restT = 0;
    // write the instances (only boxes in flight / resting / leaving)
    let k = 0;
    for (let j = 0; j < this.n; j++) {
      const b = this.boxes[j];
      if (b.phase === Phase.Off || b.phase === Phase.Gone || b.scale <= 0.001) continue;
      const sq = Math.max(-0.35, Math.min(0.4, b.sq * 0.45));
      tmpS.set(b.scale * (1 + sq * 0.5), b.scale * (1 - sq), b.scale * (1 + sq * 0.5));
      tmpQ.setFromEuler(tmpE.set(0, b.rotY, 0));
      tmpM.compose(b.pos, tmpQ, tmpS);
      for (const m of this.meshes) m.setMatrixAt(k, tmpM);
      k++;
    }
    for (const m of this.meshes) { m.count = k; if (k > 0) uploadInstances(m, k); }
    if (gone === this.n) this.n = 0;
  }
}
