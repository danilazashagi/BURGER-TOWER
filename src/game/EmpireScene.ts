// Restaurant Empire: a small town street with one plot per business (own THREE.Scene + camera,
// rendered by the game's renderer while Game.state === 'empire').
// Models come from public/models/empire.glb when available (node contract in docs/ART_DIRECTION.md),
// otherwise from placeholders (Burger Stand = the run's kiosk tiers, others = simple colored blocks).
// Stage nodes `<id>_s1..sN` are toggled per owned stage: additive (s1..sK visible) by default,
// replacement (only sK) when the business root has userData.stageMode === 'replace'.

import * as THREE from 'three';
import { BUSINESSES, type BusinessId } from '../config/economy';
import type { BusinessInfo } from '../meta/Empire';
import { Assets, loadEmpireAssets } from '../render/Assets';
import { signTexture } from '../render/Materials';
import { canvasTexture } from '../render/geo';
import { Particles } from '../render/Particles';

export interface EmpireSceneDeps {
  renderer: THREE.WebGLRenderer;
  /** The run scene's environment map (same light setup => shared materials keep one shader program). */
  environment: THREE.Texture | null;
  /** Burger Stand placeholder for a kiosk tier (0..4) = the finish kiosk of the run. */
  standModel: (tier: number) => THREE.Object3D;
}

type StageMode = 'additive' | 'replace';

interface Agent {
  holder: THREE.Group;
  visual: THREE.Object3D | null;
  /** Customers: local x on the sidewalk; cars: world x on the lane (drive-thru: local z). */
  p: number;
  speed: number;
  dir: number;
  phase: number;
  lane: number;
}

interface PlotView {
  id: BusinessId;
  index: number;
  root: THREE.Group;
  model: THREE.Group;
  stages: THREE.Object3D[];
  mode: StageMode;
  shownStage: number;
  plotTile: THREE.Object3D;
  lockedTile: THREE.Object3D;
  sale: THREE.Group;
  saleMat: THREE.MeshBasicMaterial;
  saleKey: string;
  hit: THREE.Mesh;
  ring: THREE.Mesh;
  customers: Agent[];
  activeCustomers: number;
  height: number;
  bigBurgers: THREE.Object3D[];
  /** From empire.glb (true) or placeholder. */
  glb: boolean;
}

interface Pop { obj: THREE.Object3D | null; t: number; sx: number; sy: number; sz: number }

