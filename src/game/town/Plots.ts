// Burger Town business plots: one per business at its PLOTS position. Models come from town.glb (business nodes
// in place), else the empire.glb stage models scaled up (the concept renders did the same), else procedural parts.
// Stage nodes `<id>_s1..sN` are toggled per owned stage (replace mode: only sK; additive: s1..sK). A purchase plays
// the build moment: scaffold pop (0.3 s), then the new stage rises with easeOutBack (0.6 s).

import * as THREE from 'three';
import { mergeStatic } from './TownView';
import { BUSINESSES, type BusinessId } from '../../config/economy';
import { PLOTS, TOWN } from '../../config/town';
import { signTexture } from '../../render/Materials';
import { merge, paint } from '../../render/geo';

type StageMode = 'additive' | 'replace';

export interface PlotView {
  id: BusinessId;
  index: number;
  root: THREE.Group;
  model: THREE.Group;
  stages: THREE.Object3D[];
  mode: StageMode;
  shownStage: number;
  /** Empty lot (fenced, FOR SALE) shown while not owned. */
  lot: THREE.Object3D;
  tile: THREE.Object3D | null;
  /** Top of the visible building (world y) for coin pops / labels. */
  height: number;
  /** Half extents of the footprint (world m). */
  hw: number;
  hd: number;
  spinners: THREE.Object3D[];
  bobbers: THREE.Object3D[];
  /** Crowd nodes inside the stages (people idle-bob, cars still). */
  crowd: Array<{ node: THREE.Object3D; idle: number }>;
  /** Build moment: t < 0 idle. */
  buildT: number;
  buildStage: number;
  /** What scales during the rise (the stage node for town.glb, else the whole model). */
  riseNode: THREE.Object3D | null;
  source: 'town' | 'empire' | 'placeholder';
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 20);
const SPHERE = new THREE.SphereGeometry(1, 16, 12);
const CONE = new THREE.ConeGeometry(1, 1, 16);
const easeOutBack = (k: number) => { const c = 1.9; const u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const tmpBox = new THREE.Box3();

type Shape = 'box' | 'cyl' | 'sphere' | 'cone';
/** color, size x/y/z, position x/y/z, shape (empire-plot units: 6 × 6 plot, scaled by PLOTS[id].scale) */
type PartSpec = readonly [string, number, number, number, number, number, number, Shape?];

const SIGN: Record<string, { word: string; icon: string; color: string }> = {
  truck: { word: 'TRUCK', icon: '🚚', color: '#2f8cff' },
  fastFood: { word: 'FAST FOOD', icon: '🍟', color: '#e53935' },
  driveThru: { word: 'DRIVE-THRU', icon: '🚗', color: '#ff9800' },
  premiumHouse: { word: 'PREMIUM', icon: '🎩', color: '#5d4037' },
  factory: { word: 'FACTORY', icon: '🏭', color: '#1e88e5' },
  franchise: { word: 'FRANCHISE', icon: '🌍', color: '#00a3a3' },
};

/** Procedural stage parts (additive): s1 building, s2 sign, s3 extension, s4 roof feature. */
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

/** Scaffold cage over a 6 × 6 plot (local units), merged, vertex coloured. */
function scaffoldGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pole = '#c9a227', plank = '#c98a4b';
  for (const x of [-2.6, 0, 2.6]) for (const z of [-2.6, 0, 2.6]) {
    if (x === 0 && z === 0) continue;
    parts.push(paint(new THREE.BoxGeometry(0.12, 4.2, 0.12).translate(x, 2.1, z), pole));
  }
  for (const y of [1.4, 2.8, 4.1]) {
    parts.push(paint(new THREE.BoxGeometry(5.4, 0.1, 0.5).translate(0, y, 2.6), plank));
    parts.push(paint(new THREE.BoxGeometry(5.4, 0.1, 0.5).translate(0, y, -2.6), plank));
    parts.push(paint(new THREE.BoxGeometry(0.5, 0.1, 5.4).translate(2.6, y, 0), plank));
    parts.push(paint(new THREE.BoxGeometry(0.5, 0.1, 5.4).translate(-2.6, y, 0), plank));
  }
  parts.push(paint(new THREE.BoxGeometry(5.4, 1.1, 0.06).translate(0, 0.9, 2.66), (_x, y) => new THREE.Color(Math.floor(y * 4) % 2 ? '#ffc21f' : '#2a2f38')));
  return merge(parts);
}

