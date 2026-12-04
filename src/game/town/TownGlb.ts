// town.glb (TA contract v2, scratchpad town/CONTRACT.md): parses the map into what TownScene needs: chunk
// ground / water / static meshes (static with a lite LOD), instanced props from `d<n>_props` placements, district
// fences (merged mesh while locked; folding instanced segments for the opening moment), colliders, raised
// blocks, gameplay markers (pads, Play stop, spawn, district gates, walk paths, queue spots, crosswalks).
// Everything is built once at load; nothing here allocates per frame.

import * as THREE from 'three';
import type { BusinessId } from '../../config/economy';
import { BUSINESSES } from '../../config/economy';
import { DISTRICTS, type DistrictId } from '../../config/town';
import { INSTANCED_DEPTH } from '../../render/geo';
import type { Rect } from './Ground';
import { Occluder, PropCuller } from './TownView';

export interface PathSpec { pts: Float32Array; loop: boolean; speed: number; district: DistrictId | null }
export interface QueueSpot { biz: BusinessId; k: number; x: number; y: number; z: number; yaw: number; fromStage: number }
export interface ChunkLod { x0: number; z0: number; x1: number; z1: number; full: THREE.Object3D | null; lite: THREE.Object3D | null }

/** Fence API shared by the procedural fences (Ground) and the GLB fences. */
export interface FenceApi {
  setLocked(locked: (id: DistrictId) => boolean): void;
  fold(id: DistrictId): void;
  finish(): void;
  signPos(id: DistrictId, out: THREE.Vector3): boolean;
  update(dt: number, dur: number): void;
  readonly folding: boolean;
  readonly object: THREE.Object3D;
}

export interface TownGlbData {
  group: THREE.Group;
  colliders: Rect[];
  water: Rect[];
  bridges: Rect[];
  blocks: Rect[];
  blockTop: number;
  pads: Map<BusinessId, { x: number; z: number }>;
  playStop: { x: number; z: number } | null;
  spawn: { x: number; z: number } | null;
  walks: PathSpec[];
  queues: QueueSpot[];
  /** x of the zebra crossings over Main Street. */
  crossX: number[];
  fences: GlbFences;
  chunks: ChunkLod[];
  /** Prop roots by name (prop_ped_*, prop_car_*, prop_scaffold, …). */
  templates: Map<string, THREE.Object3D>;
  /** `d<n>_props` instances, culled to the view window. */
  culler: PropCuller;
  /** Occluders faded between the camera and the player (`d<n>_arch`). */
  occluders: Occluder[];
}

const tmpM = new THREE.Matrix4();
const tmpM2 = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);

const DISTRICT_OF = (n: number): DistrictId | null => (n >= 1 && n <= DISTRICTS.length ? DISTRICTS[n - 1].id : null);
const rects = (v: unknown): Rect[] => (Array.isArray(v) ? v.filter((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)).map((r) => [r[0], r[1], r[2], r[3]] as Rect) : []);

/** Instanced copies need their own material (a material is never shared between InstancedMesh and Mesh). */
class InstMats {
  private map = new Map<THREE.Material, THREE.Material>();
  get(m: THREE.Material): THREE.Material {
    let c = this.map.get(m);
    if (!c) { c = m.clone(); this.map.set(m, c); }
    return c;
  }
}

/** One InstancedMesh per mesh primitive of a prop template, filled from world placements. */
function instanceProp(tpl: THREE.Object3D, mats: InstMats, placements: number[], parent: THREE.Object3D, shadow: boolean, out?: THREE.InstancedMesh[]): number {
  tpl.updateWorldMatrix(true, true);
  const inv = tmpM2.copy(tpl.matrixWorld).invert();
  const n = placements.length / 5;
  let calls = 0;
  tpl.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const local = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const glow = /glow/.test(m.material.name);
    const im = new THREE.InstancedMesh(m.geometry, mats.get(m.material), n);
    for (let i = 0; i < n; i++) {
      const p = i * 5;
      tmpQ.setFromAxisAngle(UP, placements[p + 3] * Math.PI / 180);
      tmpM.compose(tmpV.set(placements[p], placements[p + 1], placements[p + 2]), tmpQ, tmpS.setScalar(placements[p + 4] || 1));
      im.setMatrixAt(i, tmpM.multiply(local));
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = shadow && !glow;
    im.receiveShadow = !glow;
    im.customDepthMaterial = INSTANCED_DEPTH;
    im.name = `inst_${tpl.name}`;
    parent.add(im);
    out?.push(im);
    calls++;
  });
  return calls;
}

