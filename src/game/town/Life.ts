// Burger Town life: pedestrians on sidewalk loops (some use the zebra crossings), cars looping on Main Street that
// stop for anyone on a crossing (player included) and keep their distance, shoppers in front of every owned
// business (count grows with the stage), and coin pops over businesses on each passive credit tick.
// Figures and cars are rigid GLB props drawn through the shared Batcher; motion is procedural. No allocations
// per frame.

import * as THREE from 'three';
import { DISTRICTS, PLOTS, TOWN, type DistrictId } from '../../config/town';
import { BUSINESSES, type BusinessId } from '../../config/economy';
import { merge, paint, rng } from '../../render/geo';
import type { Batcher } from './Batcher';
import type { PathSpec, QueueSpot } from './TownGlb';

interface Walker {
  holder: THREE.Group;
  path: Float32Array; // x,z pairs (closed loop)
  seg: number;
  u: number;
  speed: number;
  phase: number;
  district: DistrictId | null;
  /** Shopper of a business (null = pedestrian). */
  biz: BusinessId | null;
  slot: number;
  wait: number;
  on: boolean;
  /** Ground height of the path (block top for town.glb paths). */
  y: number;
}

/** A customer standing at a town.glb queue spot (shown by its business's stage). */
interface Queuer { holder: THREE.Group; biz: BusinessId; k: number; fromStage: number; on: boolean }

interface Car { holder: THREE.Group; x: number; lane: number; speed: number; v: number }

interface Coin { x: number; y: number; z: number; vy: number; t: number; life: number; spin: number }

const CUSTOMER_COLORS = ['#ef3b2c', '#2f8cff', '#43c35a', '#ffc928', '#9c5bff', '#ff8a1f'];
const CAR_COLORS = ['#ff4136', '#2f8ff0', '#35c46a', '#ffc928', '#ffffff', '#9c5bff'];
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Procedural rigid figure ≈ 1.65 m (placeholder for prop_ped_* / empire prop_customer_*). */
function figureTemplate(seed: number): THREE.Object3D {
  const g = new THREE.Group();
  const body = paint(new THREE.CylinderGeometry(0.26, 0.3, 0.9, 8).translate(0, 0.95, 0), CUSTOMER_COLORS[seed % CUSTOMER_COLORS.length]);
  const legs = paint(new THREE.BoxGeometry(0.42, 0.55, 0.24).translate(0, 0.28, 0), '#3b4a6b');
  const skin = seed % 3 === 0 ? '#8d5a3b' : seed % 3 === 1 ? '#f1c9a5' : '#c68d62';
  const head = paint(new THREE.SphereGeometry(0.26, 10, 8).translate(0, 1.62, 0), skin);
  const hair = paint(new THREE.SphereGeometry(0.27, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.66, -0.02), seed % 2 ? '#3a2a1a' : '#d9a441');
  const m = new THREE.Mesh(merge([body, legs, head, hair]), FIG_MAT);
  m.castShadow = true;
  g.add(m);
  return g;
}
function carTemplate(seed: number): THREE.Object3D {
  const col = CAR_COLORS[seed % CAR_COLORS.length];
  const parts = [
    paint(new THREE.BoxGeometry(1.8, 0.75, 3.9).translate(0, 0.65, 0), col),
    paint(new THREE.BoxGeometry(1.6, 0.65, 2.0).translate(0, 1.32, -0.2), '#bfe6fb'),
    paint(new THREE.BoxGeometry(1.64, 0.08, 2.04).translate(0, 1.68, -0.2), col),
  ];
  for (const sx of [-0.86, 0.86]) for (const sz of [-1.2, 1.25]) parts.push(paint(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12).rotateZ(Math.PI / 2).translate(sx, 0.36, sz), '#2a2f38'));
  const g = new THREE.Group();
  const m = new THREE.Mesh(merge(parts), FIG_MAT);
  m.castShadow = true;
  g.add(m);
  return g;
}
const FIG_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

function loop(...pts: number[]): Float32Array { return new Float32Array(pts); }

export class Life {
  readonly group = new THREE.Group();
  private walkers: Walker[] = [];
  private queuers: Queuer[] = [];
  private crossX: readonly number[] = TOWN.street.crossX;
  private cars: Car[] = [];
  private coins: Coin[] = [];
  private coinMesh: THREE.InstancedMesh;
  private figures: THREE.Object3D[] = [];
  private carTpls: THREE.Object3D[] = [];
  /** Visual scale of the templates (empire props are ×2 / ×3.2; town.glb props 1). */
  private figScale = 1;
  private carScale = 1;
  private time = 0;
  private open = new Set<DistrictId>();
  private stages = new Map<BusinessId, number>();