export interface PlotsDeps {
  /** Burger Stand placeholder for a kiosk tier (0..4) = the run's kiosk (used when empire.glb is missing). */
  standModel: (tier: number) => THREE.Object3D;
}

export class Plots {
  readonly group = new THREE.Group();
  readonly views: PlotView[] = [];
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private scaffold: THREE.Mesh;
  private scaffoldOwner = -1;
  /** Footprint of the scaffold geometry (6 procedural, 4 for town.glb `prop_scaffold`). */
  private scaffoldSize = 6;
  /** Called when a build moment reaches its rise (stage switch): FX hook. */
  onRise: ((v: PlotView) => void) | null = null;

  constructor(private deps: PlotsDeps) {
    this.group.name = 'plots';
    BUSINESSES.forEach((b, i) => this.views.push(this.makeView(b.id, i)));
    this.scaffold = new THREE.Mesh(scaffoldGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    this.scaffold.castShadow = true;
    this.scaffold.visible = false;
    this.group.add(this.scaffold);
  }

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
    if (shape === 'cyl' && sz < sx * 0.6) { m.rotation.x = Math.PI / 2; m.scale.set(sx / 2, sz, sy / 2); }
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  private makeView(id: BusinessId, index: number): PlotView {
    const P = PLOTS[id];
    const root = new THREE.Group();
    root.name = `plot_${id}`;
    root.position.set(P.x, 0, P.z);
    root.scale.setScalar(P.scale);
    this.group.add(root);
    const model = new THREE.Group();
    root.add(model);
    const v: PlotView = {
      id, index, root, model, stages: [], mode: 'additive', shownStage: -1, lot: new THREE.Group(), tile: null, height: 3 * P.scale,
      hw: P.w / 2, hd: P.d / 2, spinners: [], bobbers: [], crowd: [], buildT: -1, buildStage: 0, riseNode: null, source: 'placeholder',
    };
    this.placeholderLot(v);
    this.placeholderStages(v);
    return v;
  }

  private placeholderLot(v: PlotView): void {
    const lot = new THREE.Group();
    const dirt = this.part(['#b49a78', 6, 0.1, 6, 0, 0.05, 0]);
    dirt.castShadow = false;
    lot.add(dirt);
    for (const [x, z, w, d] of [[0, 2.9, 6, 0.08], [0, -2.9, 6, 0.08], [2.9, 0, 0.08, 6], [-2.9, 0, 0.08, 6]] as const) lot.add(this.part(['#f3efe6', w, 0.5, d, x, 0.35, z]));
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshBasicMaterial({ map: signTexture('FOR SALE', '🏷️', '#22b14c') }));
    board.position.set(0, 1.5, 2.4);
    lot.add(board, this.part(['#7a5a3a', 0.12, 1.0, 0.12, 0, 0.5, 2.38]));
    v.root.add(lot);
    v.lot = lot;
  }