interface FenceSeg { kind: string; base: THREE.Matrix4; delay: number }
interface FenceSet { district: DistrictId; merged: THREE.Object3D | null; segs: FenceSeg[]; sign: THREE.Vector3; t: number; state: 'up' | 'folding' | 'down' }

/** GLB fences: the merged `d<n>_fence` while locked; on opening, segments fold outward as instances. */
export class GlbFences implements FenceApi {
  readonly object = new THREE.Group();
  private sets: FenceSet[] = [];
  private inst = new Map<string, THREE.InstancedMesh[]>();
  private dirty = false;

  constructor(root: THREE.Object3D, templates: Map<string, THREE.Object3D>, mats: InstMats) {
    this.object.name = 'fences_glb';
    const counts = new Map<string, number>();
    for (let n = 2; n <= DISTRICTS.length; n++) {
      const id = DISTRICT_OF(n)!;
      const merged = root.getObjectByName(`d${n}_fence`) ?? null;
      const set: FenceSet = { district: id, merged: null, segs: [], sign: new THREE.Vector3(), t: 0, state: 'up' };
      const signNode = root.getObjectByName(`d${n}_fence_sign`) ?? root.getObjectByName(`district_${n}_gate`);
      signNode?.getWorldPosition(set.sign);
      if (merged) {
        merged.updateWorldMatrix(true, true);
        merged.traverse((o) => {
          if (!/_fence_seg_/.test(o.name)) return;
          const kind = String(o.userData?.kind ?? 'prop_barrier');
          if (!templates.has(kind)) return;
          o.getWorldPosition(tmpV);
          set.segs.push({ kind, base: o.matrixWorld.clone(), delay: Math.min(0.6, tmpV.distanceTo(set.sign) * 0.02) });
          counts.set(kind, (counts.get(kind) ?? 0) + 1);
        });
        const c = merged.clone(true);
        c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.object.add(c);
        set.merged = c;
      }
      this.sets.push(set);
    }
    for (const [kind, cap] of counts) {
      const tpl = templates.get(kind)!;
      tpl.updateWorldMatrix(true, true);
      const list: THREE.InstancedMesh[] = [];
      tpl.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        const im = new THREE.InstancedMesh(m.geometry, mats.get(m.material), cap);
        im.userData.local = m.matrixWorld.clone();
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.castShadow = true;
        im.customDepthMaterial = INSTANCED_DEPTH;
        im.frustumCulled = false;
        im.count = 0;
        im.visible = false;
        this.object.add(im);
        list.push(im);
      });
      this.inst.set(kind, list);
    }
  }

  setLocked(locked: (id: DistrictId) => boolean): void {
    for (const s of this.sets) {
      if (locked(s.district)) { s.state = 'up'; s.t = 0; } else if (s.state === 'up') s.state = 'down';
      if (s.merged) s.merged.visible = s.state === 'up';
    }
    this.dirty = true;
  }

  fold(id: DistrictId): void {
    const s = this.sets.find((x) => x.district === id);
    if (!s) return;
    s.state = 'folding'; s.t = 0;
    if (s.merged) s.merged.visible = false;
    this.dirty = true;
  }

  finish(): void { for (const s of this.sets) if (s.state === 'folding') s.state = 'down'; this.dirty = true; }

  signPos(id: DistrictId, out: THREE.Vector3): boolean {
    const s = this.sets.find((x) => x.district === id);
    if (!s) return false;
    out.copy(s.sign);
    return true;
  }

  get folding(): boolean { for (const s of this.sets) if (s.state === 'folding') return true; return false; }

  update(dt: number, dur: number): void {
    let any = false;
    for (const s of this.sets) if (s.state === 'folding') { any = true; s.t += dt; if (s.t >= dur) { s.state = 'down'; this.dirty = true; } }
    if (!any && !this.dirty) return;
    this.dirty = false;
    for (const list of this.inst.values()) for (const im of list) im.count = 0;
    for (const s of this.sets) {
      if (s.state !== 'folding') continue;
      for (const g of s.segs) {
        const k = Math.max(0, Math.min(1, (s.t - g.delay) / Math.max(0.2, dur - 0.7)));
        const e = k * k * (3 - 2 * k);
        // a positive rotation about local +x tips the barrier outward (contract)
        tmpQ.setFromAxisAngle(AXIS_X, e * Math.PI / 2);
        tmpM.compose(tmpV.set(0, -e * 0.25, 0), tmpQ, tmpS.setScalar(1 - e * 0.3));
        tmpM.premultiply(g.base);
        for (const im of this.inst.get(g.kind)!) im.setMatrixAt(im.count++, tmpM2.multiplyMatrices(tmpM, im.userData.local as THREE.Matrix4));
      }
    }
    for (const list of this.inst.values()) for (const im of list) { im.visible = im.count > 0; if (im.count) im.instanceMatrix.needsUpdate = true; }
  }
}

