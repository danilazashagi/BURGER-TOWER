// Food Empire Rush v0.3: the empire district "Burger Street" (replaces the Burger Plaza behind Game.openTown /
// leaveTown). Own THREE.Scene + camera on the shared renderer; hemisphere + ONE shadowed sun whose shadow camera is
// fitted once to the whole district and never moves (no shadow swim / flicker). The economy lives in EmpireSim
// (pure, runs in every state); this scene only feeds it the player position while open and draws its state:
// warehouse stock, the player's carried stack (springy), vitrine items, customers / workers, pads, boxes in flight.
// Every product is drawn through ProductMeshes (one InstancedMesh per product part). Models: district.glb /
// products.glb / player.glb / people.glb when loaded (fetched after boot, applied in idle slices; a late file swaps
// in at a calm moment while open), else procedural placeholders.

import * as THREE from 'three';
import type { SfxId } from '../audio/Audio';
import { BUSINESSES, type BizId, type ProductId } from '../config/empire';
import { DISTRICT, PAD_SLOTS } from '../config/districtLayout';
import { EMPIRE_CAM, EMPIRE_VIEW } from '../config/empireScene';
import { TOWN, padFillTime } from '../config/town';
import type { EmpireSim, PadOffer } from '../meta/EmpireSim';
import { BIZ_IDS, PRODUCT_IDS } from '../meta/EmpireState';
import { warmGpu } from '../render/geo';
import { Kit, glowMaterial, kitMaterial, kitMesh } from '../render/kit';
import { Particles } from '../render/Particles';
import { DistrictMap } from './empire/DistrictMap';
import { empireLoaded, empireSettled, prefetchEmpire } from './empire/EmpireLoad';
import { PeopleView } from './empire/People';
import { ProductMeshes } from './empire/Products';
import { ZoneDecals } from './empire/ZoneDecals';
import { Controls } from './town/Controls';
import { Grid } from './town/Grid';
import { PadCoins, PadDecals } from './town/PadDecals';
import { Player } from './town/Player';

const SUN_OFFSET = new THREE.Vector3(14, 30, 16);

export interface EmpireHost {
  renderer: THREE.WebGLRenderer;
  environment: THREE.Texture | null;
  sim: EmpireSim;
  /** This tab holds the passive lock (only the holder simulates, transfers and drains pads). */
  canAct(): boolean;
  sfx(id: SfxId, step?: number): void;
  /** A sale was credited (money already added). `visible` = the scene is open (world point of the vitrine). */
  onSale(amount: number, x: number, y: number, z: number, visible: boolean): void;
  /** A pad purchase completed. */
  onBuilt(o: Readonly<PadOffer>): void;
  /** The player walked onto the RUN circle. */
  onRunPad(): void;
  /** A lazily loaded model arrived (Game schedules the idle preparation; while open the scene swaps it itself). */
  modelsArrived?(): void;
}

/** Pad runtime (per PAD_SLOTS index). */
interface PadRt { inside: boolean; dwell: number; draining: boolean; rearm: boolean; budget: number; flowT: number; coinT: number }