  private placeholderStages(v: PlotView): void {
    v.model.clear();
    v.stages.length = 0;
    v.spinners.length = 0;
    v.source = 'placeholder';
    if (v.id === 'stand') {
      v.mode = 'replace';
      for (let k = 0; k < BUSINESSES[0].stages.length; k++) {
        const g = new THREE.Group();
        const kiosk = this.deps.standModel(k);
        kiosk.scale.setScalar(0.72);
        kiosk.position.z = -0.6;
        kiosk.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
        g.add(kiosk);
        const big = kiosk.getObjectByName('bigBurger');
        if (big) v.spinners.push(big);
        v.stages.push(g);
        v.model.add(g);
      }
    } else {
      v.mode = 'additive';
      PLACEHOLDER[v.id].forEach((parts, k) => {
        const g = new THREE.Group();
        for (const s of parts) g.add(this.part(s));
        if (k === 1) {
          const sg = SIGN[v.id];
          const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshBasicMaterial({ map: signTexture(sg.word, sg.icon, sg.color) }));
          sm.position.set(-2.6, 2.4, 2.75);
          g.add(sm, this.part(['#555f6b', 0.12, 2.0, 0.12, -2.6, 1.0, 2.7]));
        }
        v.stages.push(g);
        v.model.add(g);
      });
    }
    v.shownStage = -1;
  }

  /**
   * Swaps in GLB business models. `root` = town.glb (business nodes at their plot, town scale) or empire.glb
   * (nodes at the origin, empire scale: placed and scaled here). Missing nodes keep their current model.
   * Returns true if anything changed (the caller rebuilds the crowd batcher).
   */
  applyGlb(root: THREE.Object3D, kind: 'town' | 'empire'): boolean {
    let changed = false;
    root.updateMatrixWorld(true);
    const lockedLot = kind === 'empire' ? root.getObjectByName('locked_plot') : null;
    for (const v of this.views) {
      if (kind === 'empire' && v.source === 'town') continue;
      const src = root.getObjectByName(v.id);
      const n = BUSINESSES[v.index].stages.length;
      if (!src) continue;
      const clone = src.clone(true);
      const stages: THREE.Object3D[] = [];
      for (let k = 1; k <= n; k++) { const s = clone.getObjectByName(`${v.id}_s${k}`); if (s) stages.push(s); }
      if (stages.length !== n) { console.info(`${kind}.glb: ${v.id} has ${stages.length}/${n} stage nodes, keeping the current model`); continue; }
      if (kind === 'town') {
        // placed in the file at the plot: undo the plot root transform
        v.root.scale.setScalar(1);
        v.root.position.set(0, 0, 0);
        // the business root sits at the plot centre (world, on the block top)
        src.getWorldPosition(v.root.position);
        v.root.position.y = 0;
        clone.position.sub(v.root.position);
      } else {
        clone.position.set(0, clone.position.y, 0);
      }
      const tile = clone.getObjectByName(`${v.id}_plot`);
      const lot = clone.getObjectByName(`${v.id}_lot`) ?? clone.getObjectByName(`${v.id}_s0`);
      const fw = Number(tile?.userData?.w), fd = Number(tile?.userData?.d);
      if (fw > 0 && fd > 0) { v.hw = fw / 2; v.hd = fd / 2; }
      v.model.clear();
      v.model.add(clone);
      v.stages = stages;
      v.mode = src.userData?.stageMode === 'additive' ? 'additive' : 'replace';
      v.spinners.length = 0;
      v.bobbers.length = 0;
      v.crowd.length = 0;
      const crowdRe = new RegExp(`^${v.id}_s\\d+_(customer_[a-z]|staff_[a-z]+|car_[a-z]+)_\\d+$`);
      clone.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
        if (/burger_spin|bigBurger/i.test(o.name)) v.spinners.push(o);
        else if (/_bob_\d+$/.test(o.name)) { o.userData.baseY = o.position.y; v.bobbers.push(o); }
        else if (crowdRe.test(o.name)) v.crowd.push({ node: o, idle: /_car_/.test(o.name) ? 0 : 1 });
      });
      if (kind === 'town') {
        // one draw call per material per stage (unmerged stages cost 3-14 calls); animated nodes stay separate
        const keepSet = new Set<THREE.Object3D>([...v.spinners, ...v.bobbers, ...v.crowd.map((c) => c.node)]);
        const keep = (o: THREE.Object3D): boolean => keepSet.has(o);
        for (const st of stages) mergeStatic(st, keep);
        if (lot) mergeStatic(lot, keep);
      }
      if (lot) { v.lot.removeFromParent(); v.lot = lot; }
      else if (lockedLot) {
        v.lot.removeFromParent();
        const c = lockedLot.clone(true);
        c.position.set(0, 0, 0);
        c.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.receiveShadow = true; });
        v.root.add(c);
        v.lot = c;
      }
      if (v.tile) v.tile.removeFromParent();
      v.tile = tile ?? null;
      v.source = kind;
      v.shownStage = -1;
      changed = true;
    }
    return changed;
  }

  /** Uses town.glb `prop_scaffold` (4 x 4 footprint, 4.5 high) for the build moment. */
  setScaffold(src: THREE.Object3D): void {
    let mesh: THREE.Mesh | null = null;
    src.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
    if (!mesh) return;
    const m = mesh as THREE.Mesh;
    this.scaffold.geometry = m.geometry;
    this.scaffold.material = m.material;
    this.scaffoldSize = 4;
  }

  /** Applies the owned stage of every plot (stage 0 = the lot). */
  setStages(stage: (id: BusinessId) => number): void {
    for (const v of this.views) if (v.buildT < 0) this.show(v, stage(v.id));
  }

  private show(v: PlotView, stage: number): void {
    if (stage === v.shownStage) return;
    v.shownStage = stage;
    const n = v.stages.length;
    for (let k = 0; k < n; k++) v.stages[k].visible = stage > 0 && (v.mode === 'replace' ? k === stage - 1 : k < stage);
    v.model.visible = stage > 0 || v.source === 'town';
    v.lot.visible = stage === 0;
    v.root.updateMatrixWorld(true);
    tmpBox.makeEmpty();
    if (stage > 0) for (const st of v.stages) if (st.visible) tmpBox.expandByObject(st, false);
    v.height = tmpBox.isEmpty() ? 2.5 : Math.max(2.5, Math.min(30, tmpBox.max.y));
  }

  /** Starts the build moment of `id` reaching `stage` (the stage itself is switched at the rise). */
  playBuild(id: BusinessId, stage: number): void {
    const v = this.views.find((x) => x.id === id);
    if (!v) return;
    if (this.scaffoldOwner >= 0 && this.scaffoldOwner !== v.index) this.finishBuild(this.views[this.scaffoldOwner]);
    v.buildT = 0;
    v.buildStage = stage;
    this.scaffoldOwner = v.index;
    this.scaffold.visible = true;
    this.scaffold.position.copy(v.root.position);
    this.scaffold.scale.set(0.01, 0.01, 0.01);
    // the GLB scaffold is a 4 x 4 x 4.5 cage scaled to the plot; the procedural one is 6 x 6 at the placeholder scale
    const k = this.scaffoldSize;
    this.scaffold.userData.sx = (v.hw * 2 - 0.6) / k;
    this.scaffold.userData.sz = (v.hd * 2 - 0.6) / k;
    this.scaffold.userData.sy = k === 4 ? Math.max(1, Math.min(2, v.height / 4.5)) : PLOTS[id].scale;
    v.riseNode = v.source === 'town' && v.mode === 'replace' ? v.stages[stage - 1] ?? v.model : v.model;
  }

  private finishBuild(v: PlotView): void {
    if (v.buildT < 0) return;
    if (v.shownStage !== v.buildStage) { this.show(v, v.buildStage); this.onRise?.(v); }
    v.model.scale.setScalar(1);
    v.riseNode?.scale.setScalar(1);
    v.buildT = -1;
    if (this.scaffoldOwner === v.index) { this.scaffold.visible = false; this.scaffoldOwner = -1; }
  }

  /** Skips a build moment in progress (leaving the town). */
  finishAll(): void { for (const v of this.views) this.finishBuild(v); }

  update(dt: number, t: number): void {
    const B = TOWN.build;
    for (const v of this.views) {
      for (const sp of v.spinners) sp.rotation.y += dt * 0.8;
      for (let i = 0; i < v.bobbers.length; i++) { const o = v.bobbers[i]; o.position.y = (o.userData.baseY as number) + Math.sin(t * 1.3 + i * 2.1) * 0.18; }
      if (v.buildT < 0) continue;
      const prev = v.buildT;
      v.buildT += dt;
      const ud = this.scaffold.userData as { sx: number; sy: number; sz: number };
      const rn = v.riseNode ?? v.model;
      if (v.buildT < B.scaffold) {
        const k = easeOutBack(Math.min(1, v.buildT / B.scaffold));
        this.scaffold.scale.set(ud.sx * k, ud.sy * k, ud.sz * k);
      } else {
        if (prev < B.scaffold) {
          this.show(v, v.buildStage);
          rn.scale.setScalar(0.01);
          this.onRise?.(v);
        }
        const k = Math.min(1, (v.buildT - B.scaffold) / B.rise);
        const e = k >= 1 ? 1 : Math.max(0.01, easeOutBack(k));
        rn.scale.set(Math.min(1.04, 0.6 + 0.4 * e), e, Math.min(1.04, 0.6 + 0.4 * e));
        const sk = Math.max(0.01, 1 - k * 1.6);
        this.scaffold.scale.set(ud.sx * (1 + k * 0.08), ud.sy * sk, ud.sz * (1 + k * 0.08));
        if (k >= 1) this.finishBuild(v);
      }
    }
  }

  /** Every mesh incl. hidden stages (GPU warm-up). */
  get object(): THREE.Object3D { return this.group; }
}
