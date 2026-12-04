// Burger Town (replaces the Empire screen): a walkable town with one pad per business. Own THREE.Scene + camera on
// the shared renderer, light rig matching the run (hemisphere + one shadowed sun) so shared material kinds reuse
// their programs. The player walks (kinematic, grid collision), stands on a pad, and after a short dwell the
// balance drains into the business's next stage (partial pay is kept as a saved deposit). Districts open with
// their kitchen level and play a one-time barrier-fold moment on the first visit. Models: town.glb / player.glb
// when loaded (lazy), else empire.glb stages scaled up + people.glb stand-in, else procedural placeholders.

import * as THREE from 'three';
import { BUSINESSES, type BusinessId } from '../config/economy';
import { DISTRICTS, PLOTS, TOWN, padFillTime, type DistrictId } from '../config/town';
import type { BusinessInfo } from '../meta/Empire';
import { Assets, loadEmpireAssets, loadFinishAssets, loadTownAssets, type GltfLite } from '../render/Assets';
import { canvasTexture, warmGpu } from '../render/geo';
import { Particles } from '../render/Particles';
import { Batcher } from './town/Batcher';
import { Controls } from './town/Controls';
import { Grid } from './town/Grid';
import { buildGround, type GroundBuild, type Rect } from './town/Ground';
import { parseTownGlb, updateChunkLod, type FenceApi, type TownGlbData } from './town/TownGlb';
import { fitShadow, viewRectRel } from './town/TownView';

const SUN_OFFSET = new THREE.Vector3(16, 34, 14);
import { Life } from './town/Life';
import { Player } from './town/Player';
import { Plots } from './town/Plots';
import type { SfxId } from '../audio/Audio';

export interface TownHost {
  renderer: THREE.WebGLRenderer;
  environment: THREE.Texture | null;
  standModel: (tier: number) => THREE.Object3D;
  info: (id: BusinessId) => BusinessInfo;
  money: () => number;
  /** 1-based highest level reached (district gates). */
  maxLevel: () => number;
  /** Moves up to `amount` from money into the pad of `id`; returns what moved and the new stage (0 = none). */
  pay: (id: BusinessId, amount: number) => { paid: number; stage: number };
  /** Persists the save (drain writes are batched). */
  write: () => void;
  /** Only the tab that holds the passive-income lock may spend on pads. */
  canDrain: () => boolean;
  districtsSeen: () => number;
  markDistrictsSeen: (mask: number) => void;
  sfx: (id: SfxId) => void;
  /** A stage was bought on the map (after the deposit completed). */
  onBuilt: (id: BusinessId, stage: number) => void;
  /** The money changed by a drain step (HUD count-down). */
  onDrain: (id: BusinessId, paid: number) => void;
  onPlayStop: () => void;
  /** A lazily loaded model arrived while the town is closed: prepare() it on the next idle screen. */
  modelsArrived?: () => void;
}

export type PadState = 'locked' | 'max' | 'ready' | 'partial' | 'broke';

export interface PadView {
  id: BusinessId;
  x: number;
  z: number;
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
  mat: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
  flowT: number;
}

const tmpV = new THREE.Vector3();
const tmpMove = { x: 0, z: 0 };

// ---------------------------------------------------------------- pad decal shader (one program, a material per pad)