/** Parses town.glb. Returns null if the file does not follow the contract (no `d1_ground`). */
export function parseTownGlb(root: THREE.Object3D): TownGlbData | null {
  if (!root.getObjectByName('d1_ground')) return null;
  root.updateMatrixWorld(true);
  const group = new THREE.Group();
  group.name = 'town_glb';
  const mats = new InstMats();
  const templates = new Map<string, THREE.Object3D>();
  for (const c of root.children) if (c.name.startsWith('prop_')) templates.set(c.name, c);
  const colliders: Rect[] = [];
  const chunks: ChunkLod[] = [];
  const placements = new Map<string, number[]>();
  for (let n = 0; n <= DISTRICTS.length; n++) {
    const add = (name: string, cast: boolean): THREE.Object3D | null => {
      const node = root.getObjectByName(name);
      if (!node) return null;
      const c = node.clone(true);
      c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = cast; o.receiveShadow = true; } });
      group.add(c);
      return c;
    };
    add(`d${n}_ground`, false);
    add(`d${n}_water`, false);
    const full = add(`d${n}_static`, true);
    const lite = add(`d${n}_static_lite`, true);
    if (lite) lite.visible = false;
    const st = root.getObjectByName(`d${n}_static`);
    colliders.push(...rects(st?.userData?.colliders));
    const r = (root.getObjectByName(`d${n}_ground`)?.userData?.rect ?? st?.userData?.rect) as number[] | undefined;
    const rect = Array.isArray(r) && r.length === 4 ? r : n === 0 ? [-60, -60, 60, 40] : DISTRICTS[n - 1].rect;
    chunks.push({ x0: rect[0], z0: rect[1], x1: rect[2], z1: rect[3], full, lite });
    const inst = root.getObjectByName(`d${n}_props`)?.userData?.instances as Record<string, number[]> | undefined;
    if (inst) for (const k of Object.keys(inst)) {
      const a = inst[k];
      if (!Array.isArray(a) || a.length % 5 !== 0 || !templates.has(k)) continue;
      const list = placements.get(k) ?? [];
      for (const v of a) list.push(Number(v) || 0);
      placements.set(k, list);
    }
  }
  const culler = new PropCuller();
  const box = new THREE.Box3();
  for (const [k, list] of placements) {
    const tpl = templates.get(k)!;
    const ims: THREE.InstancedMesh[] = [];
    instanceProp(tpl, mats, list, group, !/flowerbed|hedge|cone/.test(k), ims);
    box.setFromObject(tpl);
    const radius = box.isEmpty() ? 2 : Math.max(Math.abs(box.min.x - tpl.position.x), Math.abs(box.max.x - tpl.position.x), Math.abs(box.min.z - tpl.position.z), Math.abs(box.max.z - tpl.position.z)) + box.max.y * 0.5;
    if (ims.length) culler.add(ims, list, radius);
  }
  const occluders: Occluder[] = [];
  for (let n = 0; n <= DISTRICTS.length; n++) {
    // a child of the static chunk is already cloned with it; a root-level node is cloned here
    let c = group.getObjectByName(`d${n}_arch`) ?? null;
    if (!c) {
      const node = root.getObjectByName(`d${n}_arch`);
      if (!node) continue;
      c = node.clone(true);
      node.getWorldPosition(c.position);
      node.getWorldQuaternion(c.quaternion);
      node.getWorldScale(c.scale);
      c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      group.add(c);
    }
    colliders.push(...rects((root.getObjectByName(`d${n}_arch`) ?? c).userData?.colliders));
    occluders.push(new Occluder(c));
  }

  // markers
  const markers = root.getObjectByName('markers');
  const mu = (markers?.userData ?? {}) as { blocks?: unknown; water?: unknown; bridges?: unknown; blockTop?: number };
  const pads = new Map<BusinessId, { x: number; z: number }>();
  const padPlacements: number[] = [];
  for (const b of BUSINESSES) {
    const e = root.getObjectByName(`pad_${b.id}`);
    if (!e) continue;
    e.getWorldPosition(tmpV);
    pads.set(b.id, { x: tmpV.x, z: tmpV.z });
    padPlacements.push(tmpV.x, tmpV.y, tmpV.z, 0, 1);
  }
  if (padPlacements.length && templates.has('prop_pad')) instanceProp(templates.get('prop_pad')!, mats, padPlacements, group, false);
  const pos = (name: string): { x: number; z: number } | null => {
    const e = root.getObjectByName(name);
    if (!e) return null;
    e.getWorldPosition(tmpV);
    return { x: tmpV.x, z: tmpV.z };
  };
  const playStop = pos('play_stop');
  if (playStop && templates.has('prop_playstop')) {
    const e = root.getObjectByName('play_stop')!;
    e.getWorldPosition(tmpV);
    instanceProp(templates.get('prop_playstop')!, mats, [tmpV.x, tmpV.y, tmpV.z, 0, 1], group, false);
  }
  const walks: PathSpec[] = [];
  const queues: QueueSpot[] = [];
  const crossX: number[] = [];
  root.traverse((o) => {
    const u = o.userData as { points?: number[]; loop?: boolean; speed?: number; district?: number; fromStage?: number; business?: string; axis?: string };
    if (o.name.startsWith('walk_path_') && Array.isArray(u.points) && u.points.length >= 6) {
      walks.push({ pts: new Float32Array(u.points.map(Number)), loop: !!u.loop, speed: Number(u.speed) || 1.2, district: DISTRICT_OF(Number(u.district) || 0) });
    } else if (/^queue_[A-Za-z]+_\d+$/.test(o.name)) {
      const [, biz, k] = o.name.split('_');
      if (!BUSINESSES.some((b) => b.id === biz)) return;
      o.getWorldPosition(tmpV);
      o.getWorldQuaternion(tmpQ);
      const e = new THREE.Euler().setFromQuaternion(tmpQ, 'YXZ');
      queues.push({ biz: biz as BusinessId, k: Number(k), x: tmpV.x, y: tmpV.y, z: tmpV.z, yaw: e.y, fromStage: Number(u.fromStage) || 1 });
    } else if (o.name.startsWith('crosswalk_') && u.axis === 'z') {
      o.getWorldPosition(tmpV);
      crossX.push(tmpV.x);
    }
  });
  queues.sort((a, b) => (a.biz < b.biz ? -1 : a.biz > b.biz ? 1 : a.k - b.k));
  crossX.sort((a, b) => a - b);
  const fences = new GlbFences(root, templates, mats);
  group.add(fences.object);
  return {
    group, colliders, water: rects(mu.water), bridges: rects(mu.bridges), blocks: rects(mu.blocks), blockTop: Number(mu.blockTop) || 0.12,
    pads, playStop, spawn: pos('spawn_default'), walks, queues, crossX, fences, chunks, templates, culler, occluders,
  };
}

/**
 * Full static detail for chunks that reach the near part of the view (world rect [x0, z0, x1, z1]); chunks only
 * seen at the far edge, or only by the shadow pass, use `d<n>_static_lite`.
 */
export function updateChunkLod(chunks: readonly ChunkLod[], x0: number, nearZ: number, x1: number, z1: number): void {
  for (const c of chunks) {
    if (!c.full || !c.lite) continue;
    const near = c.x1 > x0 && c.x0 < x1 && c.z1 > nearZ && c.z0 < z1;
    c.full.visible = near;
    c.lite.visible = !near;
  }
}
