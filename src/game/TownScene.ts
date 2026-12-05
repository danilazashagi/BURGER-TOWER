// Burger Plaza (Empire v2, replaces Burger Town): a walkable island plaza with one buy pad per business. Own
// THREE.Scene + camera on the shared renderer, light rig like the run (hemisphere + one shadowed sun following the
// focus). The player walks (kinematic, grid collision), stands on a pad, and after a short dwell the balance
// drains into the business's next stage in small portions (coins fly from the player into the pad; a partial pay is
// kept as a saved deposit). Zones open with their level; the first visit after that plays a skippable opening
// (gate walls sink in a wave, tiles flip in, banner). Models: plaza.glb / mini.glb / biz_<z>.glb / player.glb when
// loaded (lazy, applied on idle screens or while nothing is paying), else procedural placeholders.

import * as THREE from 'three';
import { SHADOW_LAYER } from './town/ShadowProxy';
import { BUSINESSES, type BusinessId } from '../config/economy';
import { PLAZA_LAYOUT, type Rect } from '../config/plazaLayout';
import { TOWN, ZONES, padFillTime, type ZoneId } from '../config/town';
import type { BusinessInfo } from '../meta/Empire';
import { loadFinishAssets, type GltfLite } from '../render/Assets';
import { warmGpu } from '../render/geo';
import { Particles } from '../render/Particles';
import { Businesses } from './town/Biz';
import { Controls } from './town/Controls';
import { Grid } from './town/Grid';
import { PadCoins, PadDecals } from './town/PadDecals';
import { PlazaMap } from './town/PlazaMap';
import { loadPlayerFile, loadPlazaFile, plazaFileOrder } from './town/PlazaLoad';
import { Player } from './town/Player';
import { fitShadow, fitShadowToView, viewRectRel } from './town/TownView';

const SUN_OFFSET = new THREE.Vector3(16, 34, 14);

/** Town sound events (new CC0 names; Game falls back to existing events when the manifest lacks them). */
export type TownSfx = 'pad_coin' | 'pad_done' | 'build' | 'zone_open' | 'money_tick' | 'click' | 'error';

export interface TownHost {
  renderer: THREE.WebGLRenderer;
  environment: THREE.Texture | null;
  info: (id: BusinessId) => BusinessInfo;
  money: () => number;
  /** 1-based highest level reached (zone gates). */
  maxLevel: () => number;
  /** Moves up to `amount` from money into the pad of `id`; returns what moved and the new stage (0 = none). */
  pay: (id: BusinessId, amount: number) => { paid: number; stage: number };
  /** Persists the save (drain writes are batched). */
  write: () => void;
  /** Only the tab that holds the passive-income lock may spend on pads. */
  canDrain: () => boolean;
  districtsSeen: () => number;
  markDistrictsSeen: (mask: number) => void;
  /** `step` = rising-pitch index (pad_coin). */
  sfx: (id: TownSfx, step?: number) => void;
  /** A stage was bought on the map (after the deposit completed). */
  onBuilt: (id: BusinessId, stage: number) => void;
  /** The money changed by a drain step (HUD count-down). */
  onDrain: (id: BusinessId, paid: number) => void;
  onPlayStop: () => void;
  /** A lazily loaded model arrived while the plaza is closed: prepare() it on the next idle screen. */
  modelsArrived?: () => void;
  /** UI icon registry: business icons are re-made from their GLB models once those apply. */
  icons?: { define(name: string, build: (g: THREE.Group) => void): void; warm(names: string[], size?: number): void };
}

export type PadState = 'locked' | 'max' | 'ready' | 'partial' | 'broke';

export interface PadView {
  id: BusinessId;
  /** Decal instance index. */
  i: number;
  zone: ZoneId;
  big: boolean;
  x: number;
  z: number;
  w: number;
  d: number;
  state: PadState;
  info: BusinessInfo;
  /** Player inside the trigger. */
  inside: boolean;
  /** 0..1 dwell before the drain starts. */
  dwell: number;
  draining: boolean;
  /** A drain step moved money in the last ~0.25 s. */
  flowing: boolean;
  /** Must step off before it drains again (after a purchase / spawn on it). */
  rearm: boolean;
  budget: number;
  flowT: number;
  coinT: number;
  /** Time the pad was last paid into (tag pulse). */
  payT: number;
}

const tmpV = new THREE.Vector3();
const tmpMove = { x: 0, z: 0 };