const PAD_VS = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PAD_FS = /* glsl */`
uniform vec3 uRing; uniform vec3 uArcCol; uniform float uArc; uniform float uDwell; uniform float uLocked; uniform float uTime; uniform float uPulse; uniform float uAlpha;
varying vec2 vUv;
const float PI = 3.14159265;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float a = atan(vUv.x, vUv.y); // 0 at the top (screen up = north), clockwise
  float u = fract(a / (2.0 * PI) + 1.0);
  float aa = fwidth(r) * 1.5;
  float ring = smoothstep(0.70 - aa, 0.70 + aa, r) * (1.0 - smoothstep(0.96 - aa, 0.96 + aa, r));
  float inner = 1.0 - smoothstep(0.62 - aa, 0.62 + aa, r);
  vec3 col = vec3(1.0);
  float alpha = 0.0;
  if (uLocked > 0.5) {
    float dash = step(0.5, fract(u * 18.0));
    col = vec3(0.16, 0.18, 0.22);
    alpha = ring * dash * 0.85 + inner * 0.35;
  } else {
    float pulse = 1.0 + uPulse * 0.08 * sin(uTime * 4.0);
    float arc = step(u, uArc) * ring;
    col = mix(uRing, uArcCol, arc);
    alpha = ring * 0.92 * pulse;
    // dwell: a white band closing just inside the ring
    float band = smoothstep(0.62 - aa, 0.62 + aa, r) * (1.0 - smoothstep(0.69 - aa, 0.69 + aa, r)) * step(u, uDwell);
    col = mix(col, vec3(1.0), band);
    alpha = max(alpha, band);
    // inner disc: soft white with a coin dot
    float dot = 1.0 - smoothstep(0.24 - aa, 0.24 + aa, r);
    col = mix(col, mix(vec3(1.0), vec3(1.0, 0.82, 0.25), dot), inner * (1.0 - ring));
    alpha = max(alpha, inner * (0.42 + dot * 0.5));
  }
  gl_FragColor = vec4(col, alpha * uAlpha);
}`;

function padMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: PAD_VS, fragmentShader: PAD_FS, transparent: true, depthWrite: false,
    uniforms: {
      uRing: { value: new THREE.Color('#43c35a') }, uArcCol: { value: new THREE.Color('#ffc21f') }, uArc: { value: 0 }, uDwell: { value: 0 },
      uLocked: { value: 0 }, uTime: { value: 0 }, uPulse: { value: 0 }, uAlpha: { value: 1 },
    },
  });
}

const COL_READY = new THREE.Color('#43c35a');
const COL_PARTIAL = new THREE.Color('#ffffff');
const COL_GOLD = new THREE.Color('#ffc21f');
const COL_DRAIN = new THREE.Color('#2fd65a');

/** Town models that have arrived (module-level so a prefetch before the scene exists is applied at its first open). */
const GOT: { empire: THREE.Object3D | null; people: GltfLite | null; town: GltfLite | null; player: GltfLite | null } = { empire: null, people: null, town: null, player: null };
/** Starts the lazy town model loads (idempotent: the loaders cache their promises). */
export function prefetchTownModels(done?: () => void): void {
  void loadEmpireAssets().then((root) => { GOT.empire = root; done?.(); });
  void loadFinishAssets().then(({ people }) => { GOT.people = people; done?.(); });
  void loadTownAssets().then(({ town, player }) => { GOT.town = town; GOT.player = player; done?.(); });
}