  constructor() {
    this.group.name = 'life';
    for (let i = 0; i < 6; i++) this.figures.push(figureTemplate(i));
    for (let i = 0; i < 6; i++) this.carTpls.push(carTemplate(i));
    const r = rng(41);
    // pedestrians: per district loop + Main Street loops that use the crossings
    for (const d of DISTRICTS) {
      const [x0, , x1, z1] = d.lock;
      const path = d.id === 'riverside' || d.id === 'skyline'
        ? loop(x0 + 1.2, z1 - 1.2, x1 - 1.2, z1 - 1.2, x1 - 1.2, z1 - 4.5, x0 + 1.2, z1 - 4.5)
        : loop(x0 + 1.2, z1 - 1.0, x1 - 1.2, z1 - 1.0, x1 - 1.2, z1 - 3.8, x0 + 1.2, z1 - 3.8);
      for (let k = 0; k < TOWN.life.pedsPerDistrict; k++) this.walkers.push(this.walker(path, d.id, null, k, r));
    }
    const S = TOWN.street;
    const nz = S.z0 - S.walk / 2, sz = S.z1 + S.walk / 2;
    for (let k = 0; k < 4; k++) {
      const a = S.crossX[k % 2], b = S.crossX[(k % 2) + 1];
      this.walkers.push(this.walker(loop(a, nz, b, nz, b, sz, a, sz), null, null, k, r));
    }
    for (let k = 0; k < 6; k++) this.walkers.push(this.walker(loop(-58, k % 2 ? nz : sz, 58, k % 2 ? nz : sz), null, null, k, r));
    // shoppers: up to 6 per business, shown by stage
    for (const b of BUSINESSES) for (let k = 0; k < 6; k++) {
      const P = PLOTS[b.id];
      const fz = P.z + P.d / 2 + 0.9;
      const w = this.walker(loop(P.x - P.w / 2 + 1.2, fz, P.padX - 2.2, fz + 0.2), null, b.id, k, r);
      w.biz = b.id;
      this.walkers.push(w);
    }
    for (let i = 0; i < TOWN.life.cars; i++) {
      const holder = new THREE.Group();
      this.group.add(holder);
      this.cars.push({ holder, x: -80 + (i / TOWN.life.cars) * 160, lane: i % 2, speed: TOWN.life.carSpeed * (0.85 + r() * 0.3), v: 0 });
    }
    const coinGeo = paint(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 16).rotateX(Math.PI / 2), (_x, _y, z) => new THREE.Color(Math.abs(z) > 0.03 ? '#ffd23f' : '#e0a800'));
    this.coinMesh = new THREE.InstancedMesh(coinGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.5, emissive: '#6b4a00', emissiveIntensity: 0.4 }), 64);
    this.coinMesh.count = 0;
    this.coinMesh.frustumCulled = false;
    this.coinMesh.visible = false;
    this.group.add(this.coinMesh);
    for (let i = 0; i < 64; i++) this.coins.push({ x: 0, y: 0, z: 0, vy: 0, t: 1, life: 1, spin: 0 });
  }

  private walker(path: Float32Array, district: DistrictId | null, biz: BusinessId | null, k: number, r: () => number): Walker {
    const holder = new THREE.Group();
    this.group.add(holder);
    return { holder, path, seg: Math.floor(r() * (path.length / 2)), u: r(), speed: biz ? 0.9 + r() * 0.3 : 1.2 + r() * 0.5, phase: r() * 10, district, biz, slot: k, wait: 0, on: false, y: 0 };
  }

  /**
   * town.glb life: pedestrians on its walk paths (open paths walk back and forth), customers at the queue spots,
   * crossings from its Main Street crosswalks. Replaces the procedural walkers (call before register()).
   */
  applyGlb(walks: readonly PathSpec[], queues: readonly QueueSpot[], crossX: readonly number[]): void {
    for (const w of this.walkers) w.holder.removeFromParent();
    for (const q of this.queuers) q.holder.removeFromParent();
    this.walkers = [];
    this.queuers = [];
    if (crossX.length) this.crossX = crossX.slice();
    const r = rng(43);
    for (const p of walks) {
      const n = p.pts.length / 3;
      const xz: number[] = [];
      for (let i = 0; i < n; i++) xz.push(p.pts[i * 3], p.pts[i * 3 + 2]);
      if (!p.loop) for (let i = n - 2; i > 0; i--) xz.push(p.pts[i * 3], p.pts[i * 3 + 2]);
      const path = new Float32Array(xz);
      let len = 0;
      for (let i = 0; i < path.length / 2; i++) { const j = (i + 1) % (path.length / 2); len += Math.hypot(path[j * 2] - path[i * 2], path[j * 2 + 1] - path[i * 2 + 1]); }
      const count = Math.max(2, Math.min(8, Math.round(len / 14)));
      for (let k = 0; k < count; k++) {
        const w = this.walker(path, p.district, null, k, r);
        w.y = p.pts[1];
        w.speed = p.speed * (0.85 + r() * 0.35);
        this.walkers.push(w);
      }
    }
    for (const q of queues) {
      const holder = new THREE.Group();
      holder.position.set(q.x, q.y, q.z);
      holder.rotation.y = q.yaw;
      this.group.add(holder);
      this.queuers.push({ holder, biz: q.biz, k: q.k, fromStage: q.fromStage, on: false });
    }
  }

  /** Uses GLB props for the figures / cars (empire.glb: ×2 / ×3.2; town.glb: ×1). */
  setTemplates(figures: THREE.Object3D[], cars: THREE.Object3D[], figScale: number, carScale: number): void {
    if (figures.length) { this.figures = figures; this.figScale = figScale; }
    if (cars.length) { this.carTpls = cars; this.carScale = carScale; }
  }

  /** Registers every agent with the batcher (call before batcher.build()). */
  register(b: Batcher): void {
    this.walkers.forEach((w, i) => {
      w.holder.scale.setScalar(this.figScale);
      b.add(w.holder, this.figures[(i * 7 + 3) % this.figures.length]);
    });
    this.queuers.forEach((q, i) => {
      q.holder.scale.setScalar(this.figScale);
      b.add(q.holder, this.figures[(i * 5 + 1) % this.figures.length], 1);
    });
    this.cars.forEach((c, i) => {
      c.holder.scale.setScalar(this.carScale);
      b.add(c.holder, this.carTpls[i % this.carTpls.length]);
    });
  }

  setState(open: (id: DistrictId) => boolean, stage: (id: BusinessId) => number): void {
    this.open.clear();
    for (const d of DISTRICTS) if (open(d.id)) this.open.add(d.id);
    for (const b of BUSINESSES) this.stages.set(b.id, stage(b.id));
    for (const w of this.walkers) {
      if (w.biz) w.on = this.open.has(PLOTS[w.biz].district) && w.slot < Math.min(6, (this.stages.get(w.biz) ?? 0) + (w.biz === 'stand' ? 0 : 1)) && (this.stages.get(w.biz) ?? 0) > 0;
      else w.on = w.district === null || this.open.has(w.district);
      w.holder.visible = w.on;
    }
    for (const q of this.queuers) {
      const st = this.stages.get(q.biz) ?? 0;
      q.on = this.open.has(PLOTS[q.biz].district) && st >= q.fromStage && q.k < Math.min(6, 2 + st);
      q.holder.visible = q.on;
    }
  }

  /** A coin pops up over (x, y, z). */
  coinPop(x: number, y: number, z: number): void {
    let c = this.coins[0];
    for (const k of this.coins) if (k.t >= k.life) { c = k; break; }
    c.x = x + (Math.random() - 0.5) * 1.2; c.y = y; c.z = z + (Math.random() - 0.5) * 1.2;
    c.vy = 4 + Math.random() * 1.5; c.t = 0; c.life = 1.1; c.spin = Math.random() * 6;
  }

  update(dt: number, player: { x: number; z: number }): void {
    this.time += dt;
    const t = this.time;
    const S = TOWN.street;
    // walkers
    for (const w of this.walkers) {
      if (!w.on) continue;
      if (w.wait > 0) { w.wait -= dt; }
      else {
        const n = w.path.length / 2;
        const i0 = w.seg % n, i1 = (w.seg + 1) % n;
        const ax = w.path[i0 * 2], az = w.path[i0 * 2 + 1], bx = w.path[i1 * 2], bz = w.path[i1 * 2 + 1];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        // pedestrians wait at the curb while a car is close to the crossing
        const crossing = Math.abs(ax - bx) < 0.01 && ((az < S.z0 && bz > S.z1) || (az > S.z1 && bz < S.z0));
        if (crossing && w.u < 0.02 && this.carNear(ax, 9)) w.wait = 0.5;
        else {
          w.u += (w.speed * dt) / len;
          if (w.u >= 1) { w.u = 0; w.seg = (w.seg + 1) % n; if (w.biz && w.seg % 2 === 1) w.wait = 1.5 + (w.slot % 3); }
        }
      }
      const n = w.path.length / 2;
      const i0 = w.seg % n, i1 = (w.seg + 1) % n;
      const ax = w.path[i0 * 2], az = w.path[i0 * 2 + 1], bx = w.path[i1 * 2], bz = w.path[i1 * 2 + 1];
      const off = ((w.slot % 3) - 1) * 0.45;
      const dx = bx - ax, dz = bz - az;
      const l = Math.hypot(dx, dz) || 1;
      const x = ax + dx * w.u - (dz / l) * off, z = az + dz * w.u + (dx / l) * off;
      const moving = w.wait <= 0;
      const ph = (t + w.phase) * 8.5;
      w.holder.position.set(x, w.y + (moving ? Math.abs(Math.sin(ph)) * 0.09 : 0), z);
      w.holder.rotation.set(0, Math.atan2(dx, dz) + (moving ? Math.sin(ph) * 0.06 : Math.sin(t + w.phase) * 0.3), moving ? Math.sin(ph) * 0.05 : 0);
    }
    // cars: lane 0 eastbound (south lane), lane 1 westbound (north lane)
    const zMid = (S.z0 + S.z1) / 2;
    for (const c of this.cars) {
      const dir = c.lane === 0 ? 1 : -1;
      let target = c.speed;
      // crossings ahead with someone on them (walkers or the player)
      for (const cx of this.crossX) {
        const ahead = (cx - c.x) * dir;
        if (ahead > 1.5 && ahead < TOWN.life.crossingStopDist + 2.5 && this.someoneOnCrossing(cx, player)) target = 0;
      }
      // the player standing on the road in front of the car
      const pa = (player.x - c.x) * dir;
      if (pa > 0 && pa < 6.5 && player.z > S.z0 - 0.3 && player.z < S.z1 + 0.3 && Math.abs(player.z - (c.lane === 0 ? zMid + 1.75 : zMid - 1.75)) < 2.2) target = 0;
      // keep distance to the car ahead in the lane
      for (const o of this.cars) {
        if (o === c || o.lane !== c.lane) continue;
        const gap = ((o.x - c.x) * dir + 160) % 160;
        if (gap < 7.5) target = Math.min(target, Math.max(0, (gap - 5.5) * 2));
      }
      c.v += (target - c.v) * (1 - Math.exp(-(target < c.v ? 6 : 2) * dt));
      c.x += dir * c.v * dt;
      if (c.x > 80) c.x -= 160; else if (c.x < -80) c.x += 160;
      c.holder.position.set(c.x, 0, c.lane === 0 ? zMid + 1.75 : zMid - 1.75);
      c.holder.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    // coins
    let n = 0;
    for (const c of this.coins) {
      if (c.t >= c.life) continue;
      c.t += dt;
      c.vy -= 9 * dt;
      c.y += c.vy * dt;
      const k = c.t / c.life;
      const s = k < 0.15 ? k / 0.15 : k > 0.75 ? Math.max(0, (1 - k) / 0.25) : 1;
      tmpQ.setFromAxisAngle(UP, c.spin + c.t * 9);
      tmpM.compose(tmpV.set(c.x, c.y, c.z), tmpQ, tmpS.setScalar(Math.max(0.001, s * 1.2)));
      this.coinMesh.setMatrixAt(n++, tmpM);
    }
    this.coinMesh.count = n;
    this.coinMesh.visible = n > 0;
    if (n > 0) this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  private carNear(cx: number, dist: number): boolean {
    for (const c of this.cars) if (Math.abs(c.x - cx) < dist && c.v > 1) return true;
    return false;
  }

  private someoneOnCrossing(cx: number, player: { x: number; z: number }): boolean {
    const S = TOWN.street;
    if (Math.abs(player.x - cx) < 2.6 && player.z > S.z0 - 0.6 && player.z < S.z1 + 0.6) return true;
    for (const w of this.walkers) {
      if (!w.on) continue;
      const p = w.holder.position;
      if (Math.abs(p.x - cx) < 2.4 && p.z > S.z0 - 0.4 && p.z < S.z1 + 0.4) return true;
    }
    return false;
  }
}
