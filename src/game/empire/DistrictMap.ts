// District 1 "Burger Street" map, built from district1.json (procedural toy-diorama placeholder in the kit style),
// replaced part by part by district.glb when it arrives (contract: district_ground, run_gate, warehouse,
// warehouse_stock, <id> → <id>_s1..s3, <id>_lot, <id>_vitrine (+ <id>_slot_0..11), <id>_machine (+ _machine_spin /
// _machine_bob / _machine_out), <id>_spin_icon). Knows every anchor the scene needs: vitrine slots, warehouse stock
// grid, machine outputs, spin-icon pivots, colliders. Static geometry is merged per part (1–2 draw calls each).

import * as THREE from 'three';
import { BUSINESSES, type BizId, type ProductId } from '../../config/empire';
import { DISTRICT, type RectC } from '../../config/districtLayout';
import { EMPIRE_VIEW } from '../../config/empireScene';
import { BIZ_IDS } from '../../meta/EmpireState';
import { F, Kit, glowMaterial, kitMaterial, kitMesh, type ColFn } from '../../render/kit';
import { canvasTexture } from '../../render/geo';

const PI = Math.PI;
const easeOutBack = (k: number) => { const c = 1.9; const u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

/** Brand look per business (fictional brands only). */
const LOOK: Record<BizId, { main: string; dark: string; trim: string; stripe: string; sign: string; ink: string }> = {
  burgerStand: { main: '#e8402f', dark: '#c22d22', trim: '#ffc928', stripe: '#fff4e0', sign: '#ffc928', ink: '#7a1d12' },
  fries: { main: '#ffb21f', dark: '#e0901a', trim: '#e5322b', stripe: '#fff4e0', sign: '#e5322b', ink: '#ffffff' },
  lemonade: { main: '#ffd93b', dark: '#f0bf1a', trim: '#8ccf3a', stripe: '#ffffff', sign: '#8ccf3a', ink: '#ffffff' },
  donut: { main: '#ff8fb8', dark: '#f06b9c', trim: '#8a5a3c', stripe: '#ffffff', sign: '#8a5a3c', ink: '#ffffff' },
};

export interface BizView {
  id: BizId;
  root: THREE.Group;
  stages: THREE.Group[];
  lot: THREE.Group;
  ghost: THREE.Group;
  /** Pivot of the spinning product icon (scene adds the mesh). */
  spin: THREE.Object3D;
  /** Machine parts animated while producing. */
  machineSpin: THREE.Object3D | null;
  machineBob: THREE.Object3D | null;
  /** district.glb: stages replace each other (else additive, the placeholder). */
  replace: boolean;
  /** Parts shown while owned whatever the stage (GLB vitrine, stock post). */
  base: THREE.Group;
  /** GLB machine (shown per `machineShown`: always, or while auto-production runs). */
  machine: THREE.Object3D | null;
  machineAlways: boolean;
  machineOn: boolean;
  /** First stage that shows the spin icon, and its pivot per stage (root space; null = keep). */
  iconFrom: number;
  spinAt: Array<THREE.Vector3 | null>;
  spinY0: number;
  /** Visual top (labels). */
  height: number;
  shown: number;
  buildT: number;
  buildStage: number;
  owned: boolean;
}

export class DistrictMap {
  readonly group = new THREE.Group();
  readonly views = new Map<BizId, BizView>();
  /** Static AABBs [x0, z0, x1, z1]. */
  colliders: Array<[number, number, number, number]> = [];
  source: 'placeholder' | 'glb' = 'placeholder';
  /** Called when a build animation peaks (dust / confetti). */
  onRise: ((id: BizId) => void) | null = null;
  private lit = kitMaterial();
  private glow = glowMaterial();
  private ghostMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false });
  private slots = new Map<BizId, THREE.Vector3[]>();
  private machineOut = new Map<BizId, THREE.Vector3>();
  private stockOrigin = new THREE.Vector3();
  private stockStep = new THREE.Vector3(0.62, 0, 0.68);
  private stockCols = 8;
  private stockRows = 4;
  private placeholder = new THREE.Group();

  constructor() {
    this.group.name = 'district';
    this.group.add(this.placeholder);
    this.buildGround();
    this.buildWalls();
    this.buildWarehouse();
    for (const id of BIZ_IDS) this.buildBiz(id);
    this.layoutAnchors();
  }

  // ------------------------------------------------------------ anchors

  /** World position of vitrine slot i of a business (counter top, bottom-centre of the item). */
  slot(id: BizId, i: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.slots.get(id)!;
    return out.copy(s[Math.max(0, Math.min(s.length - 1, i))]);
  }
  slotCount(id: BizId): number { return this.slots.get(id)!.length; }

  /** Warehouse stock grid: world bottom-centre of stack cell i (fills columns × rows, then the next layer up). */
  stockCell(i: number, h: number, out: THREE.Vector3): THREE.Vector3 {
    const per = this.stockCols * this.stockRows;
    const layer = Math.floor(i / per), k = i % per;
    const c = k % this.stockCols, r = Math.floor(k / this.stockCols);
    return out.set(this.stockOrigin.x + c * this.stockStep.x, this.stockOrigin.y + layer * h, this.stockOrigin.z - r * this.stockStep.z);
  }
  get stockCapacityShown(): number { return this.stockCols * this.stockRows * EMPIRE_VIEW.stockLayers; }

  machineOutput(id: BizId, out: THREE.Vector3): THREE.Vector3 { return out.copy(this.machineOut.get(id)!); }

  private layoutAnchors(): void {
    const sa = DISTRICT.warehouse.stockArea;
    this.stockStep.set(sa[2] / this.stockCols, 0, sa[3] / this.stockRows);
    this.stockOrigin.set(sa[0] - sa[2] / 2 + this.stockStep.x / 2, 0.12, sa[1] + sa[3] / 2 - this.stockStep.z / 2);
    for (const id of BIZ_IDS) {
      const L = DISTRICT.businesses[id];
      const v = L.vitrine, big = L.kind === 'big';
      const cols = 6, list: THREE.Vector3[] = [];
      const top = big ? EMPIRE_VIEW.vitrineTop : EMPIRE_VIEW.vitrineTopMini;
      for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
        list.push(new THREE.Vector3(v[0] - v[2] / 2 + (c + 0.5) * (v[2] / cols), top + r * 0.14, v[1] + (r === 0 ? 0.16 : -0.16) * (v[3] / 0.9)));
      }
      this.slots.set(id, list);
      this.machineOut.set(id, new THREE.Vector3(L.machine[0], 1.3, L.machine[1] + 0.4));
    }
  }

  // ------------------------------------------------------------ placeholder build

  private mesh(k: Kit, parent: THREE.Object3D, cast = true): THREE.Group {
    const g = kitMesh(k.build(), this.lit, this.glow, cast);
    parent.add(g);
    return g;
  }

  private sign(text: string, w: number, h: number, bg: string, ink: string, x: number, y: number, z: number, parent: THREE.Object3D, ry = 0): THREE.Mesh {
    const tex = canvasTexture(512, Math.round((512 * h) / w), (c) => {
      const W = c.canvas.width, H = c.canvas.height, r = H * 0.28;
      c.fillStyle = bg;
      c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, r); c.fill();
      c.lineWidth = H * 0.07; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.stroke();
      c.fillStyle = ink;
      c.font = `900 ${Math.round(H * 0.56)}px "Nunito UI", "Arial Black", sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      let fs = H * 0.56;
      while (c.measureText(text).width > W * 0.86 && fs > 10) { fs -= 2; c.font = `900 ${Math.round(fs)}px "Nunito UI", "Arial Black", sans-serif`; }
      c.fillText(text, W / 2, H / 2 + fs * 0.04);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    parent.add(m);
    return m;
  }

  private buildGround(): void {
    const [x0, z0, x1, z1] = DISTRICT.bounds;
    // grass all around, a street south of the gate
    const k = new Kit();
    k.box(160, 0.1, 160, 0, -0.12, 0, { c: '#8fd16a', ...F.matte, ao: 0 });
    k.box(160, 0.04, 6, 0, -0.03, z1 + 5.5, { c: '#6f7585', ...F.matte, ao: 0 });
    for (let x = -70; x < 70; x += 4) k.box(2, 0.01, 0.22, x, 0.01, z1 + 5.5, { c: '#fff7e0', ...F.matte, ao: 0 });
    k.box(160, 0.06, 1.6, 0, -0.03, z1 + 1.9, { c: '#e8e1d2', ...F.matte, ao: 0 });
    // a few round trees outside the walls (merged)
    const rnd = (i: number) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    for (let i = 0; i < 44; i++) {
      const a = rnd(i) * PI * 2, r = 26 + rnd(i + 99) * 22;
      const x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * 0.9 - 4;
      if (z > z1 + 2 && z < z1 + 9) continue;
      const s = 0.8 + rnd(i + 7) * 0.6;
      k.cyl(0.16 * s, 0.2 * s, 1.1 * s, x, 0, z, { c: '#8a5a3c', ...F.wood }, 6);
      k.sphere(1.0 * s, x, 1.7 * s, z, { c: rnd(i + 3) > 0.5 ? '#5fbf4a' : '#4aae55', ...F.matte, ao: 0.35 }, 1, 0.9, 1, 8, 6);
    }
    const g = this.mesh(k, this.placeholder, false);
    g.traverse((o) => { o.castShadow = false; o.receiveShadow = true; });
    // district floor: warm paver tiles (canvas texture) + a light walkway from the gate to the warehouse
    const tex = canvasTexture(256, 256, (c) => {
      c.fillStyle = '#f3e2c6'; c.fillRect(0, 0, 256, 256);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        c.fillStyle = (i + j) % 2 ? '#f7ead3' : '#efd9b8';
        c.fillRect(i * 64 + 3, j * 64 + 3, 58, 58);
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const w = x1 - x0, d = z1 - z0;
    tex.repeat.set(w / 4, d / 4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    floor.rotation.x = -PI / 2;
    floor.position.set((x0 + x1) / 2, 0.005, (z0 + z1) / 2);
    floor.receiveShadow = true;
    floor.name = 'floor';
    this.placeholder.add(floor);
    const wk = new Kit();
    const pk = DISTRICT.warehouse.pickup;
    wk.box(5.2, 0.012, z1 - pk[1], 0, 0.006, (z1 + pk[1]) / 2, { c: '#fff6e6', ...F.matte, ao: 0 });
    wk.box(w - 2, 0.012, 1.4, (x0 + x1) / 2, 0.007, -4.6, { c: '#fff6e6', ...F.matte, ao: 0 });
    const wg = this.mesh(wk, this.placeholder, false);
    wg.traverse((o) => { o.castShadow = false; o.receiveShadow = true; });
  }

  private buildWalls(): void {
    const [x0, z0, x1, z1] = DISTRICT.bounds;
    const W = DISTRICT.wall, t = W.thick, h = W.height;
    const k = new Kit();
    const seg = (ax: number, az: number, bx: number, bz: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.2) return;
      const cx = (ax + bx) / 2, cz = (az + bz) / 2, alongX = Math.abs(bx - ax) > Math.abs(bz - az);
      k.rbox(alongX ? len : t, h, alongX ? t : len, 0.12, cx, 0, cz, { c: '#f2553f', ...F.paint });
      k.rbox(alongX ? len + 0.06 : t + 0.14, 0.12, alongX ? t + 0.14 : len + 0.06, 0.05, cx, h, cz, { c: '#fff1d8', ...F.paint, ao: 0 });
      this.colliders.push([Math.min(ax, bx) - t / 2, Math.min(az, bz) - t / 2, Math.max(ax, bx) + t / 2, Math.max(az, bz) + t / 2]);
    };
    const [g0, g1] = W.gate;
    // each side is split around its gaps (the main south gate + the customer gates, district1.json wall.gates)
    const run = (side: 'west' | 'east' | 'south' | 'north', a: number, b: number, at: number) => {
      const gaps = (W.gates ?? []).filter((g) => g.side === side).map((g) => [Math.min(g.span[0], g.span[1]), Math.max(g.span[0], g.span[1])] as const);
      if (side === 'south') gaps.push([g0, g1]);
      gaps.sort((p, q) => p[0] - q[0]);
      let s = a;
      const put = (u: number, v: number) => { if (side === 'west' || side === 'east') seg(at, u, at, v); else seg(u, at, v, at); };
      for (const [u, v] of gaps) { if (u > s) put(s, u); s = Math.max(s, v); }
      if (b > s) put(s, b);
    };
    run('north', x0, x1, z0);
    run('west', z0, z1, x0);
    run('east', z0, z1, x1);
    run('south', x0, x1, z1);
    // corner posts
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] as const) k.rbox(t + 0.3, h + 0.35, t + 0.3, 0.1, x, 0, z, { c: '#fff1d8', ...F.paint });
    // RUN gate: striped pillars, checker header with the sign
    const gk = new Kit();
    const stripes: ColFn = (_x, y) => (Math.floor(y / 0.35) % 2 ? '#ffffff' : '#e5322b');
    for (const x of [g0 - 0.45, g1 + 0.45]) {
      gk.rbox(0.6, 0.25, 0.6, 0.06, x, 0, z1, { c: '#3a3f4f', ...F.paint });
      gk.cyl(0.22, 0.22, 3.4, x, 0.2, z1, { c: stripes, ...F.paint }, 16);
      gk.sphere(0.3, x, 3.75, z1, { c: '#ffc928', ...F.gloss });
      this.colliders.push([x - 0.35, z1 - 0.35, x + 0.35, z1 + 0.35]);
    }
    const checker: ColFn = (x, y) => ((Math.floor(x / 0.3) + Math.floor(y / 0.3)) % 2 ? '#1f2330' : '#ffffff');
    gk.rbox(g1 - g0 + 1.6, 0.6, 0.35, 0.08, (g0 + g1) / 2, 3.25, z1, { c: checker, ...F.paint, ao: 0 });
    for (let i = 0; i < 7; i++) gk.sphere(0.07, g0 - 0.1 + i * ((g1 - g0 + 0.2) / 6), 3.2, z1 + 0.2, { c: '#fff3a0', glow: true });
    const gate = this.mesh(gk, this.placeholder);
    gate.name = 'run_gate_ph';
    this.sign('RUN!', 2.6, 0.9, '#e5322b', '#ffffff', (g0 + g1) / 2, 4.05, z1 + 0.05, this.placeholder);
    this.mesh(k, this.placeholder);
  }

  private buildWarehouse(): void {
    const R = DISTRICT.warehouse.rect, [cx, cz, w, d] = R;
    const k = new Kit();
    const back = cz - d / 2, front = cz + d / 2;
    k.rbox(w, 0.12, d, 0.04, cx, 0, cz, { c: '#cfd5df', ...F.matte, ao: 0 });
    const brick: ColFn = (x, y) => ((Math.floor(y / 0.3) % 2 ? Math.floor((x + 0.25) / 0.5) : Math.floor(x / 0.5)) % 2 ? '#9fb3c8' : '#8ea3ba');
    k.rbox(w, 3.4, 0.4, 0.06, cx, 0, back + 0.2, { c: brick, ...F.matte });
    for (const s of [-1, 1]) k.rbox(0.35, 2.6, d - 0.4, 0.06, cx + s * (w / 2 - 0.18), 0, cz - 0.2, { c: '#8ea3ba', ...F.matte });
    // roll-up door frame (front) with hazard stripes, a short roof over the back racks
    const haz: ColFn = (x, y, z) => ((Math.floor((x + y + z) / 0.3) & 1) ? '#24262b' : '#ffcc1a');
    for (const s of [-1, 1]) k.rbox(0.4, 3.2, 0.4, 0.05, cx + s * (w / 2 - 0.2), 0, front - 0.2, { c: haz, ...F.paint });
    k.rbox(w, 0.45, 0.45, 0.06, cx, 3.2, front - 0.2, { c: '#3a6fb3', ...F.paint });
    k.rbox(w + 0.3, 0.18, d * 0.42, 0.05, cx, 3.4, back + d * 0.21, { c: '#5b7fa8', ...F.paint });
    // racks against the back wall
    for (const x of [-2.2, 0, 2.2]) {
      for (const y of [0.9, 1.8, 2.7]) k.box(1.9, 0.06, 0.7, cx + x, y, back + 0.75, { c: '#e0902a', ...F.paint });
      for (const s of [-1, 1]) k.box(0.07, 3.0, 0.07, cx + x + s * 0.92, 0, back + 0.75, { c: '#3a6fb3', ...F.steel });
      for (const y of [0.96, 1.86]) for (let j = 0; j < 3; j++) k.rbox(0.48, 0.32, 0.46, 0.04, cx + x + (j - 1) * 0.58, y, back + 0.75, { c: j % 2 ? '#c8996a' : '#b5865a', ...F.matte });
    }
    this.mesh(k, this.placeholder);
    this.sign('WAREHOUSE', 4.2, 0.8, '#3a6fb3', '#ffffff', cx, 3.0, back + 0.42, this.placeholder);
    this.colliders.push([cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2]);
  }

  private buildBiz(id: BizId): void {
    const L = DISTRICT.businesses[id], B = BUSINESSES[id], C = LOOK[id];
    const [cx, cz, w, d] = L.rect;
    const big = L.kind === 'big';
    const root = new THREE.Group();
    root.name = id;
    root.position.set(cx, 0, cz);
    this.placeholder.add(root);
    const vit = L.vitrine;
    const vx = vit[0] - cx, vz = vit[1] - cz;
    const stripes: ColFn = (x) => (Math.floor((x + 10) / 0.5) % 2 ? C.stripe : C.main);
    const stage1 = (k: Kit) => {
      k.rbox(w, 0.12, d, 0.05, 0, 0, 0, { c: '#fff6e6', ...F.matte, ao: 0 });
      if (big) {
        k.rbox(w, 3.0, 0.35, 0.06, 0, 0, -d / 2 + 0.18, { c: C.main, ...F.paint });
        for (const s of [-1, 1]) k.rbox(0.3, 2.6, d * 0.5, 0.06, s * (w / 2 - 0.15), 0, -d / 4, { c: C.dark, ...F.paint });
        k.rbox(w + 0.2, 0.2, d * 0.62, 0.06, 0, 2.6, -d / 2 + d * 0.31, { c: stripes, ...F.paint }, -0.12);
        k.rbox(2.2, 1.0, 0.5, 0.06, -w / 2 + 1.6, 0, -d / 2 + 0.6, { c: '#d9dee7', ...F.steel });
      } else {
        k.rbox(w * 0.8, 2.0, d * 0.42, 0.1, 0, 0, -d / 2 + d * 0.23, { c: C.main, ...F.paint });
        for (const s of [-1, 1]) for (const zz of [-d / 2 + 0.3, d / 2 - 0.55]) k.cyl(0.06, 0.06, 2.5, s * (w / 2 - 0.35), 0, zz, { c: '#ffffff', ...F.paint }, 8);
        k.rbox(w, 0.16, d * 0.95, 0.06, 0, 2.5, -0.05, { c: stripes, ...F.paint }, -0.08);
      }
      // vitrine counter + glass rail
      const vh = (big ? EMPIRE_VIEW.vitrineTop : EMPIRE_VIEW.vitrineTopMini) - 0.02;
      k.rbox(vit[2], vh, vit[3], 0.06, vx, 0, vz, { c: C.trim, ...F.paint });
      k.rbox(vit[2] + 0.08, 0.06, vit[3] + 0.08, 0.03, vx, vh - 0.02, vz, { c: '#ffffff', ...F.gloss, ao: 0 });
      k.rbox(vit[2] * 0.94, 0.12, vit[3] * 0.25, 0.02, vx, vh + 0.02, vz - vit[3] * 0.32, { c: '#f1f4f8', ...F.matte, ao: 0 });
    };
    const k1 = new Kit();
    stage1(k1);
    // the machine (animated parts separate)
    const mx = L.machine[0] - cx, mz = L.machine[1] - cz;
    const mk = new Kit();
    let spinPart: THREE.Object3D | null = null, bobPart: THREE.Object3D | null = null;
    if (B.product === 'burger' || B.product === 'fries') {
      mk.rbox(1.4, 1.0, 1.0, 0.06, mx, 0, mz, { c: '#c9d0da', ...F.steel });
      mk.box(1.2, 0.04, 0.8, mx, 1.0, mz, { c: B.product === 'burger' ? '#ff6a2a' : '#ffd24a', glow: true });
      for (let i = 0; i < 5; i++) mk.box(0.04, 0.05, 0.82, mx - 0.5 + i * 0.25, 1.03, mz, { c: '#3a3f4f', ...F.steel, ao: 0 });
      mk.rbox(1.5, 0.12, 0.12, 0.04, mx, 0.8, mz + 0.5, { c: C.trim, ...F.paint });
    } else if (B.product === 'lemonade') {
      mk.rbox(0.9, 0.95, 0.8, 0.08, mx, 0, mz, { c: '#ffffff', ...F.paint });
      mk.cyl(0.38, 0.34, 0.55, mx, 0.95, mz, { c: '#fff3a0', ...F.glass, ao: 0 }, 16);
    } else {
      mk.rbox(1.0, 0.9, 0.8, 0.08, mx, 0, mz, { c: '#f4f4f4', ...F.paint });
      mk.rbox(0.8, 0.12, 0.6, 0.04, mx, 0.9, mz, { c: '#f2a65a', glow: true });
    }
    const s1 = new THREE.Group(); s1.name = `${id}_s1`;
    this.mesh(k1, s1);
    this.mesh(mk, s1);
    // machine spinner / bobber
    const sp = new THREE.Group();
    sp.position.set(mx, big ? 1.1 : 1.0, mz);
    const sk = new Kit();
    if (B.product === 'burger') { sk.cyl(0.32, 0.32, 0.08, 0, 0, 0, { c: '#6b3a1e', ...F.matte }, 14); sk.cyl(0.04, 0.04, 0.4, 0.2, 0.08, 0, { c: '#3a3f4f', ...F.steel }, 6); }
    else if (B.product === 'fries') { sk.rbox(0.5, 0.3, 0.36, 0.03, 0, 0, 0, { c: '#d9dee7', ...F.steel }); sk.box(0.06, 0.06, 0.7, 0, 0.2, 0.3, { c: '#24262b', ...F.rubber }); }
    else if (B.product === 'lemonade') { for (let i = 0; i < 3; i++) sk.sphere(0.12, Math.cos(i * 2.1) * 0.16, 0.25, Math.sin(i * 2.1) * 0.16, { c: '#ffe14a', ...F.gloss }); }
    else { sk.torus(0.16, 0.08, 0, 0.12, 0, { c: '#ff7aa8', ...F.gloss }, PI / 2, 0, 0, 16, 8); }
    this.mesh(sk, sp);
    s1.add(sp);
    if (B.product === 'fries' || B.product === 'donut') bobPart = sp; else spinPart = sp;
    // sign + spin icon pivot
    const signY = big ? 3.35 : 3.0, signZ = big ? -d / 2 + 0.4 : 0.15;
    this.sign(B.brand.toUpperCase(), big ? 4.2 : 3.2, big ? 0.9 : 0.75, C.sign, C.ink, 0, signY, signZ, s1);
    const spin = new THREE.Group();
    spin.position.set(0, signY + (big ? 1.25 : 1.05), signZ);
    root.add(spin);
    // stage 2: front awning extension, planters, string lights
    const s2 = new THREE.Group(); s2.name = `${id}_s2`;
    const k2 = new Kit();
    for (const s of [-1, 1]) {
      k2.rbox(0.7, 0.5, 0.7, 0.08, s * (w / 2 + 0.05), 0, d / 2 - 0.4, { c: '#c96f45', ...F.matte });
      k2.sphere(0.42, s * (w / 2 + 0.05), 0.75, d / 2 - 0.4, { c: '#5fbf4a', ...F.matte, ao: 0.3 }, 1, 0.8, 1, 10, 7);
    }
    const ly = big ? 2.55 : 2.4;
    for (let i = 0; i < 9; i++) k2.sphere(0.07, -w / 2 + 0.3 + i * ((w - 0.6) / 8), ly - Math.sin((i / 8) * PI) * 0.25, d / 2 - 0.2, { c: ['#fff3a0', '#ff9bd0', '#9be7ff'][i % 3], glow: true });
    k2.cyl(0.03, 0.03, w - 0.6, 0, ly, d / 2 - 0.2, { c: '#3a3f4f', ...F.rubber }, 4, 0, 0, PI / 2);
    this.mesh(k2, s2);
    // stage 3: marquee frame around the sign + flags
    const s3 = new THREE.Group(); s3.name = `${id}_s3`;
    const k3 = new Kit();
    const sw = big ? 4.6 : 3.6;
    k3.rbox(sw, 0.16, 0.18, 0.05, 0, signY + 0.55, signZ - 0.05, { c: C.trim, ...F.paint });
    k3.rbox(sw, 0.16, 0.18, 0.05, 0, signY - 0.7, signZ - 0.05, { c: C.trim, ...F.paint });
    for (let i = 0; i < 12; i++) k3.sphere(0.06, -sw / 2 + 0.2 + i * ((sw - 0.4) / 11), signY + 0.63, signZ + 0.06, { c: '#fff3a0', glow: true });
    for (const s of [-1, 1]) {
      k3.cyl(0.04, 0.04, 1.6, s * (w / 2 - 0.2), big ? 3.0 : 2.6, -d / 2 + 0.3, { c: '#ffffff', ...F.steel }, 6);
      k3.box(0.6, 0.38, 0.03, s * (w / 2 - 0.2) + 0.3 * s, big ? 4.2 : 3.8, -d / 2 + 0.3, { c: C.main, ...F.paint }, 0, 0, 0);
    }
    this.mesh(k3, s3);
    root.add(s1, s2, s3);
    // lot (before purchase) + ghost of stage 1
    const lot = new THREE.Group(); lot.name = `${id}_lot`;
    const lk = new Kit();
    lk.rbox(w, 0.08, d, 0.05, 0, 0, 0, { c: '#eadfcd', ...F.matte, ao: 0 });
    const dash: ColFn = (x, _y, z) => ((Math.floor((x + z + 20) / 0.4) % 2) ? '#ffffff' : '#b9ab95');
    for (const s of [-1, 1]) {
      lk.box(w, 0.03, 0.12, 0, 0.08, s * (d / 2 - 0.1), { c: dash, ...F.matte, ao: 0 });
      lk.box(0.12, 0.03, d, s * (w / 2 - 0.1), 0.08, 0, { c: dash, ...F.matte, ao: 0 });
    }
    lk.cyl(0.05, 0.05, 1.3, w / 2 - 0.6, 0, d / 2 - 0.6, { c: '#8a5a3c', ...F.wood }, 6);
    const lotMesh = this.mesh(lk, lot, false);
    lotMesh.traverse((o) => { o.receiveShadow = true; });
    this.sign('FOR SALE', 1.4, 0.5, '#ffffff', '#e5322b', w / 2 - 0.6, 1.25, d / 2 - 0.55, lot);
    const ghost = new THREE.Group(); ghost.name = `${id}_ghost`;
    const kg = new Kit(); stage1(kg);
    const gg = kg.build();
    if (gg.lit) ghost.add(new THREE.Mesh(gg.lit, this.ghostMat));
    root.add(lot, ghost);
    const base = new THREE.Group(); base.name = `${id}_base`;
    root.add(base);
    this.views.set(id, {
      id, root, stages: [s1, s2, s3], lot, ghost, spin, machineSpin: spinPart, machineBob: bobPart, replace: false, base, machine: null, machineAlways: true,
      machineOn: false, iconFrom: 1, spinAt: [null, null, null], spinY0: spin.position.y, height: signY + 1.9, shown: -1, buildT: -1, buildStage: 0, owned: false,
    });
    this.colliders.push([cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2]);
    this.colliders.push([vit[0] - vit[2] / 2, vit[1] - vit[3] / 2, vit[0] + vit[2] / 2, vit[1] + vit[3] / 2]);
  }

  // ------------------------------------------------------------ stages

  /** Shows the stage (0 = lot + ghost). Instant (no animation). */
  setStage(id: BizId, stage: number): void {
    const v = this.views.get(id)!;
    if (v.buildT >= 0) return;
    if (v.shown === stage) return;
    v.shown = stage;
    v.owned = stage > 0;
    v.stages.forEach((s, i) => { s.visible = v.replace ? stage === i + 1 : stage >= i + 1; s.scale.setScalar(1); s.position.y = 0; });
    v.lot.visible = stage <= 0;
    v.ghost.visible = stage <= 0;
    v.base.visible = stage > 0;
    v.spin.visible = stage > 0 && stage >= v.iconFrom;
    const at = stage > 0 ? v.spinAt[Math.min(2, stage - 1)] : null;
    if (at) { v.spin.position.copy(at); v.spinY0 = at.y; }
    this.showMachine(v);
  }

  /** Auto-production state (GLB machines with `machineShown: autoProd` appear only while it runs). */
  setMachine(id: BizId, on: boolean): void {
    const v = this.views.get(id)!;
    if (v.machineOn === on) return;
    v.machineOn = on;
    this.showMachine(v);
  }

  private showMachine(v: BizView): void {
    if (v.machine) v.machine.visible = v.owned && (v.machineAlways || v.machineOn);
  }

  /** Build moment: the new stage rises with an easeOutBack squash and a bounce. */
  playBuild(id: BizId, stage: number): void {
    const v = this.views.get(id)!;
    this.setStage(id, stage);
    v.buildT = 0;
    v.buildStage = stage;
  }

  finishAll(): void { for (const v of this.views.values()) if (v.buildT >= 0) { v.buildT = -1; const s = v.buildStage; v.shown = -1; this.setStage(v.id, s); } }

  update(dt: number, time: number, producing: (id: BizId) => boolean): void {
    for (const v of this.views.values()) {
      if (v.spin.visible) { v.spin.rotation.y = time * 1.6; v.spin.position.y = v.spinY0 + Math.sin(time * 2.2) * 0.05; }
      const on = v.owned && producing(v.id);
      if (v.machineSpin) v.machineSpin.rotation.y += dt * (on ? 5 : 0);
      if (v.machineBob) v.machineBob.position.y = (v.machineBob.userData.y0 ??= v.machineBob.position.y) + (on ? Math.abs(Math.sin(time * 6)) * 0.12 : 0);
      if (v.buildT < 0) continue;
      v.buildT += dt;
      const T = EMPIRE_VIEW.buildRise;
      const k = Math.min(1, v.buildT / T);
      const target = v.stages[Math.max(0, v.buildStage - 1)];
      const e = easeOutBack(k);
      const sq = 1 + Math.sin(k * PI) * 0.18;
      target.scale.set(e * (2 - sq) + (1 - e) * 0.2, Math.max(0.05, e * sq), e * (2 - sq) + (1 - e) * 0.2);
      if (v.buildT >= T * 0.35 && !v.root.userData.rose) { v.root.userData.rose = true; this.onRise?.(v.id); }
      if (k >= 1) { target.scale.setScalar(1); v.buildT = -1; v.root.userData.rose = false; }
    }
  }

  /** Spin-icon pivot of a business (the scene puts the product mesh on it). */
  spinPivot(id: BizId): THREE.Object3D { return this.views.get(id)!.spin; }

  // ------------------------------------------------------------ district.glb

  /**
   * Applies district.glb: every recognised node replaces its placeholder part (missing nodes keep the placeholder).
   * Returns true if anything was used.
   */
  applyGlb(scene: THREE.Object3D): boolean {
    const get = (n: string) => scene.getObjectByName(n) ?? null;
    let used = false;
    const take = (o: THREE.Object3D, parent: THREE.Object3D) => {
      o.removeFromParent();
      o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = !/ground/.test(m.name); m.receiveShadow = true; } });
      parent.add(o);
      used = true;
    };
    const ground = get('district_ground');
    if (ground) {
      take(ground, this.group);
      for (const c of [...this.placeholder.children]) if (!(c instanceof THREE.Group && BIZ_IDS.includes(c.name as BizId))) c.visible = false;
    }
    const gate = get('run_gate');
    if (gate) take(gate, this.group);
    const wh = get('warehouse');
    if (wh) take(wh, this.group);
    const st = get('warehouse_stock');
    if (st) {
      st.updateMatrixWorld(true);
      const p = new THREE.Vector3().setFromMatrixPosition(st.matrixWorld);
      const u = st.userData as { cols?: number; rows?: number; dx?: number; dz?: number };
      if (Number(u.cols) > 0) this.stockCols = Number(u.cols);
      if (Number(u.rows) > 0) this.stockRows = Number(u.rows);
      if (Number(u.dx) > 0) this.stockStep.x = Number(u.dx);
      if (Number(u.dz) > 0) this.stockStep.z = Number(u.dz);
      this.stockOrigin.copy(p);
    }
    for (const id of BIZ_IDS) {
      const v = this.views.get(id)!;
      const r = get(id);
      if (!r) continue;
      r.updateMatrixWorld(true);
      const ru = r.userData as { stageMode?: string; iconFromStage?: number; machineShown?: string };
      // spin-icon pivots per stage (the TA's static icons are hidden: the scene draws the spinning product there)
      for (let k = 1; k <= 3; k++) {
        const si = r.getObjectByName(`${id}_s${k}_spin_icon`) ?? (k === 1 ? r.getObjectByName(`${id}_spin_icon`) : undefined);
        if (si) { v.spinAt[k - 1] = new THREE.Vector3().setFromMatrixPosition(si.matrixWorld).sub(v.root.position); si.visible = false; }
      }
      if (Number(ru.iconFromStage) >= 1) v.iconFrom = Number(ru.iconFromStage);
      v.replace = ru.stageMode === 'replace';
      const stages = [1, 2, 3].map((i) => r.getObjectByName(`${id}_s${i}`) ?? null);
      if (stages[0]) {
        v.stages.forEach((s, i) => { s.removeFromParent(); const g = stages[i]; if (g) { const grp = new THREE.Group(); grp.name = `${id}_s${i + 1}`; take(g, grp); g.position.sub(v.root.position).add(r.position); v.root.add(grp); v.stages[i] = grp; } else { const grp = new THREE.Group(); v.root.add(grp); v.stages[i] = grp; } });
      }
      const lot = r.getObjectByName(`${id}_lot`);
      if (lot) { v.lot.clear(); take(lot, v.lot); lot.position.sub(v.root.position).add(r.position); }
      const slots = this.slots.get(id)!;
      for (let i = 0; i < 12; i++) {
        const e = r.getObjectByName(`${id}_slot_${i}`);
        if (e) slots[i] = new THREE.Vector3().setFromMatrixPosition(e.matrixWorld);
      }
      const out = r.getObjectByName(`${id}_machine_out`);
      if (out) this.machineOut.get(id)!.setFromMatrixPosition(out.matrixWorld);
      const ms = r.getObjectByName(`${id}_machine_spin`); if (ms) v.machineSpin = ms;
      const mb = r.getObjectByName(`${id}_machine_bob`); if (mb) v.machineBob = mb;
      // owned-only parts outside the stages: the vitrine counter (slots above), the machine, the stock post
      const rel = (o: THREE.Object3D) => o.position.sub(v.root.position).add(r.position);
      const vit = r.getObjectByName(`${id}_vitrine`);
      if (vit) { take(vit, v.base); rel(vit); }
      const stock = r.getObjectByName(`${id}_stock`);
      if (stock) { take(stock, v.base); rel(stock); }
      const mach = r.getObjectByName(`${id}_machine`);
      if (mach) {
        take(mach, v.root); rel(mach);
        v.machine = mach;
        v.machineAlways = ((mach.userData as { shownWhen?: string }).shownWhen ?? ru.machineShown ?? 'always') === 'always';
      }
      v.shown = -1;
      used = true;
    }
    if (used) this.source = 'glb';
    return used;
  }

  /** Product sitting on a business (for the spin icon). */
  static productOf(id: BizId): ProductId { return BUSINESSES[id].product; }
}

export type { RectC };