export class TownScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 320);
  readonly pads: PadView[] = [];
  readonly player = new Player();
  readonly controls: Controls;
  readonly pos = { x: TOWN.spawn.x, z: TOWN.spawn.z };
  /** Dev/test steering override (world direction, magnitude 0..1); null = real input. */
  moveOverride: { x: number; z: number } | null = null;
  /** District opening moment in progress (input frozen, skippable). */
  moment: { ids: DistrictId[]; t: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  /** Ground speed (m/s), for the HUD / tests. */
  speed = 0;
  private host: TownHost;
  private ground: GroundBuild;
  private plots: Plots;
  private life: Life;
  private batcher: Batcher;
  private particles: Particles;
  private grid: Grid;
  private sun: THREE.DirectionalLight;
  private playStop: THREE.Mesh;
  private playArmed = false;
  private vx = 0;
  private vz = 0;
  private yaw = 0;
  private focus = new THREE.Vector3();
  private focusV = new THREE.Vector3();
  private dist: number = TOWN.camera.distDesktop;
  private portrait = false;
  private time = 0;
  private active = false;
  private warmed = false;
  private writeT = 0;
  private glb = { empire: false, town: false, player: false, people: false };
  private colliders: Rect[] = [];
  /** Fences in use (procedural until town.glb replaces them). */
  private fences: FenceApi;
  private glbData: TownGlbData | null = null;
  /** Ground rect the camera sees, relative to the focus (recomputed when the camera pose changes). */
  private viewRel = [-20, -30, 20, 12];
  private viewDirty = true;
  /** Raised block rects (town.glb): the player stands on blockTop there. */
  private blocks: Rect[] = [];
  private blockTop = 0;
  private py = 0;
  private spawnAt = { x: TOWN.spawn.x as number, z: TOWN.spawn.z as number };
  private bounds = { x0: -20, z0: -20, x1: 20, z1: 25 };
  private rt: THREE.WebGLRenderTarget | null = null;

  constructor(host: TownHost) {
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
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 140;
    this.scene.add(this.sun, this.sun.target);
    this.particles = new Particles(this.scene);

    this.ground = buildGround();
    this.scene.add(this.ground.group);
    this.fences = this.ground.fences;
    this.plots = new Plots({ standModel: host.standModel });
    this.plots.onRise = (v) => this.riseFx(v.id);
    this.scene.add(this.plots.group);
    this.life = new Life();
    this.scene.add(this.life.group);
    this.scene.add(this.player.root);
    this.batcher = new Batcher(this.scene);

    // pads + Play stop
    for (const b of BUSINESSES) {
      const P = PLOTS[b.id];
      const mat = padMaterial();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(TOWN.pad.radius * 2.2, TOWN.pad.radius * 2.2), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(P.padX, 0.13, P.padZ);
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.pads.push({ id: b.id, x: P.padX, z: P.padZ, state: 'locked', info: host.info(b.id), inside: false, dwell: 0, draining: false, flowing: false, rearm: false, budget: 0, mat, mesh, flowT: 0 });
    }
    const stopTex = canvasTexture(256, 256, (c) => {
      c.beginPath(); c.arc(128, 128, 124, 0, Math.PI * 2); c.fillStyle = '#ffffff'; c.fill();
      c.beginPath(); c.arc(128, 128, 104, 0, Math.PI * 2); c.fillStyle = '#2fbf4f'; c.fill();
      c.beginPath(); c.arc(128, 128, 92, 0, Math.PI * 2); c.fillStyle = '#43c35a'; c.fill();
      c.beginPath(); c.moveTo(102, 78); c.lineTo(102, 178); c.lineTo(184, 128); c.closePath(); c.fillStyle = '#ffffff'; c.fill();
    });
    this.playStop = new THREE.Mesh(new THREE.CircleGeometry(TOWN.playStop.radius, 40), new THREE.MeshBasicMaterial({ map: stopTex, transparent: true, depthWrite: false }));
    this.playStop.rotation.x = -Math.PI / 2;
    this.playStop.position.set(TOWN.playStop.x, 0.14, TOWN.playStop.z);
    this.playStop.renderOrder = 2;
    this.scene.add(this.playStop);

    this.grid = new Grid(TOWN.bounds);
    this.controls = new Controls(host.renderer.domElement);
    this.controls.onAnyInput = () => { if (this.moment && this.moment.t > 0.15) this.endMoment(); };
    this.rebuildColliders();
    if (Assets.empire) GOT.empire = Assets.empire;
    this.applyPending();
    this.registerCrowd();
  }

  // ------------------------------------------------------------ assets

  /** Starts / applies the lazy town models (safe to call repeatedly; applies whatever has arrived). */
  loadModels(): void {
    // arrivals are only applied in prepare() / open() (idle screens), never from the promise (it may land mid-run)
    prefetchTownModels(() => { if (this.pendingModels()) this.host.modelsArrived?.(); });
  }

  /** True if a loaded model has not been applied yet. */
  private pendingModels(): boolean {
    const g = GOT;
    return (!!g.town && !this.glb.town) || (!!g.player && !this.glb.player) || (!!g.empire && !this.glb.empire && !this.glb.town) || (!!g.people && !this.glb.people && !this.glb.player);
  }

  private applyPending(): void {
    if (this.active) return;
    const g = GOT;
    let changed = false;
    if (g.town && !this.glb.town) { this.applyTown(g.town); changed = true; }
    if (g.empire && !this.glb.empire && !this.glb.town) { this.applyEmpire(g.empire); changed = true; }
    if (g.player && !this.glb.player && this.player.applyGlb(g.player, null)) { this.glb.player = true; changed = true; }
    if (g.people && !this.glb.people && !this.glb.player && this.player.applyGlb(null, g.people)) { this.glb.people = true; changed = true; }
    if (changed) this.afterGlb();
  }

  private afterGlb(): void {
    this.registerCrowd();
    this.syncState();
    this.warmed = false;
  }

  private applyEmpire(root: THREE.Object3D): void {
    this.glb.empire = true;
    this.plots.applyGlb(root, 'empire');
    const figs: THREE.Object3D[] = [], cars: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (/^prop_customer_[a-z]$/.test(o.name)) figs.push(o);
      else if (/^prop_car_/.test(o.name) && o.name !== 'prop_car_delivery') cars.push(o);
    });
    if (!this.glb.town) this.life.setTemplates(figs, cars, 2, 3.4);
  }

  private applyTown(g: GltfLite): void {
    const d = parseTownGlb(g.scene);
    if (!d) { console.info('town.glb: not in the expected format, keeping the procedural town'); this.glb.town = true; return; }
    this.glb.town = true;
    this.glbData = d;
    const root = g.scene;
    this.plots.applyGlb(root, 'town');
    const scaffold = d.templates.get('prop_scaffold');
    if (scaffold) this.plots.setScaffold(scaffold);
    const figs: THREE.Object3D[] = [], cars: THREE.Object3D[] = [];
    for (const [k, o] of d.templates) {
      if (/^prop_ped_[a-z]$/.test(k)) figs.push(o);
      else if (/^prop_car_[a-z]+$/.test(k)) cars.push(o);
    }
    this.life.setTemplates(figs, cars, 1, 1);
    this.life.applyGlb(d.walks, d.queues, d.crossX);
    // the GLB map replaces the whole procedural ground (lawn, paving, decor, fences, water)
    this.ground.group.visible = false;
    this.ground.fences.setLocked(() => false);
    this.scene.add(d.group);
    this.fences = d.fences;
    this.blocks = d.blocks;
    this.blockTop = d.blockTop;
    if (d.playStop) { this.playStop.position.set(d.playStop.x, d.blockTop + 0.02, d.playStop.z); this.playStop.visible = !d.templates.has('prop_playstop'); }
    if (d.spawn) { this.spawnAt.x = d.spawn.x; this.spawnAt.z = d.spawn.z; }
    for (const p of this.pads) {
      const e = d.pads.get(p.id);
      if (e) { p.x = e.x; p.z = e.z; p.mesh.position.set(e.x, d.blockTop + 0.155, e.z); p.mesh.scale.setScalar(0.93); } // ring on prop_pad's track (r 1.0-1.35)
    }
    // collision: the chunks' colliders, water outside the bridges (plots are added in rebuildColliders)
    const extra: Rect[] = [...d.colliders];
    for (const w of d.water) {
      // split each water rect along x around the bridges that cross it
      let x = w[0];
      const cuts = d.bridges.filter((b) => b[0] < w[2] && b[2] > w[0] && b[1] < w[3] && b[3] > w[1]).sort((a, b) => a[0] - b[0]);
      for (const b of cuts) { if (b[0] > x) extra.push([x, w[1], b[0], w[3]]); x = Math.max(x, b[2]); }
      if (x < w[2]) extra.push([x, w[1], w[2], w[3]]);
    }
    this.rebuildColliders(extra, false);
  }

  private registerCrowd(): void {
    this.batcher.dispose();
    for (const v of this.plots.views) for (const c of v.crowd) this.batcher.add(c.node, c.node, c.idle);
    this.life.register(this.batcher);
    this.batcher.build();
  }

  // ------------------------------------------------------------ layout

  private rebuildColliders(extra: Rect[] = [], procedural = true): void {
    this.colliders = procedural ? [...this.ground.colliders, ...extra] : extra;
    for (const v of this.plots.views) {
      const x = v.root.position.x, z = v.root.position.z;
      this.colliders.push([x - v.hw + 0.3, z - v.hd + 0.3, x + v.hw - 0.3, z + v.hd - 0.3]);
    }
    this.grid.clear();
    for (const r of this.colliders) this.grid.block(r[0], r[1], r[2], r[3]);
    // pads and the Play stop always stay reachable
    for (const p of this.pads) this.grid.open(p.x - 1.6, p.z - 1.6, p.x + 1.6, p.z + 1.6);
    const ps = this.playStop.position;
    this.grid.open(ps.x - 2, ps.z - 2, ps.x + 2, ps.z + 2);
    this.composeGrid();
  }

  private districtOpen(d: (typeof DISTRICTS)[number]): boolean { return this.host.maxLevel() >= d.openLevel; }

  private composeGrid(): void {
    const locked: Rect[] = [];
    const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: TOWN.bounds[3] };
    for (const d of DISTRICTS) {
      if (!this.districtOpen(d)) { locked.push([d.lock[0] - 0.6, d.lock[1] - 0.6, d.lock[2] + 0.6, d.lock[3] + 0.6]); continue; }
      b.x0 = Math.min(b.x0, d.rect[0]); b.z0 = Math.min(b.z0, d.rect[1]); b.x1 = Math.max(b.x1, d.rect[2]);
    }
    if (!Number.isFinite(b.x0)) { b.x0 = -16; b.z0 = -20; b.x1 = 16; }
    this.bounds = b;
    this.grid.compose(locked);
  }

  /** Re-reads stages, district gates and pad states (after a purchase, an external reload, a level-up). */
  syncState(): void {
    this.plots.setStages((id) => this.host.info(id).stage);
    this.fences.setLocked((id) => {
      const d = DISTRICTS.find((x) => x.id === id)!;
      return !this.districtOpen(d) || (this.moment?.ids.includes(id) ?? false);
    });
    if (this.moment) for (const id of this.moment.ids) this.fences.fold(id);
    this.life.setState((id) => this.districtOpen(DISTRICTS.find((x) => x.id === id)!), (id) => this.host.info(id).stage);
    this.composeGrid();
    this.refreshPads();
  }

  private lastMoney = -1;
  /** Re-reads pad infos (all, or only `only`); cheap enough per money change, never per idle frame. */
  private refreshPads(only?: PadView): void {
    const money = this.host.money();
    this.lastMoney = money;
    for (const p of this.pads) {
      if (only && p !== only) { this.padState(p, money); continue; }
      p.info = this.host.info(p.id);
      this.padState(p, money);
    }
  }
  private padState(p: PadView, money: number): void {
    const info = p.info;
    p.state = !info.unlocked ? 'locked' : info.remaining === null ? 'max' : money >= info.remaining ? 'ready' : money > 0 ? 'partial' : 'broke';
  }

  // ------------------------------------------------------------ lifecycle

  /** Builds GPU state ahead of the first open (results idle): programs incl. shadow depth + textures. */
  prepare(): void {
    this.loadModels();
    this.applyPending();
    if (this.warmed) return;
    this.syncState();
    this.placeCamera(true);
    this.glbData?.culler.showAll();
    this.batcher.setWindow(-Infinity, -Infinity, Infinity, Infinity);
    this.scene.updateMatrixWorld();
    this.batcher.update(this.time);
    warmGpu(this.host.renderer, this.scene, this.camera);
    // renderer.compile() builds no shadow-depth programs: render once into a tiny target with everything visible
    const r = this.host.renderer;
    this.rt ??= new THREE.WebGLRenderTarget(16, 16);
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    const prev = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.camera);
    r.setRenderTarget(prev);
    for (const o of hidden) o.visible = false;
    this.syncState();
    this.cullView(true);
    this.warmed = true;
  }

  /**
   * Shows the town. `spawn`: a business id (spawn beside its pad, facing it), 'saved' (last position) or 'home'
   * (beside the Play stop). Returns the districts whose opening moment starts now.
   */
  open(spawn: BusinessId | 'saved' | 'home', saved: [number, number] | null): DistrictId[] {
    this.applyPending();
    this.active = true;
    this.controls.active = true;
    this.controls.reset();
    this.moveOverride = null;
    this.particles.clear();
    if (!this.warmed) this.prepare();
    this.syncState();
    // spawn
    let sx = this.spawnAt.x, sz = this.spawnAt.z, face = Math.PI;
    if (spawn !== 'saved' && spawn !== 'home') {
      const p = this.pads.find((x) => x.id === spawn)!;
      sx = p.x; sz = p.z + TOWN.pad.radius + 1.9; face = Math.PI;
    } else if (spawn === 'saved' && saved && Math.hypot(saved[0] - this.playStop.position.x, saved[1] - this.playStop.position.z) > TOWN.playStop.radius + 1.2) { sx = saved[0]; sz = saved[1]; face = Math.PI; }
    this.grid.nearestFree(sx, sz, TOWN.player.radius, this.pos);
    this.vx = this.vz = 0;
    this.speed = 0;
    this.yaw = face;
    this.py = this.groundY(this.pos.x, this.pos.z);
    this.player.root.position.set(this.pos.x, this.py, this.pos.z);
    this.player.root.rotation.y = this.yaw;
    for (const p of this.pads) { p.dwell = 0; p.draining = false; p.budget = 0; p.inside = this.insidePad(p); p.rearm = p.inside; }
    this.playArmed = !this.onStop();
    this.placeCamera(true);
    this.cullView(true);
    // district opening moments: newly opened districts not yet seen
    const seen = this.host.districtsSeen();
    const fresh: DistrictId[] = [];
    let mask = seen;
    DISTRICTS.forEach((d, i) => {
      if (!this.districtOpen(d) || seen & (1 << i)) return;
      mask |= 1 << i;
      if (d.id !== 'oldtown') fresh.push(d.id);
    });
    if (mask !== seen) this.host.markDistrictsSeen(mask);
    if (fresh.length) this.startMoment(fresh);
    return fresh;
  }

  /** Hides the town: stops any drain (writes the deposit), finishes build moments. Returns the player position. */
  close(): [number, number] {
    this.stopAllDrains();
    this.plots.finishAll();
    if (this.moment) this.endMoment();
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

  /** Coin pop over every owned business (one per passive credit tick). */
  coinTick(): void {
    for (const v of this.plots.views) {
      if (v.shownStage <= 0) continue;
      this.life.coinPop(v.root.position.x, v.height + 0.6, v.root.position.z + 1);
    }
  }

  // ------------------------------------------------------------ moments & FX

  private startMoment(ids: DistrictId[]): void {
    const id = ids[ids.length - 1];
    const to = new THREE.Vector3();
    this.fences.signPos(id, to);
    this.moment = { ids, t: 0, from: this.focus.clone(), to };
    this.syncState();
    this.host.sfx('unlock');
  }

  /** Ends (or skips) the district moment: fences down, camera back to the player. */
  endMoment(): void {
    if (!this.moment) return;
    this.moment = null;
    this.fences.finish();
    this.syncState();
  }

  private riseFx(id: BusinessId): void {
    const v = this.plots.views.find((x) => x.id === id)!;
    const x = v.root.position.x, z = v.root.position.z;
    const s = PLOTS[id].scale;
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
    this.dist = this.portrait ? C.distPortrait : C.distDesktop;
    this.camera.updateProjectionMatrix();
    this.viewDirty = true;
  }

  update(dt: number): void {
    this.time += dt;
    const P = TOWN.player;
    // ---- input -> velocity (frozen during the district moment)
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
    // curb steps: ease the feet onto the block top (dt-based)
    this.py += (this.groundY(this.pos.x, this.pos.z) - this.py) * (1 - Math.exp(-dt / 0.04));
    this.player.root.position.set(this.pos.x, this.py, this.pos.z);
    this.player.root.rotation.y = this.yaw;

    // ---- pads
    const anyDrain = this.updatePads(dt);
    // ---- Play stop: walking onto it (after having been off it) returns to the run
    const on = this.onStop();
    if (!on) this.playArmed = true;
    else if (this.playArmed && !this.moment) { this.playArmed = false; this.stopAllDrains(); this.host.onPlayStop(); }
    this.player.update(dt, this.speed, anyDrain, on);

    // ---- district moment
    if (this.moment) {
      this.moment.t += dt;
      if (this.moment.t >= TOWN.openMoment + 0.5) this.endMoment();
    }
    this.fences.update(dt, TOWN.openMoment);
    if (!this.glbData) this.ground.water.offset.x = (this.time * 0.02) % 1;

    // ---- life, plots, particles, camera
    this.life.update(dt, this.pos);
    this.plots.update(dt, this.time);
    this.particles.update(dt);
    this.placeCamera(false, dt);
    this.cullView(false);
    if (this.glbData) for (const o of this.glbData.occluders) o.update(dt, this.camera.position, this.pos.x, this.pos.z);
    for (const p of this.pads) p.mat.uniforms.uTime.value = this.time;
    this.scene.updateMatrixWorld();
    this.batcher.update(this.time);
    // controls: the player's screen position (mouse steering)
    tmpV.set(this.pos.x, 0.9, this.pos.z).project(this.camera);
    this.controls.playerX = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    this.controls.playerY = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
  }

  private insidePad(p: PadView): boolean { return Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < TOWN.pad.radius; }
  private onStop(): boolean { return Math.hypot(this.pos.x - this.playStop.position.x, this.pos.z - this.playStop.position.z) < TOWN.playStop.radius; }

  /** Pad state machine: idle → dwell (0.4 s) → drain at cost / T(cost) $/s → bought. Returns true while draining. */
  private updatePads(dt: number): boolean {
    const D = TOWN.pad;
    let draining = false;
    let wrote = false;
    if (this.host.money() !== this.lastMoney) this.refreshPads(this.pads.find((p) => p.draining)); // passive ticks / drains
    for (const p of this.pads) {
      const inside = !this.moment && this.insidePad(p);
      p.inside = inside;
      p.flowT = Math.max(0, p.flowT - dt);
      p.flowing = p.flowT > 0;
      if (!inside) {
        if (p.draining && !wrote) { this.host.write(); wrote = true; }
        p.dwell = 0; p.draining = false; p.budget = 0; p.rearm = false;
      } else if (!p.rearm && (p.state === 'ready' || p.state === 'partial') && this.host.canDrain()) {
        p.dwell = Math.min(D.dwell, p.dwell + dt);
        if (p.dwell >= D.dwell) {
          if (!p.draining) { p.draining = true; p.budget = 0; this.writeT = 0; }
          const cost = p.info.nextCost!;
          p.budget += (cost / padFillTime(cost)) * dt;
          const whole = Math.floor(p.budget);
          if (whole > 0) {
            const r = this.host.pay(p.id, whole);
            p.budget -= whole;
            if (r.paid > 0) { p.flowT = 0.25; this.refreshPads(p); this.host.onDrain(p.id, r.paid); }
            if (r.paid < whole) p.budget = 0; // out of money (or the stage completed)
            if (r.stage > 0) {
              p.draining = false; p.dwell = 0; p.rearm = true; p.budget = 0;
              this.plots.playBuild(p.id, r.stage);
              this.host.onBuilt(p.id, r.stage);
              this.syncState();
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
      this.styleRing(p);
    }
    return draining;
  }

  private styleRing(p: PadView): void {
    const u = p.mat.uniforms;
    const i = p.info;
    p.mesh.visible = p.state !== 'max';
    u.uLocked.value = p.state === 'locked' ? 1 : 0;
    const cost = i.nextCost ?? 1;
    u.uArc.value = cost > 0 ? i.deposit / cost : 0;
    (u.uRing.value as THREE.Color).copy(p.state === 'ready' ? COL_READY : COL_PARTIAL);
    (u.uArcCol.value as THREE.Color).copy(p.draining ? COL_DRAIN : COL_GOLD);
    u.uDwell.value = p.inside && !p.draining && !p.rearm && p.state !== 'locked' && p.state !== 'broke' ? p.dwell / TOWN.pad.dwell : 0;
    u.uPulse.value = p.state === 'ready' && !p.inside ? 1 : 0;
  }

  private placeCamera(snap: boolean, dt = 0): void {
    const C = TOWN.camera;
    // follow target: the player plus a little look-ahead, clamped to the open districts
    let gx = this.pos.x + this.vx * C.lookAhead * 0.5, gz = this.pos.z - C.lead + this.vz * C.lookAhead * 0.5;
    const b = this.bounds;
    gx = Math.max(b.x0 + 4, Math.min(b.x1 - 4, gx));
    gz = Math.max(b.z0 + 4, Math.min(b.z1 - 3, gz));
    if (this.moment) {
      const m = this.moment;
      const T = TOWN.openMoment;
      const k = m.t < 0.45 ? m.t / 0.45 : m.t > T ? Math.max(0, 1 - (m.t - T) / 0.5) : 1;
      const e = k * k * (3 - 2 * k);
      gx = gx + (m.to.x - gx) * e;
      gz = gz + (m.to.z - 4 - gz) * e;
    }
    if (snap) { this.focus.set(gx, 0, gz); this.focusV.set(0, 0, 0); }
    else {
      // critically damped spring (smooth, frame-rate independent)
      const w = 2 / C.follow;
      const ex = this.focus.x - gx, ez = this.focus.z - gz;
      const ax = -w * w * ex - 2 * w * this.focusV.x, az = -w * w * ez - 2 * w * this.focusV.z;
      const h = Math.min(dt, 1 / 30);
      this.focusV.x += ax * h; this.focusV.z += az * h;
      this.focus.x += this.focusV.x * h; this.focus.z += this.focusV.z * h;
    }
    const pitch = (C.pitch * Math.PI) / 180;
    this.camera.position.set(this.focus.x, Math.sin(pitch) * this.dist + 0.8, this.focus.z + Math.cos(pitch) * this.dist);
    this.camera.lookAt(this.focus.x, 0.8, this.focus.z);
    this.camera.updateMatrixWorld();
    if (this.viewDirty) {
      this.viewDirty = false;
      viewRectRel(this.camera, this.focus, this.viewRel);
      // shadow frustum: the view rect plus a margin for casters just outside it (south-east of the view)
      const v = this.viewRel;
      fitShadow(this.sun, SUN_OFFSET, [v[0] - 3, v[1] - 2, v[2] + 4, v[3] + 4], 0, 0, 9);
    }
    this.sun.position.set(this.focus.x + SUN_OFFSET.x, SUN_OFFSET.y, this.focus.z + SUN_OFFSET.z);
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);
  }

  /** Prop instances and static chunk LOD follow the view window (GLB town only). */
  private cullView(force: boolean): void {
    const v = this.viewRel, fx = this.focus.x, fz = this.focus.z;
    const d = this.glbData;
    if (!d) { this.batcher.setWindow(fx + v[0] - 3, fz + v[1] - 3, fx + v[2] + 5, fz + v[3] + 5); return; }
    // shadow casters south-east of the view still throw shadows into it: widen that side a little
    d.culler.cull(fx + v[0] - 1, fz + v[1] - 1, fx + v[2] + 4, fz + v[3] + 4, force);
    this.batcher.setWindow(fx + v[0] - 3, fz + v[1] - 3, fx + v[2] + 5, fz + v[3] + 5);
    updateChunkLod(d.chunks, fx + v[0] - 4, fz - 24, fx + v[2] + 4, fz + v[3] + 6);
  }

  render(): void { this.host.renderer.render(this.scene, this.camera); }

  /** Screen position (CSS px) of a world point; `on` false when behind the camera. */
  project(x: number, y: number, z: number, out: { x: number; y: number; on: boolean }): void {
    tmpV.set(x, y, z).project(this.camera);
    out.on = tmpV.z < 1;
    out.x = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
  }

  /** District the player stands in (or the nearest open one). */
  currentDistrict(): DistrictId {
    for (const d of DISTRICTS) { const r = d.rect; if (this.pos.x >= r[0] - 3.5 && this.pos.x <= r[2] + 3.5 && this.pos.z >= r[1] - 3 && this.pos.z <= r[3] + 12) return d.id; }
    return 'oldtown';
  }

  playStopPos(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.playStop.position); }

  fenceSign(id: DistrictId, out: THREE.Vector3): boolean { return this.fences.signPos(id, out); }

  /** Ground height under (x, z): the block top on raised blocks (town.glb), else 0. */
  private groundY(x: number, z: number): number {
    for (const b of this.blocks) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) return this.blockTop;
    return 0;
  }

  /** Height of a business's visible building top (labels). */
  plotHeight(id: BusinessId): number { return this.plots.views.find((v) => v.id === id)!.height; }

  // ------------------------------------------------------------ dev
  /** Teleports the player (tests). */
  debugTeleport(x: number, z: number): void {
    this.grid.nearestFree(x, z, TOWN.player.radius, this.pos);
    this.vx = this.vz = 0;
    this.placeCamera(true);
    this.cullView(true);
  }
  debugInfo(): Record<string, unknown> {
    return {
      pos: [+this.pos.x.toFixed(2), +this.pos.z.toFixed(2)], speed: +this.speed.toFixed(2), moment: this.moment ? this.moment.ids : null,
      glb: { ...this.glb }, player: this.player.source,
      pads: this.pads.map((p) => ({ id: p.id, state: p.state, inside: p.inside, draining: p.draining, dwell: +p.dwell.toFixed(2), deposit: p.info.deposit, remaining: p.info.remaining, stage: p.info.stage })),
    };
  }
}