const F_CARRY = 0, F_VIT = 1, F_WH = 2, F_GONE = 3;
interface Flight {
  on: boolean; p: ProductId; kind: number; biz: number; idx: number;
  t: number; dur: number; x0: number; y0: number; z0: number; arc: number; spin: number;
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpE = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const tmpMove = { x: 0, z: 0 };

export class EmpireScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 260);
  readonly player = new Player();
  readonly controls: Controls;
  readonly map = new DistrictMap();
  readonly products = new ProductMeshes();
  readonly pos = { x: DISTRICT.spawn[0], z: DISTRICT.spawn[1] };
  /** Dev/test steering override (world direction, magnitude 0..1); null = real input. */
  moveOverride: { x: number; z: number } | null = null;
  /** Ground speed (m/s). */
  speed = 0;
  readonly pads: PadRt[];
  private host: EmpireHost;
  private people: PeopleView;
  private zones = new ZoneDecals();
  private decals: PadDecals;
  private coins: PadCoins;
  private particles: Particles;
  private grid: Grid;
  private sun: THREE.DirectionalLight;
  private arrow: THREE.Group;
  private arrowOn = false;
  private arrowPos = new THREE.Vector3();
  private flights: Flight[] = [];
  private carryIn = new Uint8Array(64);
  private vitIn: Uint8Array[] = BIZ_IDS.map(() => new Uint8Array(16));
  private whIn = {} as Record<ProductId, number>;
  private vx = 0;
  private vz = 0;
  private ax = 0;
  private az = 0;
  private yaw = Math.PI;
  /** Carried stack sway (world x/z offset at the top), spring state. */
  private sway = new THREE.Vector2();
  private swayV = new THREE.Vector2();
  private focus = new THREE.Vector3();
  private focusV = new THREE.Vector3();
  private dist = 26;
  private portrait = false;
  private time = 0;
  private active = false;
  private runArmed = false;
  private coinSfxT = 0;
  private pickN = 0;
  private placeN = 0;
  private pickT = 0;
  private warmed = false;
  private compiling = false;
  private compiled = false;
  private rt: THREE.WebGLRenderTarget | null = null;
  private applied = new Set<string>();

  constructor(host: EmpireHost) {
    this.host = host;
    const sky = new THREE.Color('#bfe6fb');
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 70, 170);
    this.scene.environment = host.environment;
    this.scene.environmentIntensity = 0.4;
    this.scene.add(new THREE.HemisphereLight('#fff3e0', '#8fb6dc', 1.05));
    this.sun = new THREE.DirectionalLight('#ffe6c4', 2.5);
    this.sun.castShadow = true;
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    this.fitSun();
    this.scene.add(this.sun, this.sun.target);
    this.particles = new Particles(this.scene);

    this.scene.add(this.map.group, this.zones.group, this.products.group, this.player.root);
    this.map.onRise = (id) => this.riseFx(id);
    this.people = new PeopleView(host.sim);
    this.scene.add(this.people.group);
    this.pads = PAD_SLOTS.map(() => ({ inside: false, dwell: 0, draining: false, rearm: false, budget: 0, flowT: 0, coinT: 0 }));
    this.decals = new PadDecals(PAD_SLOTS.map((s) => ({ x: s.x, z: s.z, w: s.w, d: s.d, big: s.big })), 0.03);
    this.scene.add(this.decals.mesh);
    this.coins = new PadCoins();
    this.coins.onLand = (i, x, z) => {
      this.decals.kick(i, 0.55, 0.22);
      if (Math.random() < 0.5) this.particles.sparkle(x, 0.25, z, '#ffe066', 2, 1.6);
    };
    this.scene.add(this.coins.mesh);
    this.arrow = this.buildArrow();
    this.scene.add(this.arrow);
    for (let i = 0; i < EMPIRE_VIEW.flight.pool; i++) this.flights.push({ on: false, p: 'burger', kind: 0, biz: 0, idx: 0, t: 0, dur: 0.3, x0: 0, y0: 0, z0: 0, arc: 1, spin: 0 });
    for (const p of PRODUCT_IDS) this.whIn[p] = 0;

    const b = DISTRICT.bounds;
    this.grid = new Grid(b, 0.25);
    this.composeGrid();
    this.controls = new Controls(host.renderer.domElement);
    this.bindEvents();
    this.syncStages(true);
  }

  // ------------------------------------------------------------ setup

  private fitSun(): void {
    // fixed: the whole district (+ margin) in light space, computed once
    const [x0, z0, x1, z1] = DISTRICT.bounds;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.sun.position.set(cx + SUN_OFFSET.x, SUN_OFFSET.y, cz + SUN_OFFSET.z);
    this.sun.target.position.set(cx, 0, cz);
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
    const view = new THREE.Matrix4().lookAt(this.sun.position, this.sun.target.position, UP).invert();
    const box = new THREE.Box3();
    const m = 3;
    for (const x of [x0 - m, x1 + m]) for (const z of [z0 - m, z1 + m]) for (const y of [0, 9]) box.expandByPoint(tmpV.set(x, y, z).applyMatrix4(view));
    const c = this.sun.shadow.camera;
    c.left = box.min.x; c.right = box.max.x; c.bottom = box.min.y; c.top = box.max.y;
    c.near = Math.max(0.5, -box.max.z - 2); c.far = -box.min.z + 2;
    c.updateProjectionMatrix();
  }

  private composeGrid(): void {
    this.grid.clear();
    for (const r of this.map.colliders) this.grid.block(r[0], r[1], r[2], r[3]);
    this.grid.compose([]);
  }

  private buildArrow(): THREE.Group {
    const k = new Kit();
    k.cone(0.42, 0.62, 0, 0, 0, { c: '#ffd23f', glow: true }, 4, Math.PI);
    k.box(0.28, 0.6, 0.28, 0, 0.3, 0, { c: '#ffd23f', glow: true }, 0, Math.PI / 4);
    const g = kitMesh(k.build(), kitMaterial(), glowMaterial(), false);
    g.visible = false;
    g.name = 'tutArrow';
    return g;
  }

  /** Onboarding arrow over a world point (null hides it). */
  setArrow(x: number | null, y = 0, z = 0): void {
    this.arrowOn = x !== null;
    if (x !== null) this.arrowPos.set(x, y, z);
  }

  // ------------------------------------------------------------ sim events → visuals

  private bindEvents(): void {
    const sim = this.host.sim;
    sim.ev = {
      pickup: (p, k) => {
        if (!this.active) return;
        // the top box of that product in the warehouse flies into the arms
        const cell = this.whOffset(p) + this.host.sim.state.warehouse[p];
        this.map.stockCell(Math.min(cell, this.map.stockCapacityShown - 1), this.products.h[p], tmpV);
        this.launch(p, F_CARRY, 0, k, tmpV.x, tmpV.y, tmpV.z);
        this.pickT = 0.4;
        this.host.sfx('box_pickup', Math.min(16, this.pickN++));
        this.player.pickupKick(this.speed);
      },
      place: (biz, p, k, slot) => {
        if (!this.active) return;
        this.carryPos(k, p, tmpV);
        // boxes above k shift down by one; flights aiming at the stack shift too
        for (const f of this.flights) if (f.on && f.kind === F_CARRY && f.idx > k) f.idx--;
        this.launch(p, F_VIT, BIZ_IDS.indexOf(biz), slot, tmpV.x, tmpV.y, tmpV.z);
        this.pickT = 0.4;
        this.host.sfx('box_place', Math.min(16, this.placeN++));
      },
      sale: (biz, amount, slot, ci) => {
        const bi = BIZ_IDS.indexOf(biz);
        this.map.slot(biz, slot, tmpV);
        if (this.active) {
          // an item still in flight to the sold slot lands and vanishes
          for (const f of this.flights) if (f.on && f.kind === F_VIT && f.biz === bi && f.idx === slot) f.kind = F_GONE;
          this.particles.sparkle(tmpV.x, tmpV.y + 0.3, tmpV.z, '#ffe066', 8, 2.2);
          this.people.paid(biz, ci);
          this.host.sfx('sale');
        }
        this.host.onSale(amount, tmpV.x, tmpV.y + 0.4, tmpV.z, this.active);
      },
      workerLoad: () => undefined,
      workerPlace: (biz, slot) => {
        if (!this.active) return;
        const w = this.host.sim.rt[biz].worker;
        this.launch(this.host.sim.rt[biz].product, F_VIT, BIZ_IDS.indexOf(biz), slot, w.x, 1.0, w.z);
        if (this.near(w.x, w.z, 10)) this.host.sfx('box_place');
      },
      produced: (biz, where, slot) => {
        if (!this.active) return;
        const p = this.host.sim.rt[biz].product;
        this.map.machineOutput(biz, tmpV);
        if (where === 'vitrine') this.launch(p, F_VIT, BIZ_IDS.indexOf(biz), slot, tmpV.x, tmpV.y, tmpV.z);
        else this.launch(p, F_WH, 0, slot, tmpV.x, tmpV.y, tmpV.z);
        this.particles.puff(tmpV.x, tmpV.y, tmpV.z, '#ffffff', 2, 0.25);
        if (this.near(tmpV.x, tmpV.z, 9)) this.host.sfx('machine_pop');
      },
      built: (o) => {
        if (this.active) {
          const sl = o.slot;
          this.host.sfx(o.track === 'worker' ? 'worker_hire' : 'pad_done');
          this.particles.ring(sl.x, 0.2, sl.z, '#ffe066', 24, 5, 0.1);
          if (o.biz) {
            const st = this.host.sim.stage(o.biz);
            if (o.kind === 'buy' || st !== this.map.views.get(o.biz)!.shown) this.map.playBuild(o.biz, st);
            else { const v = this.map.views.get(o.biz)!; this.particles.sparkle(v.root.position.x, 2.5, v.root.position.z + 1, '#ffe066', 30, 5); this.host.sfx('upgrade'); }
          } else this.host.sfx('upgrade');
          this.player.cheer();
        }
        this.host.onBuilt(o);
      },
    };
  }

  private near(x: number, z: number, r: number): boolean { return Math.hypot(x - this.pos.x, z - this.pos.z) < r; }

  /** Stock cell offset of a product (products share one grid: burger first, then the rest). */
  private whOffset(p: ProductId): number {
    let o = 0;
    for (const q of PRODUCT_IDS) { if (q === p) return o; o += this.host.sim.state.warehouse[q]; }
    return o;
  }

  private launch(p: ProductId, kind: number, biz: number, idx: number, x: number, y: number, z: number): void {
    const f = this.flights.find((q) => !q.on);
    if (!f) return;
    const F = EMPIRE_VIEW.flight;
    f.on = true; f.p = p; f.kind = kind; f.biz = biz; f.idx = idx; f.t = 0;
    f.x0 = x; f.y0 = y; f.z0 = z;
    this.flightTarget(f, tmpV2);
    const d = Math.hypot(tmpV2.x - x, tmpV2.z - z);
    f.dur = Math.min(kind === F_WH ? 0.9 : F.max, Math.max(F.min, d * F.perMetre + F.min * 0.5));
    f.arc = F.arc * Math.min(1.6, 0.5 + d * 0.12);
    f.spin = (Math.random() - 0.5) * 2.4;
    if (kind === F_WH) this.whIn[p]++;
  }

  private flightTarget(f: Flight, out: THREE.Vector3): THREE.Vector3 {
    if (f.kind === F_CARRY) return this.carryPos(f.idx, f.p, out);
    if (f.kind === F_WH) {
      const cell = this.whOffset(f.p) + Math.max(0, this.host.sim.state.warehouse[f.p] - this.whIn[f.p]);
      return this.map.stockCell(Math.min(cell, this.map.stockCapacityShown - 1), this.products.h[f.p], out);
    }
    return this.map.slot(BIZ_IDS[f.biz], f.idx, out);
  }

  // ------------------------------------------------------------ carried stack

  /** World bottom-centre of carried box k (product p), incl. the sway. */
  private carryPos(k: number, p: ProductId, out: THREE.Vector3): THREE.Vector3 {
    const s = this.host.sim.state.carried;
    this.player.carryAnchor.getWorldPosition(out);
    out.y -= this.products.h[s[0] ?? p] * 0.5;
    const gap = EMPIRE_VIEW.carry.gap;
    for (let i = 0; i < k && i < s.length; i++) out.y += this.products.h[s[i]] + gap;
    const C = EMPIRE_VIEW.carry, lag = Math.min(C.maxLag, k * C.lagPerBox);
    out.x += this.sway.x * lag;
    out.z += this.sway.y * lag;
    return out;
  }

  // ------------------------------------------------------------ assets

  loadModels(): void {
    prefetchEmpire(() => { if (this.pending()) this.host.modelsArrived?.(); });
  }

  /** A loaded file is waiting to be applied. */
  pending(): boolean {
    for (const [f, g] of empireLoaded) if (g && !this.applied.has(f)) return true;
    return false;
  }

  /** Applies ONE arrived file (cheap: clones / re-parents, no GPU work). Returns false if none was waiting. */
  private applyOne(): boolean {
    for (const [f, g] of empireLoaded) {
      if (!g || this.applied.has(f)) continue;
      this.applied.add(f);
      if (f === 'player') this.player.applyGlb(g, null);
      else if (f === 'people') { this.people.applyGlb(g); if (!empireLoaded.get('player')) this.player.applyGlb(null, g); }
      else if (f === 'products') this.products.applyGlb(g);
      else if (f === 'district') { if (this.map.applyGlb(g.scene)) { this.composeGrid(); this.syncStages(true); } }
      this.warmed = false;
      this.compiled = false;
      return true;
    }
    return false;
  }

  /** Applies every arrived file (open). */
  private applyPending(): void { while (this.applyOne()) { /* next */ } }

  /**
   * Idle preparation step (any non-empire state). `light` (a run is on screen): only applies an arrived file (a few
   * ms, no GPU work). Otherwise also the async program compile and then the shadow / texture warm draw. Returns
   * true while more work is left.
   */
  prepareStep(light = false): boolean {
    if (this.active) return false;
    this.loadModels();
    if (this.applyOne()) return true;
    if (light || this.warmed) return false;
    if (this.compiling) return true;
    if (!this.compiled) {
      this.compiling = true;
      this.warmSetup(true);
      this.host.renderer.compileAsync(this.scene, this.camera).catch(() => undefined).then(() => { this.compiling = false; this.compiled = true; if (!this.active) this.warmSetup(false); });
      return true;
    }
    this.prepare();
    return !empireSettled();
  }

  /**
   * While the empire is open: a model that arrived after the open is swapped in at a calm moment (no box in flight,
   * the player outside the transfer zones and pads, no build animation): one quick swap beats a placeholder visit.
   * Its programs compile in the background (KHR_parallel_shader_compile where available).
   */
  private swapWhileOpen(): void {
    if (!this.pending() || this.compiling) return;
    if (this.host.sim.zone >= 0 || this.flights.some((f) => f.on) || this.pads.some((p) => p.draining || p.dwell > 0)) return;
    for (const v of this.map.views.values()) if (v.buildT >= 0) return;
    if (!this.applyOne()) return;
    this.player.setCarry(this.host.sim.state.carried.length > 0);
    this.syncStages(true);
    this.compiling = true;
    this.host.renderer.compileAsync(this.scene, this.camera).catch(() => undefined).then(() => { this.compiling = false; this.compiled = true; });
  }

  /** Shows one instance of every product + every pad / people mesh for a warm-up pass. */
  private warmSetup(on: boolean): void {
    this.syncStages(true);
    this.placeCamera(true);
    this.products.begin();
    if (on) for (const p of PRODUCT_IDS) { tmpM.makeTranslation(0, -5, 0); this.products.add(p, tmpM); }
    this.products.end();
    this.scene.updateMatrixWorld();
  }

  /** Builds GPU state ahead of the first open: programs (incl. shadow depth) + textures. */
  prepare(): void {
    this.applyPending();
    if (this.warmed) return;
    this.warmSetup(true);
    warmGpu(this.host.renderer, this.scene, this.camera);
    const r = this.host.renderer;
    this.rt ??= new THREE.WebGLRenderTarget(16, 16);
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    const seen = new Set<string>();
    const meshes: Array<[THREE.Mesh, boolean, boolean]> = [];
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const key = `${mats.map((x) => x.id).join(',')}|${(m as THREE.SkinnedMesh).isSkinnedMesh ? 1 : 0}${(m as THREE.InstancedMesh).isInstancedMesh ? 1 : 0}`;
      meshes.push([m, m.visible, m.frustumCulled]);
      const first = !seen.has(key);
      seen.add(key);
      m.visible = first; m.frustumCulled = !first;
    });
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    const cam = this.camera.clone();
    cam.layers.set(31);
    const lights: THREE.Light[] = [];
    this.scene.traverse((o) => { if ((o as THREE.Light).isLight) lights.push(o as THREE.Light); });
    for (const l of lights) l.layers.enable(31);
    r.render(this.scene, cam);
    for (const l of lights) l.layers.disable(31);
    r.setRenderTarget(prev);
    for (const [m, v, f] of meshes) { m.visible = v; m.frustumCulled = f; }
    for (const o of hidden) o.visible = false;
    this.warmSetup(false);
    this.syncStages(true);
    this.warmed = true;
  }

  // ------------------------------------------------------------ open / close

  /** Shows the district. `saved` = last position (null / unsafe = spawn). `seedWaiting` = first visit after run 1. */
  open(saved: [number, number] | null, seedWaiting: boolean): void {
    this.applyPending();
    if (!this.warmed) this.prepare();
    this.active = true;
    this.controls.active = true;
    this.controls.reset();
    this.moveOverride = null;
    this.particles.clear();
    this.coins.clear();
    for (const f of this.flights) f.on = false;
    for (const p of PRODUCT_IDS) this.whIn[p] = 0;
    this.people.reset();
    this.syncStages(true);
    const R = DISTRICT.runPad;
    let sx = DISTRICT.spawn[0], sz = DISTRICT.spawn[1];
    if (saved && Math.hypot(saved[0] - R.pos[0], saved[1] - R.pos[1]) > R.r + 1 && !this.grid.blocked(saved[0], saved[1], TOWN.player.radius)) { sx = saved[0]; sz = saved[1]; }
    this.grid.nearestFree(sx, sz, TOWN.player.radius, this.pos);
    this.vx = this.vz = this.ax = this.az = 0;
    this.speed = 0;
    this.yaw = Math.PI;
    this.sway.set(0, 0); this.swayV.set(0, 0);
    this.player.root.position.set(this.pos.x, 0, this.pos.z);
    this.player.root.rotation.y = this.yaw;
    this.player.setCarry(this.host.sim.state.carried.length > 0);
    for (let i = 0; i < this.pads.length; i++) { const p = this.pads[i]; p.dwell = 0; p.draining = false; p.budget = 0; p.inside = this.insidePad(i); p.rearm = p.inside; }
    this.runArmed = !this.onRun();
    if (seedWaiting) this.host.sim.seedWaiting('burgerStand');
    this.placeCamera(true);
  }

  /** Hides the district: stops drains (deposits are in the save), finishes builds. Returns the player position. */
  close(): [number, number] {
    this.stopAllDrains();
    this.map.finishAll();
    this.coins.clear();
    this.active = false;
    this.controls.active = false;
    this.controls.reset();
    this.host.sim.flush();
    return [Math.round(this.pos.x * 10) / 10, Math.round(this.pos.z * 10) / 10];
  }

  get isOpen(): boolean { return this.active; }

  stopAllDrains(): void {
    let any = false;
    for (const p of this.pads) { if (p.draining || p.budget > 0) any = true; if (p.draining || p.dwell > 0) p.rearm = true; p.draining = false; p.dwell = 0; p.budget = 0; p.flowT = 0; }
    if (any) this.host.sim.flush();
  }

  // ------------------------------------------------------------ frame

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    this.portrait = this.camera.aspect < 1;
    const C = EMPIRE_CAM;
    this.camera.fov = this.portrait ? C.fovPortrait : C.fovDesktop;
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360);
    const halfW = (this.portrait ? C.viewWidthPortrait : C.viewWidthDesktop) / 2;
    let d = halfW / (tanV * this.camera.aspect);
    // short landscape screens: keep at least viewHeightMin metres of ground in view vertically
    const pitch = (C.pitch * Math.PI) / 180;
    if (!this.portrait) d = Math.max(d, (C.viewHeightMin * Math.sin(pitch)) / (2 * tanV));
    this.dist = Math.max(C.distMin, Math.min(C.distMax, d));
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    this.time += dt;
    const P = TOWN.player;
    const sim = this.host.sim;
    // ---- input → velocity
    if (this.moveOverride) { tmpMove.x = this.moveOverride.x; tmpMove.z = this.moveOverride.z; }
    else this.controls.read(tmpMove);
    const tx = tmpMove.x * P.speed, tz = tmpMove.z * P.speed;
    const k = 1 - Math.exp(-dt / (P.accelTime / 3));
    const ovx = this.vx, ovz = this.vz;
    this.vx += (tx - this.vx) * k;
    this.vz += (tz - this.vz) * k;
    if (Math.abs(this.vx) < 1e-3) this.vx = 0;
    if (Math.abs(this.vz) < 1e-3) this.vz = 0;
    const ox = this.pos.x, oz = this.pos.z;
    this.grid.move(this.pos, this.vx * dt, this.vz * dt, P.radius);
    this.speed = Math.hypot(this.pos.x - ox, this.pos.z - oz) / Math.max(dt, 1e-4);
    if (dt > 0) { this.ax = (this.vx - ovx) / dt; this.az = (this.vz - ovz) / dt; }
    if (Math.hypot(tmpMove.x, tmpMove.z) > 0.05) {
      const want = Math.atan2(tmpMove.x, tmpMove.z);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-dt / 0.05));
    }
    this.player.root.position.set(this.pos.x, 0, this.pos.z);
    this.player.root.rotation.y = this.yaw;

    // ---- the economy step (lock holder only) with the player's position: transfers fire visual events
    if (this.host.canAct()) sim.update(dt, this.pos.x, this.pos.z);
    this.swapWhileOpen();
    this.pickT -= dt;
    if (this.pickT <= 0) { this.pickN = 0; this.placeN = 0; }
    this.player.setCarry(sim.state.carried.length > 0);

    // ---- pads, RUN circle
    const draining = this.updatePads(dt);
    const on = this.onRun();
    if (!on) this.runArmed = true;
    else if (this.runArmed) { this.runArmed = false; this.stopAllDrains(); this.host.onRunPad(); }
    this.player.update(dt, this.speed, draining, false);

    // ---- carried stack sway: spring driven by the player's acceleration (lags behind starts and stops)
    const C = EMPIRE_VIEW.carry;
    const w = Math.sqrt(C.stiffness), h = Math.min(dt, 1 / 30);
    const fx = -this.ax * C.accelGain, fz = -this.az * C.accelGain;
    this.swayV.x += (fx - C.stiffness * this.sway.x - 2 * C.damping * w * this.swayV.x) * h;
    this.swayV.y += (fz - C.stiffness * this.sway.y - 2 * C.damping * w * this.swayV.y) * h;
    this.sway.x = Math.max(-1, Math.min(1, this.sway.x + this.swayV.x * h));
    this.sway.y = Math.max(-1, Math.min(1, this.sway.y + this.swayV.y * h));

    // ---- visuals
    this.syncStages(false);
    this.map.update(dt, this.time, (id) => sim.prodTime(id) > 0 && !(BUSINESSES[id].kind === 'big' && sim.warehouseFull(BUSINESSES[id].product)));
    this.zones.update(dt, sim.zone, on, (id) => sim.state.biz[id].owned);
    this.coins.update(dt);
    this.decals.update(dt, this.time);
    this.particles.update(dt);
    this.updateFlights(dt);
    if (this.arrowOn) {
      this.arrow.visible = true;
      this.arrow.position.set(this.arrowPos.x, this.arrowPos.y + 0.4 + Math.abs(Math.sin(this.time * 4)) * 0.45, this.arrowPos.z);
      this.arrow.rotation.y = this.time * 2;
    } else this.arrow.visible = false;
    this.placeCamera(false, dt);
    this.scene.updateMatrixWorld();
    this.drawProducts(dt);
    tmpV.set(this.pos.x, 0.9, this.pos.z).project(this.camera);
    this.controls.playerX = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    this.controls.playerY = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
  }

  private syncStages(force: boolean): void {
    const sim = this.host.sim;
    for (const id of BIZ_IDS) {
      const v = this.map.views.get(id)!;
      const st = sim.stage(id);
      if (force || (v.buildT < 0 && v.shown !== st)) this.map.setStage(id, st);
      this.map.setMachine(id, sim.prodTime(id) > 0);
    }
  }

  private riseFx(id: BizId): void {
    const v = this.map.views.get(id)!;
    const x = v.root.position.x, z = v.root.position.z;
    const s = BUSINESSES[id].kind === 'big' ? 1.4 : 0.8;
    this.particles.dust(x, 0.4, z, '#efe3cf', 24, 3 * s, 0.45);
    this.particles.confettiBurst(x, v.height, z + 1, 70, 8);
    this.particles.sparkle(x, v.height * 0.6, z + 1.5, '#ffe066', 36, 6);
    this.host.sfx('build');
  }

  private updateFlights(dt: number): void {
    for (const f of this.flights) {
      if (!f.on) continue;
      f.t += dt / f.dur;
      if (f.t >= 1) {
        f.on = false;
        if (f.kind === F_WH) this.whIn[f.p] = Math.max(0, this.whIn[f.p] - 1);
        if (f.kind === F_VIT || f.kind === F_GONE) {
          this.flightTarget(f, tmpV);
          this.particles.puff(tmpV.x, tmpV.y + 0.1, tmpV.z, '#ffffff', 1, 0.18);
        }
      }
    }
  }

  /** All product instances: warehouse stock, carried stack, vitrines, flights, workers' loads, hands, spin icons. */
  private drawProducts(dt: number): void {
    void dt;
    const sim = this.host.sim, s = sim.state, pm = this.products;
    pm.begin();
    // incoming markers (allocation-free): flights reserve their destination
    this.carryIn.fill(0);
    for (const a of this.vitIn) a.fill(0);
    for (const f of this.flights) {
      if (!f.on) continue;
      if (f.kind === F_CARRY && f.idx < 64) this.carryIn[f.idx] = 1;
      else if (f.kind === F_VIT && f.idx < 16) this.vitIn[f.biz][f.idx] = 1;
    }
    // warehouse stock (cells shared by products, burger first)
    let cell = 0;
    const capShown = this.map.stockCapacityShown;
    for (const p of PRODUCT_IDS) {
      const n = s.warehouse[p] - this.whIn[p];
      for (let i = 0; i < n && cell < capShown; i++, cell++) {
        this.map.stockCell(cell, pm.h[p], tmpV);
        tmpQ.setFromAxisAngle(UP, ((cell * 7) % 5 - 2) * 0.03);
        tmpM.compose(tmpV, tmpQ, tmpS.set(1, 1, 1));
        pm.add(p, tmpM);
      }
      cell += Math.max(0, this.whIn[p]);
    }
    // carried stack
    tmpQ.setFromAxisAngle(UP, this.yaw);
    for (let i = 0; i < s.carried.length; i++) {
      if (this.carryIn[i]) continue;
      this.carryPos(i, s.carried[i], tmpV);
      tmpM.compose(tmpV, tmpQ, tmpS.set(1, 1, 1));
      pm.add(s.carried[i], tmpM);
    }
    // vitrines
    BIZ_IDS.forEach((id, bi) => {
      const b = s.biz[id];
      if (!b.owned) return;
      const p = sim.rt[id].product;
      const n = Math.min(b.vitrine, this.map.slotCount(id));
      for (let i = 0; i < n; i++) {
        if (this.vitIn[bi][i]) continue;
        this.map.slot(id, i, tmpV);
        tmpM.compose(tmpV, tmpQ.identity(), tmpS.set(1, 1, 1));
        pm.add(p, tmpM);
      }
      // spin icon
      const piv = this.map.spinPivot(id);
      if (piv.visible) { const sc = EMPIRE_VIEW.spinIconScale; tmpM.copy(piv.matrixWorld).scale(tmpS.set(sc, sc, sc)); pm.add(p, tmpM); }
    });
    // flights: eased arc toward the (moving) destination with a little tumble
    for (const f of this.flights) {
      if (!f.on) continue;
      this.flightTarget(f, tmpV2);
      const t = f.t, e = t * (2 - t);
      tmpV.set(f.x0 + (tmpV2.x - f.x0) * e, f.y0 + (tmpV2.y - f.y0) * t + Math.sin(t * Math.PI) * f.arc, f.z0 + (tmpV2.z - f.z0) * e);
      tmpQ.setFromEuler(tmpE.set(f.spin * Math.sin(t * Math.PI), this.yaw * (f.kind === F_CARRY ? t : 0), 0));
      const sc = f.kind === F_GONE ? 1 - t * 0.6 : 1;
      tmpM.compose(tmpV, tmpQ, tmpS.set(sc, sc, sc));
      pm.add(f.p, tmpM);
    }
    // people: bought items in hand, workers' loads
    this.people.update(dt, sim, (id, x, y, z, yaw) => {
      const sc = EMPIRE_VIEW.handItemScale;
      tmpQ.setFromAxisAngle(UP, yaw);
      tmpM.compose(tmpV.set(x, y - pm.h[sim.rt[id].product] * sc * 0.5, z), tmpQ, tmpS.set(sc, sc, sc)); // anchor = box centre
      pm.add(sim.rt[id].product, tmpM);
    }, (id, x, y, z, yaw) => {
      const p = sim.rt[id].product, n = s.biz[id].workerCarry;
      tmpQ.setFromAxisAngle(UP, yaw);
      for (let i = 0; i < n; i++) { tmpM.compose(tmpV.set(x, y - pm.h[p] * 0.5 + i * (pm.h[p] + 0.01), z), tmpQ, tmpS.set(1, 1, 1)); pm.add(p, tmpM); }
    });
    pm.end();
  }

  private insidePad(i: number): boolean {
    const s = PAD_SLOTS[i], m = TOWN.pad.margin * 0.5;
    return Math.abs(this.pos.x - s.x) < s.w / 2 + m && Math.abs(this.pos.z - s.z) < s.d / 2 + m;
  }
  onRun(): boolean { const R = DISTRICT.runPad; return Math.hypot(this.pos.x - R.pos[0], this.pos.z - R.pos[1]) < R.r; }

  /** Pad state machine: dwell → drain at cost / T(cost) $/s via EmpireSim.pay → bought. True while draining. */
  private updatePads(dt: number): boolean {
    const D = TOWN.pad, sim = this.host.sim;
    let draining = false;
    this.coinSfxT = Math.max(0, this.coinSfxT - dt);
    for (let i = 0; i < this.pads.length; i++) {
      const p = this.pads[i], o = sim.offers[i];
      const was = p.inside;
      const inside = o.on && this.insidePad(i);
      p.inside = inside;
      if (inside && !was) this.decals.kick(i, 0.25, 0.9);
      p.flowT = Math.max(0, p.flowT - dt);
      const left = o.cost - o.deposit;
      if (!inside) {
        if (p.draining) sim.flush();
        p.dwell = 0; p.draining = false; p.budget = 0; p.rearm = false;
      } else if (!p.rearm && sim.money >= 1 && left > 0 && this.host.canAct()) {
        p.dwell = Math.min(D.dwell, p.dwell + dt);
        if (p.dwell >= D.dwell) {
          if (!p.draining) { p.draining = true; p.budget = 0; p.coinT = 0; }
          p.budget += (o.cost / padFillTime(o.cost)) * dt;
          const whole = Math.floor(p.budget);
          if (whole > 0) {
            const r = sim.pay(i, whole);
            p.budget -= whole;
            if (r.paid > 0) p.flowT = 0.25;
            if (r.paid < whole) p.budget = 0;
            if (r.done) { p.draining = false; p.dwell = 0; p.rearm = true; p.budget = 0; this.decals.kick(i, 1, 1.2); }
          }
          if (p.flowT > 0) {
            p.coinT -= dt;
            while (p.coinT <= 0) { p.coinT += 1 / D.coinsPerSec; this.coins.launch(this.pos.x, 1.25, this.pos.z, PAD_SLOTS[i].x, PAD_SLOTS[i].z, i); }
            if (this.coinSfxT <= 0) {
              this.coinSfxT = 1 / TOWN.coinSfxPerSec;
              this.host.sfx('pad_coin', Math.round((o.deposit / Math.max(1, o.cost)) * 28));
            }
          }
        }
      } else if (p.draining || p.dwell > 0) {
        if (p.draining) sim.flush();
        p.draining = false; p.dwell = 0; p.budget = 0;
      }
      if (p.draining) draining = true;
      const mode = !o.on ? 4 : sim.money < 1 && o.deposit <= 0 ? 3 : o.deposit > 0 ? 1 : 0;
      const dwell = p.inside && !p.draining && !p.rearm && mode < 2 ? p.dwell / D.dwell : p.draining ? 1 : 0;
      this.decals.set(i, o.cost > 0 ? o.deposit / o.cost : 0, dwell, mode);
    }
    return draining;
  }

  /** Pad i is draining right now (UI). */
  padDraining(i: number): boolean { return this.pads[i].draining; }

  private placeCamera(snap: boolean, dt = 0): void {
    const C = EMPIRE_CAM;
    const [b0, b1, b2, b3] = C.clamp;
    const [x0, z0, x1, z1] = DISTRICT.bounds;
    const pull = this.portrait ? 0 : C.centrePull;
    let gx = this.pos.x + this.vx * C.lookAhead * 0.5, gz = this.pos.z - C.lead + this.vz * C.lookAhead * 0.5;
    gx += ((x0 + x1) / 2 - gx) * pull;
    gz += ((z0 + z1) / 2 - gz) * pull;
    gx = Math.max(b0, Math.min(b2, gx));
    gz = Math.max(b1, Math.min(b3, gz));
    if (snap) { this.focus.set(gx, 0, gz); this.focusV.set(0, 0, 0); }
    else {
      const w = 2 / C.follow, ex = Math.exp(-w * dt);
      const ox = this.focus.x - gx, oz = this.focus.z - gz;
      const tx = (this.focusV.x + w * ox) * dt, tz = (this.focusV.z + w * oz) * dt;
      this.focusV.x = (this.focusV.x - w * tx) * ex; this.focusV.z = (this.focusV.z - w * tz) * ex;
      this.focus.x = gx + (ox + tx) * ex; this.focus.z = gz + (oz + tz) * ex;
    }
    const pitch = (C.pitch * Math.PI) / 180;
    this.camera.position.set(this.focus.x, Math.sin(pitch) * this.dist + 0.8, this.focus.z + Math.cos(pitch) * this.dist);
    this.camera.lookAt(this.focus.x, 0.8, this.focus.z);
    this.camera.updateMatrixWorld();
  }

  render(): void { this.host.renderer.render(this.scene, this.camera); }

  /** Screen position (CSS px) of a world point; `on` false when behind the camera. */
  project(x: number, y: number, z: number, out: { x: number; y: number; on: boolean }): void {
    tmpV.set(x, y, z).project(this.camera);
    out.on = tmpV.z < 1;
    out.x = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
  }

  /** World point above the player's carried stack (carry bubble). */
  carryTop(out: THREE.Vector3): THREE.Vector3 {
    const n = this.host.sim.state.carried.length;
    this.carryPos(n, 'burger', out);
    out.y += 0.35;
    if (n === 0) { out.set(this.pos.x, 2.3, this.pos.z); }
    return out;
  }

  /** Coin burst origin for the HUD (player chest). */
  playerChest(out: THREE.Vector3): THREE.Vector3 { return out.set(this.pos.x, 1.3, this.pos.z); }

  debugTeleport(x: number, z: number): void {
    this.grid.nearestFree(x, z, TOWN.player.radius, this.pos);
    this.player.root.position.set(this.pos.x, 0, this.pos.z);
    this.placeCamera(true);
  }

  debugInfo(): Record<string, unknown> {
    return {
      open: this.active, pos: [+this.pos.x.toFixed(2), +this.pos.z.toFixed(2)], speed: +this.speed.toFixed(2), warmed: this.warmed,
      models: { player: this.player.source, people: this.people.source, products: this.products.source, district: this.map.source },
      flights: this.flights.filter((f) => f.on).length, draining: this.pads.some((p) => p.draining), anim: this.player.animInfo(),
      camera: { dist: +this.dist.toFixed(2), fov: this.camera.fov },
    };
  }
}