const PLOT = 6;
const SPACING_X = 8;
const ROW_Z = 13;
const SIDEWALK_Z = 3.7;
const ROAD_Z = 5.6;
const MAX_CUSTOMERS = 6;
const MAX_ROAD_CARS = 8;
const MAX_LANE_CARS = 3;
const POPS = 10;
const PITCH = 0.74;
const MAX_LANES = 4;
const LANE_MARGIN = 24;

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 20);
const SPHERE = new THREE.SphereGeometry(1, 16, 12);
const CONE = new THREE.ConeGeometry(1, 1, 16);
const easeOutBack = (k: number) => { const c = 1.9; const u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

const tmpV = new THREE.Vector3();
const tmpNdc = new THREE.Vector2();
const tmpBox = new THREE.Box3();

// ---------------------------------------------------------------- placeholder art

type Shape = 'box' | 'cyl' | 'sphere' | 'cone';
/** color, size x/y/z, position x/y/z, shape */
type PartSpec = readonly [string, number, number, number, number, number, number, Shape?];

const SIGN: Record<string, { word: string; icon: string; color: string }> = {
  truck: { word: 'TRUCK', icon: '🚚', color: '#2f8cff' },
  fastFood: { word: 'FAST FOOD', icon: '🍟', color: '#e53935' },
  driveThru: { word: 'DRIVE-THRU', icon: '🚗', color: '#ff9800' },
  premiumHouse: { word: 'PREMIUM', icon: '🎩', color: '#5d4037' },
  factory: { word: 'FACTORY', icon: '🏭', color: '#1e88e5' },
  franchise: { word: 'FRANCHISE', icon: '🌍', color: '#00a3a3' },
};

/** Stage parts (additive): s1 building, s2 sign, s3 extension, s4 roof feature. */
const PLACEHOLDER: Record<Exclude<BusinessId, 'stand'>, PartSpec[][]> = {
  truck: [
    [['#ffffff', 3.6, 1.9, 2.0, -0.4, 1.35, 0], ['#2f8cff', 1.3, 1.4, 2.0, 2.0, 1.1, 0], ['#9ad7ff', 0.05, 0.6, 1.6, 2.66, 1.4, 0],
      ['#2f8cff', 3.6, 0.25, 2.02, -0.4, 0.55, 0], ['#333a44', 0.7, 0.7, 0.3, -1.4, 0.35, 1.0, 'cyl'], ['#333a44', 0.7, 0.7, 0.3, 1.6, 0.35, 1.0, 'cyl'],
      ['#ffd23f', 1.8, 0.9, 0.06, -0.5, 1.55, 1.02]],
    [['#ef3b2c', 3.8, 0.2, 2.2, -0.4, 2.4, 0], ['#d9902f', 0.7, 0.25, 0.7, -0.4, 2.65, 0, 'cyl'], ['#7a3a1a', 0.75, 0.15, 0.75, -0.4, 2.85, 0, 'cyl'], ['#e8a33d', 0.7, 0.35, 0.7, -0.4, 3.05, 0, 'sphere']],
    [['#ef3b2c', 3.4, 0.1, 1.3, -0.5, 2.2, 1.4], ['#ffffff', 0.9, 0.7, 0.9, -1.8, 0.35, 2.3, 'cyl'], ['#ffffff', 0.9, 0.7, 0.9, 1.0, 0.35, 2.3, 'cyl']],
    [['#fff4cf', 0.18, 0.18, 0.18, -2.0, 2.5, 1.9, 'sphere'], ['#fff4cf', 0.18, 0.18, 0.18, -1.0, 2.6, 1.9, 'sphere'], ['#fff4cf', 0.18, 0.18, 0.18, 0, 2.6, 1.9, 'sphere'],
      ['#fff4cf', 0.18, 0.18, 0.18, 1.0, 2.5, 1.9, 'sphere'], ['#ffffff', 1.3, 1.0, 0.06, 1.9, 1.4, 1.02]],
  ],
  fastFood: [
    [['#fff3e0', 4.6, 2.6, 3.6, 0, 1.3, -0.4], ['#e53935', 4.8, 0.4, 3.8, 0, 2.8, -0.4], ['#9ad7ff', 3.2, 1.2, 0.06, 0, 1.4, 1.42], ['#e53935', 1.0, 1.6, 0.08, 1.6, 0.8, 1.42]],
    [['#555f6b', 0.2, 4.2, 0.2, -2.6, 2.1, 1.8], ['#ffc21f', 1.8, 1.1, 0.25, -2.6, 4.3, 1.8]],
    [['#fff3e0', 2.0, 2.0, 2.6, 2.6, 1.0, -0.6], ['#ffffff', 0.8, 0.7, 0.8, 1.6, 0.35, 2.4, 'cyl'], ['#ffffff', 0.8, 0.7, 0.8, -0.6, 0.35, 2.4, 'cyl'], ['#e53935', 1.4, 0.5, 1.4, -0.6, 1.7, 2.4, 'cone']],
    [['#ff4fd8', 3.0, 0.6, 0.2, 0, 3.4, 0.9], ['#ffc21f', 0.9, 1.5, 0.9, 2.4, 0.75, 2.1, 'cyl'], ['#e8a33d', 0.9, 0.8, 0.9, 2.4, 1.9, 2.1, 'sphere']],
  ],
  driveThru: [
    [['#ffe7c2', 3.0, 2.4, 3.0, -1.2, 1.2, -0.4], ['#ff9800', 3.2, 0.35, 3.2, -1.2, 2.55, -0.4], ['#3d4450', 1.8, 0.04, 6.0, 1.9, 0.03, 0], ['#9ad7ff', 0.06, 0.9, 1.2, 0.32, 1.3, 0]],
    [['#555f6b', 0.15, 2.0, 0.15, 1.0, 1.0, 1.9], ['#2a2f38', 1.2, 1.0, 0.15, 1.0, 1.9, 1.9], ['#ffd23f', 1.0, 0.75, 0.05, 1.0, 1.9, 1.98]],
    [['#3d4450', 1.4, 0.04, 6.0, -3.0 + 0.2, 0.03, 0.0], ['#ff9800', 0.5, 0.5, 0.5, -1.2, 2.95, -0.4, 'cone']],
    [['#ff9800', 2.4, 0.2, 3.4, 1.9, 2.8, 0], ['#555f6b', 0.15, 2.8, 0.15, 2.9, 1.4, 1.4], ['#555f6b', 0.15, 2.8, 0.15, 2.9, 1.4, -1.4], ['#ef3b2c', 2.2, 0.6, 0.2, -1.2, 3.9, 0.4]],
  ],
  premiumHouse: [
    [['#b5523b', 4.6, 3.4, 3.6, 0, 1.7, -0.5], ['#3a2a22', 4.9, 0.3, 3.9, 0, 3.5, -0.5], ['#c9a227', 2.2, 0.5, 0.1, 0, 2.9, 1.32], ['#2a1a10', 1.0, 1.8, 0.08, 0, 0.9, 1.32]],
    [['#ffffff', 1.8, 0.5, 1.8, -1.6, 2.2, 2.2, 'cone'], ['#555f6b', 0.08, 2.0, 0.08, -1.6, 1.0, 2.2], ['#ffffff', 1.8, 0.5, 1.8, 1.6, 2.2, 2.2, 'cone'], ['#555f6b', 0.08, 2.0, 0.08, 1.6, 1.0, 2.2]],
    [['#c62828', 1.0, 0.03, 2.2, 0, 0.03, 2.4], ['#2a2a2a', 0.35, 1.3, 0.35, 0.8, 0.65, 2.0, 'cyl'], ['#f1c9a5', 0.22, 0.22, 0.22, 0.8, 1.45, 2.0, 'sphere']],
    [['#5fae45', 3.6, 0.4, 2.8, 0, 3.85, -0.6], ['#c9a227', 1.0, 1.0, 1.0, 0, 4.6, 0.2, 'sphere']],
  ],
  factory: [
    [['#8fa3b8', 4.4, 3.0, 3.6, -0.5, 1.5, -0.6], ['#5b6b7c', 4.6, 0.3, 3.8, -0.5, 3.1, -0.6], ['#b0bec5', 0.7, 3.0, 0.7, 1.4, 4.0, -1.6, 'cyl'], ['#ffc400', 4.4, 0.3, 0.06, -0.5, 0.6, 1.22]],
    [['#8fa3b8', 2.0, 2.2, 3.0, 2.6, 1.1, -0.8], ['#1e88e5', 1.6, 0.3, 0.5, 1.6, 2.4, -0.2]],
    [['#ffffff', 1.8, 1.0, 1.2, -1.8, 0.6, 2.3], ['#1e88e5', 0.8, 0.8, 1.2, -0.5, 0.5, 2.3], ['#b0bec5', 1.1, 1.1, 1.1, -2.8, 4.4, -2.0, 'sphere'], ['#555f6b', 0.15, 3.6, 0.15, -2.8, 1.8, -2.0]],
    [['#e8a33d', 1.4, 0.5, 1.4, -0.5, 3.55, -0.6, 'cyl'], ['#7a3a1a', 1.5, 0.3, 1.5, -0.5, 3.9, -0.6, 'cyl'], ['#e8a33d', 1.4, 0.8, 1.4, -0.5, 4.2, -0.6, 'sphere']],
  ],
  franchise: [
    [['#7fd3ff', 3.0, 7.0, 3.0, 0, 3.5, -0.6], ['#2a3a4a', 3.2, 0.3, 3.2, 0, 7.1, -0.6], ['#2a3a4a', 3.2, 0.3, 3.2, 0, 3.5, -0.6], ['#ffffff', 1.2, 1.6, 0.08, 0, 0.8, 0.92]],
    [['#2f8cff', 1.1, 1.1, 1.1, 2.2, 1.3, 1.6, 'sphere'], ['#43c35a', 0.6, 0.3, 0.6, 2.2, 1.9, 1.6, 'sphere'], ['#555f6b', 0.12, 0.8, 0.12, 2.2, 0.4, 1.6]],
    [['#ffffff', 2.4, 0.9, 0.9, -1.6, 8.4, 0.4, 'sphere'], ['#ef3b2c', 0.6, 0.3, 0.3, -1.6, 7.8, 0.4]],
    [['#ffd23f', 0.5, 0.5, 0.5, 0, 7.6, -0.6, 'sphere'], ['#ffd23f', 1.3, 0.12, 1.3, 2.2, 1.3, 1.6, 'cyl']],
  ],
};

const CUSTOMER_COLORS = ['#ef3b2c', '#2f8cff', '#43c35a', '#ffc928', '#9c5bff', '#ff8a1f'];
const CAR_COLORS = ['#ff4136', '#2f8ff0', '#35c46a', '#ffc928', '#ffffff', '#9c5bff'];

export class EmpireScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.5, 260);
  /** Click/tap on a plot (null = empty ground). */
  onPick: ((id: BusinessId | null) => void) | null = null;
  readonly ids: readonly BusinessId[] = BUSINESSES.map((b) => b.id);

  private deps: EmpireSceneDeps;
  private particles: Particles;
  private sun: THREE.DirectionalLight;
  private plots: PlotView[] = [];
  private roadCars: Agent[] = [];
  private laneCars: Agent[] = [];
  private lanes: Array<{ z: number; x0: number; x1: number }> = [];
  /** One street (road + sidewalk) per lane, pooled; laid out by layout(). */
  private streets: Array<{ road: THREE.Mesh; walk: THREE.Mesh; tex: THREE.Texture }> = [];
  private pops: Pop[] = [];
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private ringMat = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.6, depthWrite: false });
  private selRingMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false });
  private selRing: THREE.Mesh;
  private arrow: THREE.Mesh;
  private raycaster = new THREE.Raycaster();
  private hits: THREE.Intersection[] = [];
  private hitMeshes: THREE.Object3D[] = [];
  private infos: BusinessInfo[] = [];
  private portrait = false;
  private time = 0;
  private active = false;
  private selected = -1;
  private glbApplied = false;

  // camera
  private focus = new THREE.Vector3();
  private focusTarget = new THREE.Vector3();
  private velX = 0;
  private velZ = 0;
  private boundsMin = new THREE.Vector3();
  private boundsMax = new THREE.Vector3();
  private dist = 26;
  private zoom = 1;
  private yaw = 0;
  // pointer
  private pointerId: number | null = null;
  private downX = 0; private downY = 0; private lastX = 0; private lastY = 0; private moved = 0; private lastMoveT = 0;

  constructor(deps: EmpireSceneDeps) {
    this.deps = deps;
    const sky = new THREE.Color('#bfe6fb');
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 70, 190);
    this.scene.environment = deps.environment;
    this.scene.environmentIntensity = 0.4;
    // Same light rig as the run scene (hemisphere + one shadowed sun) so shared materials reuse their programs.
    this.scene.add(new THREE.HemisphereLight('#fff3e0', '#8fb6dc', 1.05));
    this.sun = new THREE.DirectionalLight('#ffeacc', 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 120;
    this.scene.add(this.sun, this.sun.target);
    this.particles = new Particles(this.scene);

    const grass = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), this.mat('#8fd16a', 0.95));
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);

    const roadTex = canvasTexture(256, 64, (c) => {
      c.fillStyle = '#5c636e'; c.fillRect(0, 0, 256, 64);
      c.fillStyle = '#6a717c'; c.fillRect(0, 0, 256, 4); c.fillRect(0, 60, 256, 4);
      c.fillStyle = '#ffffff'; c.fillRect(32, 29, 128, 6);
    });
    roadTex.wrapS = THREE.RepeatWrapping;
    for (let i = 0; i < MAX_LANES; i++) {
      const tex = roadTex.clone();
      tex.needsUpdate = true;
      const road = new THREE.Mesh(new THREE.PlaneGeometry(1, 3.8), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
      road.rotation.x = -Math.PI / 2;
      road.receiveShadow = true;
      const walk = new THREE.Mesh(BOX, this.mat('#e9e2d6', 0.8));
      walk.receiveShadow = true;
      this.scene.add(road, walk);
      this.streets.push({ road, walk, tex });
    }
    for (let i = 0; i < this.ids.length; i++) this.plots.push(this.buildPlot(this.ids[i], i));
    for (let i = 0; i < MAX_ROAD_CARS; i++) this.roadCars.push(this.makeAgent(this.carVisual(i), 0));
    for (const c of this.roadCars) this.scene.add(c.holder);
    const dt = this.plots[this.ids.indexOf('driveThru')];
    for (let i = 0; i < MAX_LANE_CARS; i++) {
      const a = this.makeAgent(this.carVisual(i + 3), 0);
      a.p = -i * 2.4;
      this.laneCars.push(a);
      dt.root.add(a.holder);
    }
    for (let i = 0; i < POPS; i++) this.pops.push({ obj: null, t: 1, sx: 1, sy: 1, sz: 1 });

    this.selRing = new THREE.Mesh(new THREE.RingGeometry(3.9, 4.25, 48), this.selRingMat);
    this.selRing.rotation.x = -Math.PI / 2;
    this.selRing.visible = false;
    this.arrow = new THREE.Mesh(CONE, this.mat('#ffd23f', 0.35));
    this.arrow.rotation.x = Math.PI;
    this.arrow.scale.set(0.5, 0.9, 0.5);
    this.arrow.visible = false;
    this.scene.add(this.selRing, this.arrow);

    this.layout(false);
    const canvas = deps.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    if (Assets.empire) this.applyGlb(Assets.empire);
  }

  // ------------------------------------------------------------ public API

  /** Shows the screen: starts the lazy GLB load and snaps the camera. */
  open(focusId: BusinessId | null): void {
    this.active = true;
    this.pointerId = null;
    this.velX = this.velZ = 0;
    this.select(null);
    const i = focusId ? this.ids.indexOf(focusId) : 0;
    this.plotCenter(Math.max(0, i), this.focusTarget);
    this.clampFocus(this.focusTarget);
    this.focus.copy(this.focusTarget);
    this.particles.clear();
    if (!this.glbApplied) void loadEmpireAssets().then((root) => { if (root && !this.glbApplied) { this.applyGlb(root); this.setInfos(this.infos); } });
  }

  close(): void {
    this.active = false;
    this.pointerId = null;
  }

  /** Applies owned stages, for-sale/locked signs and affordability highlights. */
  setInfos(infos: BusinessInfo[]): void {
    this.infos = infos;
    for (const p of this.plots) {
      const info = infos.find((x) => x.id === p.id);
      if (!info) continue;
      this.showStage(p, info.stage);
      p.plotTile.visible = info.unlocked || info.owned;
      p.lockedTile.visible = !p.plotTile.visible;
      p.sale.visible = !info.owned;
      const key = info.owned ? '' : info.unlocked ? 'sale' : 'locked';
      if (key && key !== p.saleKey) {
        p.saleKey = key;
        p.saleMat.map = key === 'sale' ? signTexture('FOR SALE', '🏷️', '#22b14c') : signTexture(`LEVEL ${info.unlockLevel}`, '🔒', '#7d8794');
        p.saleMat.needsUpdate = true;
      }
      p.ring.visible = info.affordable;
      p.activeCustomers = info.owned ? Math.min(MAX_CUSTOMERS, 1 + info.stage) : 0;
      for (let k = 0; k < p.customers.length; k++) p.customers[k].holder.visible = k < p.activeCustomers;
    }
    const owned = infos.filter((x) => x.owned).length;
    const activeRoad = Math.min(MAX_ROAD_CARS, 1 + owned);
    for (let i = 0; i < this.roadCars.length; i++) this.roadCars[i].holder.visible = i < activeRoad;
    const dt = infos.find((x) => x.id === 'driveThru');
    const laneN = dt && dt.owned ? Math.min(MAX_LANE_CARS, dt.stage) : 0;
    for (let i = 0; i < this.laneCars.length; i++) this.laneCars[i].holder.visible = i < laneN;
  }

  select(id: BusinessId | null): void {
    this.selected = id ? this.ids.indexOf(id) : -1;
    this.selRing.visible = this.arrow.visible = this.selected >= 0;
    if (this.selected >= 0) {
      const p = this.plots[this.selected];
      this.plotCenter(this.selected, this.focusTarget);
      this.clampFocus(this.focusTarget);
      this.focusTarget.z += 3; // the plot sits higher on screen, above the business card
      this.selRing.position.set(p.root.position.x, 0.07, p.root.position.z);
      this.velX = this.velZ = 0;
    }
  }

  /** Construction burst on a plot: dust, confetti, sparkles and a scale-pop of the new stage parts. */
  playBuild(id: BusinessId): void {
    const i = this.ids.indexOf(id);
    if (i < 0) return;
    const p = this.plots[i];
    const x = p.root.position.x, z = p.root.position.z;
    const st = Math.max(1, p.shownStage);
    const node = p.stages[st - 1];
    if (node) this.pop(node);
    if (p.mode === 'replace' || st === 1) this.pop(p.model);
    this.particles.dust(x, 0.3, z, '#efe3cf', 26, 3.2, 0.45);
    this.particles.burst(x, 1.0, z, '#c8a27a', 18, 5, 0.14);
    this.particles.confettiBurst(x, p.height + 1, z + 0.5, 70, 8);
    this.particles.sparkle(x, p.height * 0.6 + 1, z + 1, '#ffe066', 40, 6);
    this.particles.ring(x, 0.4, z, '#ffffff', 26, 7, 0.1);
    this.select(id);
    this.zoom = 0.82;
  }

  /** Screen position (CSS px) of a plot label anchor; `on` false when behind the camera/off-screen. */
  projectPlot(i: number, out: { x: number; y: number; on: boolean }): void {
    const p = this.plots[i];
    tmpV.set(p.root.position.x, p.height + 0.9, p.root.position.z).project(this.camera);
    out.on = tmpV.z < 1 && tmpV.x > -1.2 && tmpV.x < 1.2 && tmpV.y > -1.2 && tmpV.y < 1.2;
    out.x = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    out.y = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / Math.max(1, h);
    const portrait = this.camera.aspect < 1;
    this.camera.fov = portrait ? 52 : 40;
    this.dist = portrait ? 38 : 31;
    this.camera.updateProjectionMatrix();
    if (portrait !== this.portrait) this.layout(portrait);
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    // camera: inertia after a drag, eased approach to the focus target otherwise
    if (this.pointerId === null) {
      if (Math.abs(this.velX) + Math.abs(this.velZ) > 0.01) {
        this.focusTarget.x += this.velX * dt;
        this.focusTarget.z += this.velZ * dt;
        const damp = Math.exp(-4 * dt);
        this.velX *= damp; this.velZ *= damp;
        this.clampFocus(this.focusTarget);
      }
      const k = 1 - Math.exp(-5 * dt);
      this.focus.x += (this.focusTarget.x - this.focus.x) * k;
      this.focus.z += (this.focusTarget.z - this.focus.z) * k;
    }
    const zGoal = this.selected >= 0 ? 0.86 : 1;
    this.zoom += (zGoal - this.zoom) * (1 - Math.exp(-2.5 * dt));
    this.yaw = Math.sin(t * 0.12) * 0.07 + (this.portrait ? 0 : -0.12);
    const d = this.dist * this.zoom;
    const cp = Math.cos(PITCH);
    this.camera.position.set(this.focus.x + Math.sin(this.yaw) * cp * d, Math.sin(PITCH) * d + 1.5, this.focus.z + Math.cos(this.yaw) * cp * d);
    this.camera.lookAt(this.focus.x, 1.5, this.focus.z);
    this.camera.updateMatrixWorld(); // labels are projected before render()
    this.sun.position.set(this.focus.x + 14, 30, this.focus.z + 18);
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);

    // highlights
    this.ringMat.opacity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t * 4));
    if (this.selected >= 0) {
      const p = this.plots[this.selected];
      this.arrow.position.set(p.root.position.x, p.height + 1.6 + Math.abs(Math.sin(t * 3)) * 0.5, p.root.position.z);
      this.arrow.rotation.y = t * 2;
    }

    // stage pops
    for (const pp of this.pops) {
      if (!pp.obj || pp.t >= 1) continue;
      pp.t = Math.min(1, pp.t + dt / 0.6);
      const s = pp.t >= 1 ? 1 : easeOutBack(pp.t);
      pp.obj.scale.set(pp.sx * s, pp.sy * s, pp.sz * s);
      if (pp.t >= 1) pp.obj = null;
    }

    // customers stroll on the sidewalk, cars drive along the street / drive-thru lane
    for (const p of this.plots) {
      for (const b of p.bigBurgers) b.rotation.y += dt * 0.8;
      for (let k = 0; k < p.activeCustomers; k++) {
        const a = p.customers[k];
        a.p += a.dir * a.speed * dt;
        if (a.p > 3.3) { a.p = 3.3; a.dir = -1; } else if (a.p < -3.3) { a.p = -3.3; a.dir = 1; }
        a.holder.position.set(a.p, Math.abs(Math.sin((t + a.phase) * 9)) * 0.07, SIDEWALK_Z + a.lane * 0.5);
        a.holder.rotation.y = a.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    }
    for (const c of this.roadCars) {
      if (!c.holder.visible) continue;
      const lane = this.lanes[c.lane % this.lanes.length];
      c.p += c.dir * c.speed * dt;
      if (c.p > lane.x1) c.p = lane.x0; else if (c.p < lane.x0) c.p = lane.x1;
      c.holder.position.set(c.p, 0, lane.z + (c.dir > 0 ? 0.9 : -0.9));
      c.holder.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    for (const c of this.laneCars) {
      if (!c.holder.visible) continue;
      c.p -= 1.4 * dt; // local z: from the street (+) toward the window (-)
      if (c.p < -3.2) c.p += 7.2;
      c.holder.position.set(1.9, 0, c.p);
      c.holder.rotation.y = Math.PI;
      const s = Math.min(1, Math.max(0, (4 - c.p) * 2), Math.max(0, (c.p + 3.2) * 3));
      c.holder.scale.setScalar(s);
    }
    this.particles.update(dt);
  }

  render(): void {
    this.deps.renderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------ input

  private onDown = (e: PointerEvent) => {
    if (!this.active || this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.downX = this.lastX = e.clientX;
    this.downY = this.lastY = e.clientY;
    this.moved = 0;
    this.velX = this.velZ = 0;
    this.lastMoveT = performance.now();
    this.focusTarget.copy(this.focus);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.active || e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
    this.lastX = e.clientX; this.lastY = e.clientY;
    this.moved += Math.abs(dx) + Math.abs(dy);
    const wpp = (2 * this.dist * this.zoom * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, window.innerHeight);
    const mx = -dx * wpp;
    const mz = -dy * wpp / Math.sin(PITCH + 0.25);
    this.focus.x += mx;
    this.focus.z += mz;
    this.clampFocus(this.focus);
    this.focusTarget.copy(this.focus);
    const now = performance.now();
    const sec = Math.max(0.008, (now - this.lastMoveT) / 1000);
    this.lastMoveT = now;
    this.velX = this.velX * 0.5 + (mx / sec) * 0.5;
    this.velZ = this.velZ * 0.5 + (mz / sec) * 0.5;
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    if (!this.active) return;
    if (performance.now() - this.lastMoveT > 120) { this.velX = this.velZ = 0; }
    if (this.moved < 10 && Math.hypot(e.clientX - this.downX, e.clientY - this.downY) < 10) {
      this.velX = this.velZ = 0;
      this.onPick?.(this.pick(e.clientX, e.clientY));
    }
  };

  private pick(cx: number, cy: number): BusinessId | null {
    tmpNdc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(tmpNdc, this.camera);
    this.hits.length = 0;
    this.raycaster.intersectObjects(this.hitMeshes, false, this.hits);
    const h = this.hits[0];
    return h ? (h.object.userData.id as BusinessId) : null;
  }

  // ------------------------------------------------------------ layout & camera helpers

  /** Landscape: one street along x. Portrait: two columns, rows going back along -z. */
  private layout(portrait: boolean): void {
    this.portrait = portrait;
    const n = this.plots.length;
    this.boundsMin.set(Infinity, 0, Infinity);
    this.boundsMax.set(-Infinity, 0, -Infinity);
    for (const p of this.plots) {
      const i = p.index;
      if (portrait) p.root.position.set(((i % 2) - 0.5) * SPACING_X, 0, -Math.floor(i / 2) * ROW_Z);
      else p.root.position.set((i - (n - 1) / 2) * SPACING_X, 0, 0);
      this.boundsMin.min(p.root.position);
      this.boundsMax.max(p.root.position);
    }
    this.lanes.length = 0;
    if (portrait) {
      for (let r = 0; r * 2 < n; r++) this.lanes.push({ z: -r * ROW_Z + ROAD_Z, x0: -SPACING_X - LANE_MARGIN, x1: SPACING_X + LANE_MARGIN });
      this.boundsMin.x = this.boundsMax.x = 0;
      this.boundsMin.z -= 5;
      this.boundsMax.z -= 3; // the front row sits low on screen, rows behind it fill the view
    } else {
      this.lanes.push({ z: ROAD_Z, x0: this.boundsMin.x - LANE_MARGIN, x1: this.boundsMax.x + LANE_MARGIN });
    }
    this.streets.forEach((st, k) => {
      const l = this.lanes[k];
      st.road.visible = st.walk.visible = !!l;
      if (!l) return;
      const len = l.x1 - l.x0;
      st.road.scale.set(len, 1, 1);
      st.road.position.set((l.x0 + l.x1) / 2, 0.02, l.z);
      st.tex.repeat.set(len / 8, 1);
      st.tex.offset.set(((l.x0 / 8) % 1 + 1) % 1, 0);
      st.walk.scale.set(len, 0.12, 1.5);
      st.walk.position.set((l.x0 + l.x1) / 2, 0.06, l.z - ROAD_Z + SIDEWALK_Z);
    });
    for (let i = 0; i < this.roadCars.length; i++) {
      const c = this.roadCars[i];
      c.lane = i % this.lanes.length;
      const l = this.lanes[c.lane];
      c.dir = i % 2 ? -1 : 1;
      c.p = l.x0 + ((i * 0.37) % 1) * (l.x1 - l.x0);
    }
    if (this.selected >= 0) this.selRing.position.set(this.plots[this.selected].root.position.x, 0.07, this.plots[this.selected].root.position.z);
    this.clampFocus(this.focusTarget);
    this.clampFocus(this.focus);
  }

  private plotCenter(i: number, out: THREE.Vector3): void {
    const p = this.plots[i];
    // portrait: look a bit past the row so the rows behind it fill the tall screen
    out.set(p.root.position.x, 0, p.root.position.z + (this.portrait ? -5 : 0));
  }

  private clampFocus(v: THREE.Vector3): void {
    v.x = Math.max(this.boundsMin.x, Math.min(this.boundsMax.x, v.x));
    v.z = Math.max(this.boundsMin.z - 2, Math.min(this.boundsMax.z + 3, v.z));
  }

  // ------------------------------------------------------------ building

  private mat(color: string, roughness = 0.55): THREE.MeshStandardMaterial {
    const key = `${color}|${roughness}`;
    let m = this.mats.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness }); this.mats.set(key, m); }
    return m;
  }

  private part(s: PartSpec): THREE.Mesh {
    const [color, sx, sy, sz, x, y, z, shape] = s;
    const geo = shape === 'cyl' ? CYL : shape === 'sphere' ? SPHERE : shape === 'cone' ? CONE : BOX;
    const m = new THREE.Mesh(geo, this.mat(color));
    if (shape === 'sphere') m.scale.set(sx / 2, sy / 2, sz / 2);
    else if (shape === 'cyl' || shape === 'cone') m.scale.set(sx / 2, sy, sz / 2);
    else m.scale.set(sx, sy, sz);
    if (shape === 'cyl' && sz < sx * 0.6) { m.rotation.x = Math.PI / 2; m.scale.set(sx / 2, sz, sy / 2); } // wheels
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private signMesh(tex: THREE.Texture, w: number, h: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
    return m;
  }

  private buildPlot(id: BusinessId, index: number): PlotView {
    const root = new THREE.Group();
    root.name = `plot_${id}`;
    this.scene.add(root);
    for (const sx of [-1, 1]) {
      const trunk = this.part(['#8a5a33', 0.3, 1.2, 0.3, sx * 3.4, 0.6, -3.6, 'cyl']);
      const crown = this.part(['#4fb34a', 1.6, 2.2, 1.6, sx * 3.4, 2.0, -3.6, 'cone']);
      root.add(trunk, crown);
    }
    // plot tiles
    const plotTile = this.part(['#d9cfbd', PLOT, 0.14, PLOT, 0, 0.07, 0]);
    plotTile.castShadow = false;
    const lockedTile = this.part(['#b49a78', PLOT, 0.1, PLOT, 0, 0.05, 0]);
    lockedTile.castShadow = false;
    root.add(plotTile, lockedTile);
    // for-sale / locked sign
    const sale = new THREE.Group();
    const saleMat = new THREE.MeshBasicMaterial({ map: signTexture('FOR SALE', '🏷️', '#22b14c') });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), saleMat);
    board.position.set(0, 1.9, 1.2);
    const pole = this.part(['#7a5a3a', 0.16, 1.4, 0.16, 0, 0.7, 1.15]);
    sale.add(board, pole);
    root.add(sale);
    // highlight ring (affordable) + invisible pick volume
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.0, 48), this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.09;
    ring.visible = false;
    root.add(ring);
    const hit = new THREE.Mesh(BOX, new THREE.MeshBasicMaterial({ visible: false }));
    hit.scale.set(PLOT + 1, 7, PLOT + 1);
    hit.position.set(0, 3.5, 0);
    hit.userData.id = id;
    root.add(hit);
    this.hitMeshes.push(hit);

    const model = new THREE.Group();
    root.add(model);
    const p: PlotView = {
      id, index, root, model, stages: [], mode: 'additive', shownStage: -1, plotTile, lockedTile, sale, saleMat, saleKey: 'sale',
      hit, ring, customers: [], activeCustomers: 0, height: 3, bigBurgers: [], glb: false,
    };
    this.buildPlaceholder(p);
    for (let k = 0; k < MAX_CUSTOMERS; k++) {
      const a = this.makeAgent(this.customerVisual(index * 3 + k), k % 2);
      a.p = -3 + ((k * 1.7 + index) % 6);
      a.dir = k % 2 ? -1 : 1;
      a.speed = 0.7 + ((k * 37 + index * 11) % 10) * 0.05;
      a.phase = k * 0.37 + index;
      a.holder.visible = false;
      root.add(a.holder);
      p.customers.push(a);
    }
    return p;
  }

  private buildPlaceholder(p: PlotView): void {
    p.model.clear();
    p.stages.length = 0;
    p.bigBurgers.length = 0;
    p.glb = false;
    if (p.id === 'stand') {
      p.mode = 'replace';
      const n = BUSINESSES[0].stages.length;
      for (let k = 0; k < n; k++) {
        const g = new THREE.Group();
        g.name = `stand_s${k + 1}`;
        const kiosk = this.deps.standModel(k);
        kiosk.scale.setScalar(0.72);
        kiosk.position.z = -0.6;
        kiosk.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
        g.add(kiosk);
        const big = kiosk.getObjectByName('bigBurger');
        if (big) p.bigBurgers.push(big);
        p.stages.push(g);
        p.model.add(g);
      }
    } else {
      p.mode = 'additive';
      const specs = PLACEHOLDER[p.id];
      specs.forEach((parts, k) => {
        const g = new THREE.Group();
        g.name = `${p.id}_s${k + 1}`;
        for (const s of parts) g.add(this.part(s));
        if (k === 1) {
          const sg = SIGN[p.id];
          const sm = this.signMesh(signTexture(sg.word, sg.icon, sg.color), 2.2, 1.1);
          sm.position.set(-2.6, 2.4, 2.75);
          const pole = this.part(['#555f6b', 0.12, 2.0, 0.12, -2.6, 1.0, 2.7]);
          g.add(sm, pole);
        }
        p.stages.push(g);
        p.model.add(g);
      });
    }
    p.shownStage = -1;
  }

  /** Swaps placeholders for empire.glb nodes that follow the contract; anything missing keeps its placeholder. */
  private applyGlb(root: THREE.Object3D): void {
    this.glbApplied = true;
    const customers: THREE.Object3D[] = [];
    const cars: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (o.name.startsWith('prop_customer_')) customers.push(o);
      else if (o.name.startsWith('prop_car_')) cars.push(o);
    });
    const locked = root.getObjectByName('locked_plot');
    for (const p of this.plots) {
      const src = root.getObjectByName(p.id);
      const n = BUSINESSES[p.index].stages.length;
      if (src) {
        const clone = src.clone(true);
        clone.position.set(0, clone.position.y, 0);
        const stages: THREE.Object3D[] = [];
        for (let k = 1; k <= n; k++) {
          const s = clone.getObjectByName(`${p.id}_s${k}`);
          if (s) stages.push(s);
        }
        if (stages.length === n) {
          p.model.clear();
          p.model.add(clone);
          p.stages = stages;
          p.mode = src.userData?.stageMode === 'replace' ? 'replace' : 'additive';
          p.bigBurgers.length = 0;
          clone.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } if (/burger_spin|bigBurger/i.test(o.name)) p.bigBurgers.push(o); });
          p.glb = true;
          p.shownStage = -1;
        } else {
          console.info(`empire.glb: ${p.id} has ${stages.length}/${n} stage nodes, keeping placeholder`);
        }
      }
      const tile = root.getObjectByName(`${p.id}_plot`);
      if (tile) p.plotTile = this.swapTile(p, p.plotTile, tile);
      if (locked) p.lockedTile = this.swapTile(p, p.lockedTile, locked);
    }
    if (customers.length) for (const p of this.plots) p.customers.forEach((a, k) => this.swapVisual(a, customers[(p.index * 3 + k) % customers.length]));
    if (cars.length) {
      this.roadCars.forEach((a, k) => this.swapVisual(a, cars[k % cars.length]));
      this.laneCars.forEach((a, k) => this.swapVisual(a, cars[(k + 2) % cars.length]));
    }
  }

  private swapTile(p: PlotView, old: THREE.Object3D, src: THREE.Object3D): THREE.Object3D {
    const c = src.clone(true);
    c.position.set(0, 0, 0);
    c.visible = old.visible;
    c.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.receiveShadow = true; });
    p.root.remove(old);
    p.root.add(c);
    return c;
  }

  private swapVisual(a: Agent, src: THREE.Object3D): void {
    if (a.visual) a.holder.remove(a.visual);
    const c = src.clone(true);
    c.position.set(0, 0, 0);
    c.rotation.set(0, 0, 0);
    c.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    a.visual = c;
    a.holder.add(c);
  }

  private makeAgent(visual: THREE.Object3D, lane: number): Agent {
    const holder = new THREE.Group();
    holder.add(visual);
    return { holder, visual, p: 0, speed: 3 + (lane % 3), dir: 1, phase: 0, lane };
  }

  private customerVisual(seed: number): THREE.Object3D {
    const g = new THREE.Group();
    const body = new THREE.Mesh(CYL, this.mat(CUSTOMER_COLORS[seed % CUSTOMER_COLORS.length]));
    body.scale.set(0.24, 0.7, 0.24);
    body.position.y = 0.45;
    const head = new THREE.Mesh(SPHERE, this.mat(seed % 3 === 0 ? '#8d5a3b' : seed % 3 === 1 ? '#f1c9a5' : '#c68d62'));
    head.scale.setScalar(0.2);
    head.position.y = 0.98;
    body.castShadow = head.castShadow = true;
    g.add(body, head);
    return g;
  }

  private carVisual(seed: number): THREE.Object3D {
    const g = new THREE.Group();
    const col = CAR_COLORS[seed % CAR_COLORS.length];
    const base = new THREE.Mesh(BOX, this.mat(col, 0.35));
    base.scale.set(1.0, 0.45, 1.9);
    base.position.y = 0.42;
    const cab = new THREE.Mesh(BOX, this.mat('#bfe6fb', 0.2));
    cab.scale.set(0.9, 0.4, 1.0);
    cab.position.set(0, 0.82, -0.1);
    base.castShadow = cab.castShadow = true;
    g.add(base, cab);
    for (const sx of [-0.5, 0.5]) for (const sz of [-0.6, 0.6]) {
      const w = new THREE.Mesh(CYL, this.mat('#2a2f38', 0.8));
      w.rotation.z = Math.PI / 2;
      w.scale.set(0.2, 0.12, 0.2);
      w.position.set(sx, 0.2, sz);
      g.add(w);
    }
    return g;
  }

  private showStage(p: PlotView, stage: number): void {
    if (stage === p.shownStage) return;
    p.shownStage = stage;
    const n = p.stages.length;
    for (let k = 0; k < n; k++) {
      const on = stage > 0 && (p.mode === 'replace' ? k === stage - 1 : k < stage);
      p.stages[k].visible = on;
    }
    p.model.visible = stage > 0;
    // label/arrow anchor height
    if (stage > 0) {
      p.root.updateMatrixWorld(true);
      tmpBox.makeEmpty();
      for (const st of p.stages) if (st.visible) tmpBox.expandByObject(st, false);
      p.height = Math.max(2.5, Math.min(12, tmpBox.isEmpty() ? 3 : tmpBox.max.y));
    } else {
      p.height = 2.6;
    }
  }

  private pop(obj: THREE.Object3D): void {
    let slot = this.pops.find((x) => x.obj === obj) ?? this.pops.find((x) => x.obj === null) ?? this.pops[0];
    if (slot.obj && slot.obj !== obj) slot.obj.scale.set(slot.sx, slot.sy, slot.sz);
    if (slot.obj !== obj) { slot.sx = obj.scale.x; slot.sy = obj.scale.y; slot.sz = obj.scale.z; }
    slot.obj = obj;
    slot.t = 0;
    obj.scale.set(0.01, 0.01, 0.01);
  }
}