/** Plaza models that have arrived (module level: a prefetch before the scene exists is applied at its first open). */
const GOT = new Map<string, GltfLite>();
let gotPeople: GltfLite | null = null;
let prefetching = false;
/** Every plaza file of the prefetch has arrived or failed. */
let prefetchSettled = false;
/** Starts the lazy plaza model loads one after another (idempotent). `openZones` = zones open now (order). */
export function prefetchTownModels(done?: () => void, openZones = 1): void {
  void loadPlayerFile().then((g) => { if (g) { GOT.set('player.glb', g); done?.(); } });
  void loadFinishAssets().then(({ people }) => { if (people) { gotPeople = people; done?.(); } });
  if (prefetching) return;
  prefetching = true;
  const order = plazaFileOrder(openZones);
  const next = (i: number): void => {
    if (i >= order.length) { prefetchSettled = true; done?.(); return; }
    void loadPlazaFile(order[i]).then((g) => { if (g) { GOT.set(order[i], g); done?.(); } next(i + 1); });
  };
  next(0);
}

export class TownScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 320);
  readonly pads: PadView[] = [];
  readonly player = new Player();
  readonly controls: Controls;
  readonly pos = { x: PLAZA_LAYOUT.spawn.x, z: PLAZA_LAYOUT.spawn.z };
  /** Dev/test steering override (world direction, magnitude 0..1); null = real input. */
  moveOverride: { x: number; z: number } | null = null;
  /** Zone opening moment in progress (input frozen, skippable). */
  moment: { ids: ZoneId[]; t: number; started: boolean; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  /** Ground speed (m/s), for the HUD / tests. */
  speed = 0;
  private host: TownHost;
  readonly map: PlazaMap;
  private biz: Businesses;
  private decals: PadDecals;
  private coins: PadCoins;
  private particles: Particles;
  private grid: Grid;
  private sun: THREE.DirectionalLight;
  private playArmed = false;
  private vx = 0;
  private vz = 0;
  private yaw = 0;
  private focus = new THREE.Vector3();
  private focusV = new THREE.Vector3();
  private dist: number = 26;
  private portrait = false;
  private time = 0;
  private active = false;
  private warmed = false;
  private writeT = 0;
  private coinSfxT = 0;
  private applied = new Set<string>();
  private camBounds: Rect = [-20, -20, 20, 17];
  /** Ground rect the camera sees, relative to the focus (recomputed when the camera pose changes). */
  private viewRel = [-20, -30, 20, 12];
  private viewDirty = true;
  private rt: THREE.WebGLRenderTarget | null = null;
  private applyT = 0;

  constructor(host: TownHost) {
    this.host = host;
    const sky = new THREE.Color('#bfe6fb');
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 75, 190);
    this.scene.environment = host.environment;
    this.scene.environmentIntensity = 0.4;
    this.scene.add(new THREE.HemisphereLight('#fff3e0', '#8fb6dc', 1.05));
    this.sun = new THREE.DirectionalLight('#ffe6c4', 2.5);
    this.sun.castShadow = true;
    const mobile = matchMedia('(pointer: coarse)').matches;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.camera.layers.enable(SHADOW_LAYER); // shadow-only proxies (walls, stage blocks)
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.particles = new Particles(this.scene);

    this.map = new PlazaMap();
    this.map.fx = {
      dust: (x, z, c) => { this.particles.dust(x, 0.3, z, c, 5, 1.0, 0.16); this.particles.puff(x, 0.4, z, '#f4efe6', 1, 0.35); },
      confetti: (x, z) => this.particles.confettiBurst(x, 2, z, 70, 9),
    };
    this.scene.add(this.map.group);
    this.biz = new Businesses(this.map.lots);
    this.biz.onRise = (v) => this.riseFx(v.id);
    this.scene.add(this.biz.group);
    this.scene.add(this.player.root);
    BUSINESSES.forEach((b, i) => {
      const s = this.map.pads.get(b.id)!;
      this.pads.push({ id: b.id, i, zone: b.zone as ZoneId, big: b.kind === 'big', x: s.x, z: s.z, w: s.w, d: s.d, state: 'locked', info: host.info(b.id), inside: false, dwell: 0, draining: false, flowing: false, rearm: false, budget: 0, flowT: 0, coinT: 0, payT: -9 });
    });
    this.decals = new PadDecals(this.pads, 0.035);
    this.scene.add(this.decals.mesh);
    this.coins = new PadCoins();
    this.coins.onLand = (i, x, z) => {
      this.decals.kick(i, 0.55, 0.22);
      if (Math.random() < 0.5) this.particles.sparkle(x, 0.25, z, '#ffe066', 2, 1.6);
    };
    this.scene.add(this.coins.mesh);

    const W = PLAZA_LAYOUT.world;
    this.grid = new Grid(W);
    this.controls = new Controls(host.renderer.domElement);
    this.controls.onAnyInput = () => { if (this.moment && this.moment.t > 0.15) this.endMoment(); };
    this.applyPending(true);
    this.syncState();
  }

  // ------------------------------------------------------------ assets

  /** Starts the lazy plaza models (safe to call repeatedly). Arrivals are applied on idle screens only. */
  loadModels(): void {
    prefetchTownModels(() => { if (this.pendingModels() && !this.active) this.host.modelsArrived?.(); }, this.openZoneCount());
  }

  private openZoneCount(): number { let n = 0; for (const z of ZONES) if (this.zoneOpen(z.id)) n++; return Math.max(1, n); }

  private pendingModels(): boolean {
    for (const k of GOT.keys()) if (!this.applied.has(k)) return true;
    return !!gotPeople && !this.applied.has('people') && !this.applied.has('player.glb');
  }

  /** Applies arrived models. `force` = an idle screen; in the plaza only when nothing is paying / building. */
  private applyPending(force = false): void {
    if (!force && this.active && (this.moment || this.pads.some((p) => p.draining || p.dwell > 0) || this.biz.views.some((v) => v.buildT >= 0))) return;
    let changed = false;
    const plaza = GOT.get('plaza.glb');
    if (plaza && !this.applied.has('plaza.glb')) {
      this.applied.add('plaza.glb');
      if (this.map.applyGlb(plaza.scene)) {
        changed = true;
        // the GLB layout may move lots / pads
        for (const p of this.pads) { const s = this.map.pads.get(p.id)!; p.x = s.x; p.z = s.z; p.w = s.w; p.d = s.d; }
        for (const v of this.biz.views) { const l = this.map.lots.get(v.id)!; v.root.position.set(l.x, TOWN.lotY, l.z); }
        this.decals.relayout(this.pads);
        const T = this.map.templates;
        if (T.has('prop_pad_big') || T.has('prop_pad_mini')) this.decals.useFrames(T.get('prop_pad_big') ?? null, T.get('prop_pad_mini') ?? null, this.scene);
        const coin = T.get('prop_coin'); if (coin) this.coins.useTemplate(coin);
        const sc = T.get('prop_scaffold'); if (sc) this.biz.setScaffold(sc);
      }
    }
    for (const f of ['mini.glb', 'biz_1.glb', 'biz_2.glb', 'biz_3.glb', 'biz_4.glb', 'biz_5.glb', 'biz_6.glb']) {
      const g = GOT.get(f);
      if (!g || this.applied.has(f)) continue;
      this.applied.add(f);
      const ids = this.biz.applyGlb(g.scene);
      if (ids.length) {
        changed = true;
        const ic = this.host.icons;
        if (ic) {
          for (const id of ids) ic.define(`biz_${id}`, (grp) => { this.biz.iconInto(id, grp); });
          ic.warm(ids.map((id) => `biz_${id}`), 128);
        }
      }
      if (!force) break; // one file per call in the plaza (spread the merge cost)
    }
    const pl = GOT.get('player.glb');
    if (pl && !this.applied.has('player.glb') && this.player.applyGlb(pl, null)) { this.applied.add('player.glb'); changed = true; }
    if (gotPeople && !this.applied.has('player.glb') && !this.applied.has('people') && this.player.applyGlb(null, gotPeople)) { this.applied.add('people'); changed = true; }
    if (changed) { this.syncState(); this.warmed = false; this.compiled = false; }
  }

  // ------------------------------------------------------------ layout / state

  private zoneOpen(z: ZoneId): boolean { return this.host.maxLevel() >= ZONES[z - 1].openLevel; }

  private composeGrid(): void {
    const g = this.grid, W = PLAZA_LAYOUT.world;
    g.clear();
    g.block(W[0], W[1], W[2], W[3]);
    const cb: Rect = [Infinity, Infinity, -Infinity, -Infinity];
    for (const z of ZONES) {
      if (!this.zoneOpen(z.id)) continue;
      const b = this.map.zoneBounds.get(z.id)!;
      g.open(b[0], b[1], b[2], b[3]);
      const c = this.map.zoneCamera.get(z.id)!;
      cb[0] = Math.min(cb[0], c[0]); cb[1] = Math.min(cb[1], c[1]); cb[2] = Math.max(cb[2], c[2]); cb[3] = Math.max(cb[3], c[3]);
    }
    if (Number.isFinite(cb[0])) this.camBounds = cb;
    // bridges / pier (usable once the zone they lead from is open; their mouths through the walls too)
    const m = this.map;
    for (const e of m.extras) {
      const from = e.name === 'pier' ? 1 : (m.gateInfo.get(e.zone)?.from ?? e.zone);
      if (!this.zoneOpen(from)) continue;
      const r = e.rect, x = e.axis === 'x' ? 1.4 : 0, z = e.axis === 'z' ? 1.4 : 0;
      g.open(r[0] - x, r[1] - z, r[2] + x, r[3] + z);
    }
    // an open zone's gate: the opening through its wall
    for (const z of ZONES) {
      const gi = m.gateInfo.get(z.id);
      if (!gi || !this.zoneOpen(z.id)) continue;
      const t = TOWN.wall.t / 2 + 0.4;
      for (const c of m.gateColliders.get(z.id) ?? []) {
        if (gi.axis === 'x') g.open(c[0], gi.z - t, c[2], gi.z + t);
        else g.open(gi.x - t, c[1], gi.x + t, c[3]);
      }
    }
    for (const l of this.map.lots.values()) g.block(l.x - l.w / 2 + 0.35, l.z - l.d / 2 + 0.35, l.x + l.w / 2 - 0.35, l.z + l.d / 2 - 0.35);
    for (const c of this.map.colliders) g.block(c[0], c[1], c[2], c[3]);
    for (const z of ZONES) if (!this.zoneOpen(z.id)) for (const c of m.gateColliders.get(z.id) ?? []) g.block(c[0], c[1], c[2], c[3]);
    g.compose([]);
  }

  /** Re-reads stages, zone gates and pad states (after a purchase, an external reload, a level-up). */
  syncState(): void {
    this.biz.setStages((id) => this.host.info(id).stage);
    this.map.setZones((z) => this.zoneOpen(z) && !(this.moment && !this.moment.started && this.moment.ids.includes(z)));
    this.composeGrid();
    this.refreshPads();
  }

  private lastMoney = -1;
  /** Re-reads pad infos (all, or only `only`); cheap enough per money change, never per idle frame. */
  private refreshPads(only?: PadView): void {
    const money = this.host.money();
    this.lastMoney = money;
    for (const p of this.pads) {
      if (!only || p === only) p.info = this.host.info(p.id);
      const i = p.info;
      p.state = !i.unlocked ? 'locked' : i.remaining === null ? 'max' : money >= i.remaining ? 'ready' : money > 0 ? 'partial' : 'broke';
    }
  }

  // ------------------------------------------------------------ lifecycle

  /**
   * One slice of the background preparation (idle screens, before the first open): applies at most one arrived model
   * file, else starts the async program compile (KHR_parallel_shader_compile, no main-thread link stalls), else runs
   * the remaining warm-up (textures + shadow-depth render). Returns true while there is more to do. Never while open.
   */
  prepareStep(): boolean {
    if (this.active) return false;
    this.loadModels();
    if (this.pendingModels()) { this.applyPending(false); return true; }
    if (this.warmed || !prefetchSettled) return false; // compile once, after the last file (each arrival re-schedules)
    if (this.compiling) return true;
    if (!this.compiled) {
      this.compiling = true;
      this.syncState();
      this.placeCamera(true);
      this.scene.updateMatrixWorld();
      const r = this.host.renderer;
      r.compileAsync(this.scene, this.camera).catch(() => undefined).then(() => { this.compiling = false; this.compiled = true; });
      return true;
    }
    this.prepare();
    return false;
  }
  private compiling = false;
  private compiled = false;

  /** Builds GPU state ahead of the first open (results idle): programs incl. shadow depth + textures. */
  prepare(): void {
    this.loadModels();
    this.applyPending(true);
    if (this.warmed) return;
    this.syncState();
    this.placeCamera(true);
    this.scene.updateMatrixWorld();
    warmGpu(this.host.renderer, this.scene, this.camera);
    // renderer.compile() builds no shadow-depth programs: render the shadow pass once with everything visible into a
    // tiny target. The main pass draws nothing (camera on an unused layer): off-screen it would only link
    // NoToneMapping variants of every material that the on-screen frames never use.
    const r = this.host.renderer;
    this.rt ??= new THREE.WebGLRenderTarget(16, 16);
    // One caster per depth-program variant (material x skinned / instanced), unculled: the sun's shadow camera is
    // fitted to the spawn view, so culled far-zone casters used to link their depth programs at the first open.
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
    // lights are layer-tested too: every light stays visible (the light counts are part of every program key, depth
    // programs included, and the sun must be there to run the shadow pass)
    const lights: THREE.Light[] = [];
    this.scene.traverse((o) => { if ((o as THREE.Light).isLight) lights.push(o as THREE.Light); });
    for (const l of lights) l.layers.enable(31);
    r.render(this.scene, cam);
    for (const l of lights) l.layers.disable(31);
    r.setRenderTarget(prev);
    for (const [m, v, f] of meshes) { m.visible = v; m.frustumCulled = f; }
    for (const o of hidden) o.visible = false;
    this.syncState();
    this.warmed = true;
  }

  /**
   * Shows the plaza. `spawn`: a business id (spawn in front of its pad, facing it), 'saved' (last position) or 'home'
   * (beside the Play stop). Returns the zones whose opening moment starts now.
   */
  open(spawn: BusinessId | 'saved' | 'home', saved: [number, number] | null): ZoneId[] {
    this.applyPending(true);
    this.active = true;
    this.controls.active = true;
    this.controls.reset();
    this.moveOverride = null;
    this.particles.clear();
    this.coins.clear();
    if (!this.warmed) this.prepare();
    this.syncState();
    let sx = this.map.spawn.x, sz = this.map.spawn.z, face = Math.PI;
    const ps = this.map.playStop;
    if (spawn !== 'saved' && spawn !== 'home') {
      const p = this.pads.find((x) => x.id === spawn)!;
      sx = p.x; sz = p.z + p.d / 2 + 1.7;
    } else if (spawn === 'saved' && saved && Math.hypot(saved[0] - ps.x, saved[1] - ps.z) > TOWN.playStopRadius + 1.2 && !this.grid.blocked(saved[0], saved[1], TOWN.player.radius)) {
      sx = saved[0]; sz = saved[1];
    }
    this.grid.nearestFree(sx, sz, TOWN.player.radius, this.pos);
    this.vx = this.vz = 0;
    this.speed = 0;
    this.yaw = face;
    this.player.root.position.set(this.pos.x, 0, this.pos.z);
    this.player.root.rotation.y = this.yaw;
    for (const p of this.pads) { p.dwell = 0; p.draining = false; p.budget = 0; p.inside = this.insidePad(p); p.rearm = p.inside; }
    this.playArmed = !this.onStop();
    this.placeCamera(true);
    // zone opening moments: newly opened zones not yet seen (zone 1 opens the plaza without a moment)
    const seen = this.host.districtsSeen();
    const fresh: ZoneId[] = [];
    let mask = seen;
    for (const z of ZONES) {
      const bit = 1 << (z.id - 1);
      if (!this.zoneOpen(z.id) || seen & bit) continue;
      mask |= bit;
      if (z.id !== 1) fresh.push(z.id);
    }
    if (mask !== seen) this.host.markDistrictsSeen(mask);
    if (fresh.length) this.startMoment(fresh);
    return fresh;
  }

  /** Hides the plaza: stops any drain (writes the deposit), finishes build moments. Returns the player position. */
  close(): [number, number] {
    this.stopAllDrains();
    this.biz.finishAll();
    if (this.moment) this.endMoment();
    this.coins.clear();
    this.active = false;
    this.controls.active = false;
    this.controls.reset();
    return [Math.round(this.pos.x * 10) / 10, Math.round(this.pos.z * 10) / 10];
  }

  get isOpen(): boolean { return this.active; }

  /** Stops every drain at once and persists the deposits (Play mid-drain, tab hide, leaving). */
  stopAllDrains(): void {
    let any = false;
    for (const p of this.pads) { if (p.draining || p.budget > 0) any = true; if (p.draining || p.dwell > 0) p.rearm = true; p.draining = false; p.dwell = 0; p.budget = 0; p.flowing = false; }
    if (any) this.host.write();
  }

  /** Passive income tick: a coin sparkle over each owned business in view, `money_tick`. */
  coinTick(): void {
    const v = this.viewRel, fx = this.focus.x, fz = this.focus.z;
    for (const b of this.biz.views) {
      if (b.shownStage <= 0) continue;
      const x = b.root.position.x, z = b.root.position.z;
      if (x < fx + v[0] || x > fx + v[2] || z < fz + v[1] || z > fz + v[3] + 4) continue;
      this.particles.sparkle(x, b.height + 0.8, z, '#ffe066', 6, 2.2);
    }
    this.host.sfx('money_tick');
  }

  // ------------------------------------------------------------ moments & FX

  private startMoment(ids: ZoneId[]): void {
    const id = ids[ids.length - 1];
    const b = this.map.boards.get(id)!;
    const r = this.map.zoneBounds.get(id)!;
    // look a little into the new zone from its gate
    const cx = (r[0] + r[2]) / 2, cz = (r[1] + r[3]) / 2;
    const to = new THREE.Vector3(b.x + (cx - b.x) * 0.35, 0, b.z + (cz - b.z) * 0.35 + 3);
    this.moment = { ids, t: 0, started: false, from: this.focus.clone(), to };
    this.syncState();
  }

  /** Ends (or skips) the zone moment: walls down, colours in, camera back to the player. */
  endMoment(): void {
    if (!this.moment) return;
    if (!this.moment.started) for (const z of this.moment.ids) this.map.startOpening(z);
    this.moment = null;
    this.map.finishOpenings();
    this.syncState();
  }

  private riseFx(id: BusinessId): void {
    const v = this.biz.views.find((x) => x.id === id)!;
    const x = v.root.position.x, z = v.root.position.z;
    const s = v.spec.kind === 'big' ? 1.6 : 0.8;
    this.particles.dust(x, 0.4, z, '#efe3cf', 30, 3.2 * s, 0.5);
    this.particles.burst(x, 1.0, z, '#c8a27a', 22, 6, 0.18);
    this.particles.confettiBurst(x, v.height + 1.5, z + 1, 90, 9);
    this.particles.sparkle(x, v.height * 0.6 + 1, z + 2, '#ffe066', 50, 7);
    this.particles.ring(x, 0.5, z, '#ffffff', 30, 9, 0.12);
    this.host.sfx('build');
    this.player.cheer();
  }

  // ------------------------------------------------------------ frame

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    this.portrait = this.camera.aspect < 1;
    const C = TOWN.camera;
    this.camera.fov = this.portrait ? C.fovPortrait : C.fovDesktop;
    const halfW = (this.portrait ? C.viewWidthPortrait : C.viewWidthDesktop) / 2;
    const tanH = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
    this.dist = Math.max(C.distMin, Math.min(C.distMax, halfW / tanH));
    this.camera.updateProjectionMatrix();
    this.viewDirty = true;
  }

  update(dt: number): void {
    this.time += dt;
    const P = TOWN.player;
    // ---- input -> velocity (frozen during the zone moment)
    if (this.moment) { tmpMove.x = 0; tmpMove.z = 0; }
    else if (this.moveOverride) { tmpMove.x = this.moveOverride.x; tmpMove.z = this.moveOverride.z; }
    else this.controls.read(tmpMove);
    const tx = tmpMove.x * P.speed, tz = tmpMove.z * P.speed;
    const k = 1 - Math.exp(-dt / (P.accelTime / 3));
    this.vx += (tx - this.vx) * k;
    this.vz += (tz - this.vz) * k;
    if (Math.abs(this.vx) < 1e-3) this.vx = 0;
    if (Math.abs(this.vz) < 1e-3) this.vz = 0;
    const ox = this.pos.x, oz = this.pos.z;
    this.grid.move(this.pos, this.vx * dt, this.vz * dt, P.radius);
    this.speed = Math.hypot(this.pos.x - ox, this.pos.z - oz) / Math.max(dt, 1e-4);
    if (Math.hypot(tmpMove.x, tmpMove.z) > 0.05) {
      const want = Math.atan2(tmpMove.x, tmpMove.z);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-dt / 0.05));
    }
    this.player.root.position.set(this.pos.x, 0, this.pos.z);
    this.player.root.rotation.y = this.yaw;

    // ---- pads
    const anyDrain = this.updatePads(dt);
    // ---- Play stop: walking onto it (after having been off it) returns to the run
    const on = this.onStop();
    if (!on) this.playArmed = true;
    else if (this.playArmed && !this.moment) { this.playArmed = false; this.stopAllDrains(); this.host.onPlayStop(); }
    this.player.update(dt, this.speed, anyDrain, on);

    // ---- zone moment
    if (this.moment) {
      const m = this.moment, MO = TOWN.openMoment;
      m.t += dt;
      if (!m.started && m.t >= MO.camIn) {
        m.started = true;
        for (const z of m.ids) this.map.startOpening(z);
        this.host.sfx('zone_open');
      }
      if (m.t >= MO.hold + MO.camOut) this.endMoment();
    }
    this.map.update(dt, this.time);

    // ---- businesses, particles, camera
    this.biz.update(dt, this.time);
    this.coins.update(dt);
    this.decals.update(dt, this.time);
    this.particles.update(dt);
    this.placeCamera(false, dt);
    // lazily arrived models: at most one file per second, never mid-payment
    this.applyT -= dt;
    if (this.applyT <= 0) { this.applyT = 1; if (this.pendingModels()) this.applyPending(false); }
    this.scene.updateMatrixWorld();
    // controls: the player's screen position (mouse steering)
    tmpV.set(this.pos.x, 0.9, this.pos.z).project(this.camera);
    this.controls.playerX = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    this.controls.playerY = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
  }

  private insidePad(p: PadView): boolean {
    const m = TOWN.pad.margin;
    return Math.abs(this.pos.x - p.x) < p.w / 2 + m && Math.abs(this.pos.z - p.z) < p.d / 2 + m;
  }
  private onStop(): boolean { const s = this.map.playStop; return Math.hypot(this.pos.x - s.x, this.pos.z - s.z) < TOWN.playStopRadius; }

  /** Pad state machine: idle → dwell (0.4 s) → drain at cost / T(cost) $/s → bought. Returns true while draining. */
  private updatePads(dt: number): boolean {
    const D = TOWN.pad;
    let draining = false;
    let wrote = false;
    if (this.host.money() !== this.lastMoney) this.refreshPads(this.pads.find((p) => p.draining)); // passive ticks / drains
    this.coinSfxT = Math.max(0, this.coinSfxT - dt);
    for (const p of this.pads) {
      const was = p.inside;
      const inside = !this.moment && this.insidePad(p);
      p.inside = inside;
      if (inside && !was) this.decals.kick(p.i, 0.25, p.state === 'locked' ? 0.3 : 0.9);
      p.flowT = Math.max(0, p.flowT - dt);
      p.flowing = p.flowT > 0;
      if (!inside) {
        if (p.draining && !wrote) { this.host.write(); wrote = true; }
        p.dwell = 0; p.draining = false; p.budget = 0; p.rearm = false;
      } else if (!p.rearm && (p.state === 'ready' || p.state === 'partial') && this.host.canDrain()) {
        p.dwell = Math.min(D.dwell, p.dwell + dt);
        if (p.dwell >= D.dwell) {
          if (!p.draining) { p.draining = true; p.budget = 0; this.writeT = 0; p.coinT = 0; }
          const cost = p.info.nextCost!;
          p.budget += (cost / padFillTime(cost)) * dt;
          const whole = Math.floor(p.budget);
          if (whole > 0) {
            const r = this.host.pay(p.id, whole);
            p.budget -= whole;
            if (r.paid > 0) { p.flowT = 0.25; p.payT = this.time; this.refreshPads(p); this.host.onDrain(p.id, r.paid); }
            if (r.paid < whole) p.budget = 0; // out of money (or the stage completed)
            if (r.stage > 0) {
              p.draining = false; p.dwell = 0; p.rearm = true; p.budget = 0;
              this.host.sfx('pad_done');
              this.decals.kick(p.i, 1, 1.2);
              this.particles.ring(p.x, 0.2, p.z, '#ffe066', 24, 5, 0.1);
              this.biz.playBuild(p.id, r.stage);
              this.host.onBuilt(p.id, r.stage);
              this.syncState();
            }
          }
          // coins fly from the player into the pad (14/s), pitched coin sound throttled
          if (p.flowing) {
            p.coinT -= dt;
            while (p.coinT <= 0) {
              p.coinT += 1 / D.coinsPerSec;
              this.coins.launch(this.pos.x, 1.25, this.pos.z, p.x, p.z, p.i);
            }
            if (this.coinSfxT <= 0) {
              this.coinSfxT = 1 / TOWN.coinSfxPerSec;
              const prog = p.info.nextCost ? p.info.deposit / p.info.nextCost : 0;
              this.host.sfx('pad_coin', Math.round(prog * 28));
            }
          }
          this.writeT += dt;
          if (this.writeT >= 1) { this.writeT = 0; if (!wrote) { this.host.write(); wrote = true; } }
        }
      } else if (p.draining || p.dwell > 0) {
        // broke, lock lost to another tab, or rearm: stop at once (the deposit is already in the save)
        if (p.draining && !wrote) { this.host.write(); wrote = true; }
        p.draining = false; p.dwell = 0; p.budget = 0;
      }
      if (p.draining) draining = true;
      this.styleDecal(p);
    }
    return draining;
  }

  private styleDecal(p: PadView): void {
    const i = p.info;
    const cost = i.nextCost ?? 1;
    const mode = p.state === 'max' ? 4 : p.state === 'locked' ? 2 : p.state === 'ready' ? 0 : p.state === 'broke' ? 3 : 1;
    const dwell = p.inside && !p.draining && !p.rearm && mode < 2 ? p.dwell / TOWN.pad.dwell : p.draining ? 1 : 0;
    this.decals.set(p.i, cost > 0 ? i.deposit / cost : 0, dwell, mode);
  }

  private placeCamera(snap: boolean, dt = 0): void {
    const C = TOWN.camera;
    // follow target: the player plus a little look-ahead, clamped to the open zones
    let gx = this.pos.x + this.vx * C.lookAhead * 0.5, gz = this.pos.z - C.lead + this.vz * C.lookAhead * 0.5;
    const b = this.camBounds;
    gx = Math.max(b[0], Math.min(b[2], gx));
    gz = Math.max(b[1], Math.min(b[3], gz));
    if (this.moment) {
      const m = this.moment, MO = TOWN.openMoment;
      const k = m.t < MO.camIn ? m.t / MO.camIn : m.t > MO.hold ? Math.max(0, 1 - (m.t - MO.hold) / MO.camOut) : 1;
      const e = k * k * (3 - 2 * k);
      gx = gx + (m.to.x - gx) * e;
      gz = gz + (m.to.z - gz) * e;
    }
    if (snap) { this.focus.set(gx, 0, gz); this.focusV.set(0, 0, 0); }
    else {
      // critically damped spring, exact step (unconditionally stable, the same path at any frame rate or hitch)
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
    if (this.viewDirty) {
      this.viewDirty = false;
      viewRectRel(this.camera, this.focus, this.viewRel);
      // shadow frustum: exactly the visible volume (view frustum cut to y 0…12) + 2 m in light space
      fitShadowToView(this.sun, SUN_OFFSET, this.camera, this.focus, 12, 2);
    }
    this.sun.position.set(this.focus.x + SUN_OFFSET.x, SUN_OFFSET.y, this.focus.z + SUN_OFFSET.z);
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);
  }

  render(): void { this.host.renderer.render(this.scene, this.camera); }

  /** Screen position (CSS px) of a world point; `on` false when behind the camera. */
  project(x: number, y: number, z: number, out: { x: number; y: number; on: boolean }): void {
    tmpV.set(x, y, z).project(this.camera);
    out.on = tmpV.z < 1;
    out.x = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
  }

  /** Zone the player stands in. */
  currentZone(): ZoneId {
    let best: ZoneId = 1, bd = Infinity;
    for (const [id, r] of this.map.zoneBounds) {
      const dx = Math.max(r[0] - this.pos.x, 0, this.pos.x - r[2]), dz = Math.max(r[1] - this.pos.z, 0, this.pos.z - r[3]);
      const d = dx + dz;
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }

  playStopPos(out: THREE.Vector3): THREE.Vector3 { return out.set(this.map.playStop.x, 0, this.map.playStop.z); }

  /** Lock-board point of a zone (tag anchor). */
  zoneBoard(id: ZoneId, out: THREE.Vector3): boolean {
    const b = this.map.gateInfo.get(id);
    if (!b) return false;
    out.set(b.x, b.tagY, b.z);
    return true;
  }

  /** Height of a business's visible top (labels). */
  plotHeight(id: BusinessId): number { return this.biz.views.find((v) => v.id === id)!.height; }

  // ------------------------------------------------------------ dev
  /** Teleports the player (tests). */
  debugTeleport(x: number, z: number): void {
    this.grid.nearestFree(x, z, TOWN.player.radius, this.pos);
    this.vx = this.vz = 0;
    this.placeCamera(true);
  }
  /** Dev A/B: `legacy` = source meshes cast again (proxies hidden) and the old rect-based shadow fit. */
  debugShadowAB(legacy: boolean): void {
    this.scene.traverse((o) => {
      if (o.name !== '_shadow_proxy' || !o.userData.sources) return;
      o.visible = !legacy;
      for (const m of o.userData.sources as THREE.Mesh[]) m.castShadow = legacy;
    });
    if (legacy) { const v = this.viewRel; fitShadow(this.sun, SUN_OFFSET, [v[0] - 3, v[1] - 2, v[2] + 4, v[3] + 4], 0, 0, 12); }
    else this.viewDirty = true;
    this.placeCamera(true);
  }
  debugInfo(): Record<string, unknown> {
    return {
      pos: [+this.pos.x.toFixed(2), +this.pos.z.toFixed(2)], speed: +this.speed.toFixed(2), moment: this.moment ? this.moment.ids : null,
      models: [...this.applied], map: this.map.source, player: this.player.source, anim: this.player.animInfo(), zone: this.currentZone(),
      biz: this.biz.views.filter((v) => v.source === 'glb').length,
      pads: this.pads.map((p) => ({ id: p.id, state: p.state, inside: p.inside, draining: p.draining, dwell: +p.dwell.toFixed(2), deposit: p.info.deposit, remaining: p.info.remaining, stage: p.info.stage })),
    };
  }
}
