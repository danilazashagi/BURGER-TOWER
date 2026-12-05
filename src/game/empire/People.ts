// Empire people (visual only; positions come from EmpireSim): customers and workers. people.glb skinned figures
// (SkeletonUtils clones sharing geometry + material, scaled to EMPIRE_VIEW.peopleScale) or rigid placeholder
// figures until it arrives. One actor per sim customer slot (fixed look per slot) and one worker per big business.
// Clips: walk (time scale from the ground speed, capped), idle / w_idle, cheer once after paying; workers use
// `w_carry_walk` / `w_carry_idle` when people.glb has them, else walk / w_idle.

import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { EMPIRE_VIEW } from '../../config/empireScene';
import type { BizId } from '../../config/empire';
import { PHASE, type EmpireSim, type SimCustomer, type SimWorker } from '../../meta/EmpireSim';
import { BIZ_IDS } from '../../meta/EmpireState';
import type { GltfLite } from '../../render/Assets';
import { Actor } from '../../render/FinishProps';
import { merge, paint } from '../../render/geo';

const SHIRTS = ['#3a7bd5', '#8ccf3a', '#ff8a3d', '#b26bd6', '#24b3a8', '#f25c78'];

function plainTracks(clips: THREE.AnimationClip[]): void {
  for (const c of clips) for (const t of c.tracks) {
    const dot = t.name.indexOf('.');
    if (dot > 0) t.name = t.name.slice(0, dot).replace(/_\d+$/, '') + t.name.slice(dot);
  }
}

interface Figure {
  root: THREE.Group;
  body: THREE.Object3D | null;
  actor: Actor | null;
  /** people.glb `<id>_carry` (child of the chest): centre of the bottom carried box (bought item / worker load). */
  carry: THREE.Object3D | null;
  clip: string;
  yaw: number;
  bob: number;
  /** Seconds left of a one-shot (cheer) played while standing. */
  shot: number;
  wasPaid: boolean;
  wasOn: boolean;
}

const tmpV = new THREE.Vector3();

export class PeopleView {
  readonly group = new THREE.Group();
  source: 'glb' | 'placeholder' = 'placeholder';
  private cust = new Map<BizId, Figure[]>();
  private work = new Map<BizId, Figure>();
  private phGeo: THREE.BufferGeometry[] = [];
  private phWorker: THREE.BufferGeometry;
  private phMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  /** u/s of the walk clip at timeScale 1 at our scale. */
  private walkRef = 0.79 * EMPIRE_VIEW.peopleScale;
  private hasCarryWalk = false;

  constructor(sim: EmpireSim) {
    this.group.name = 'people';
    for (const c of SHIRTS) this.phGeo.push(this.figureGeo(c, '#2b3a67', null));
    this.phWorker = this.figureGeo('#e5322b', '#2b2b2b', '#ffc928');
    BIZ_IDS.forEach((id, bi) => {
      const list: Figure[] = [];
      sim.rt[id].cust.forEach((_, i) => list.push(this.figure(new THREE.Mesh(this.phGeo[(bi * 3 + i) % this.phGeo.length], this.phMat))));
      this.cust.set(id, list);
      if (sim.rt[id].big) this.work.set(id, this.figure(new THREE.Mesh(this.phWorker, this.phMat)));
    });
  }

  private figureGeo(shirt: string, legs: string, cap: string | null): THREE.BufferGeometry {
    const s = 0.92;
    const parts = [
      paint(new THREE.BoxGeometry(0.36 * s, 0.62 * s, 0.24 * s).translate(0, 0.31 * s, 0), legs),
      paint(new THREE.CylinderGeometry(0.25 * s, 0.29 * s, 0.6 * s, 10).translate(0, 0.9 * s, 0), shirt),
      paint(new THREE.SphereGeometry(0.26 * s, 12, 10).translate(0, 1.4 * s, 0), '#f1c9a5'),
    ];
    if (cap) parts.push(paint(new THREE.CylinderGeometry(0.27 * s, 0.27 * s, 0.12 * s, 12).translate(0, 1.6 * s, 0), cap));
    return merge(parts);
  }

  private figure(body: THREE.Object3D): Figure {
    const root = new THREE.Group();
    root.visible = false;
    body.castShadow = true;
    root.add(body);
    this.group.add(root);
    return { root, body, actor: null, carry: null, clip: '', yaw: Math.PI, bob: Math.random() * 6, shot: 0, wasPaid: false, wasOn: false };
  }

  /** people.glb: customers cycle EMPIRE_VIEW.customerIds per slot, workers use EMPIRE_VIEW.workerId. */
  applyGlb(people: GltfLite): boolean {
    if (this.source === 'glb') return false;
    plainTracks(people.animations);
    const ids = EMPIRE_VIEW.customerIds.filter((n) => people.scene.getObjectByName(n));
    const wsrc = people.scene.getObjectByName(EMPIRE_VIEW.workerId) ?? people.scene.getObjectByName(ids[0] ?? '');
    if (!ids.length || !wsrc) return false;
    const ws = Number((people.scene.userData as { walkSpeed?: number }).walkSpeed);
    this.walkRef = (ws > 0 ? ws : 0.79) * EMPIRE_VIEW.peopleScale;
    this.hasCarryWalk = people.animations.some((c) => c.name === 'w_carry_walk');
    const swap = (f: Figure, src: THREE.Object3D) => {
      const obj = cloneSkinned(src);
      obj.position.set(0, 0, 0);
      obj.rotation.set(0, 0, 0);
      obj.scale.setScalar(src.scale.y * EMPIRE_VIEW.peopleScale); // the wrapper scale is height variety: multiply
      obj.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
        if ((o as THREE.Bone).isBone) o.name = o.name.replace(/_\d+$/, '');
      });
      if (f.body) f.root.remove(f.body);
      f.body = obj;
      f.root.add(obj);
      f.actor = new Actor(obj, people.animations, true);
      f.carry = obj.getObjectByName(`${src.name}_carry`) ?? null;
      f.clip = '';
    };
    let k = 0;
    BIZ_IDS.forEach((id, bi) => {
      for (const f of this.cust.get(id)!) swap(f, people.scene.getObjectByName(ids[(bi * 3 + k++) % ids.length])!);
      const w = this.work.get(id);
      if (w) swap(w, wsrc);
    });
    this.source = 'glb';
    return true;
  }

  /** Clears one-shots (open / close). */
  reset(): void {
    for (const list of this.cust.values()) for (const f of list) { f.shot = 0; f.wasPaid = false; f.wasOn = false; f.root.visible = false; }
  }

  /** Customer `ci` of a business just paid: a short cheer if it stands still (it walks off at once otherwise). */
  paid(id: BizId, ci: number): void {
    const f = this.cust.get(id)?.[ci];
    if (f) f.shot = 0.35;
  }

  /**
   * Syncs every figure to the sim (positions, yaw eased, clip by speed). `item` / `load` receive the world centre
   * of the bottom carried box of a customer who bought (one item) / a worker carrying (its load).
   */
  update(dt: number, sim: EmpireSim, item: (id: BizId, x: number, y: number, z: number, yaw: number) => void, load: (id: BizId, x: number, y: number, z: number, yaw: number) => void): void {
    const k = 1 - Math.exp(-dt / 0.08);
    for (const id of BIZ_IDS) {
      const owned = sim.state.biz[id].owned;
      const list = this.cust.get(id)!;
      const cs = sim.rt[id].cust;
      for (let i = 0; i < list.length; i++) {
        const f = list[i], c = cs[i];
        const on = owned && c.phase !== PHASE.off;
        f.root.visible = on;
        if (!on) { f.wasOn = false; continue; }
        this.place(f, c, dt, k, !f.wasOn);
        f.wasOn = true;
        const moving = c.speed > 0.05;
        if (f.shot > 0) f.shot -= dt;
        this.clip(f, moving ? 'walk' : 'idle', c.speed, dt);
        if (c.paid && c.phase === PHASE.leave) {
          this.carryPos(f, tmpV);
          item(id, tmpV.x, tmpV.y, tmpV.z, f.yaw);
        }
      }
      const w = this.work.get(id);
      if (!w) continue;
      const sw = sim.rt[id].worker;
      const on = owned && sw.on;
      w.root.visible = on;
      if (!on) { w.wasOn = false; continue; }
      this.place(w, sw, dt, k, !w.wasOn);
      w.wasOn = true;
      const carry = sim.state.biz[id].workerCarry > 0;
      const moving = sw.speed > 0.05;
      const name = moving ? (carry && this.hasCarryWalk ? 'w_carry_walk' : 'walk') : carry && this.hasCarryWalk ? 'w_carry_idle' : 'w_idle';
      this.clip(w, name, sw.speed, dt);
      if (carry) {
        this.carryPos(w, tmpV);
        load(id, tmpV.x, tmpV.y, tmpV.z, w.yaw);
      }
    }
  }

  private place(f: Figure, c: SimCustomer | SimWorker, dt: number, k: number, snap: boolean): void {
    if (snap) f.yaw = c.yaw;
    let d = c.yaw - f.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    f.yaw += d * k;
    f.root.position.set(c.x, 0, c.z);
    f.root.rotation.y = f.yaw;
    if (!f.actor && f.body) {
      // placeholder: a walking bob
      f.bob += dt * (c.speed > 0.05 ? 11 : 2);
      f.body.position.y = c.speed > 0.05 ? Math.abs(Math.sin(f.bob)) * 0.08 : 0;
      f.body.rotation.z = c.speed > 0.05 ? Math.sin(f.bob) * 0.05 : 0;
    }
  }

  private clip(f: Figure, name: string, speed: number, dt: number): void {
    const a = f.actor;
    if (!a) return;
    if (name === 'idle' && f.shot > 0 && a.has('cheer')) name = 'cheer';
    const ts = name.includes('walk') ? Math.max(0.6, Math.min(EMPIRE_VIEW.walkTimeScaleMax, speed / this.walkRef)) : 1;
    if (f.clip !== name) { a.play(name, false, 0.18, ts); f.clip = name; }
    else a.setTimeScale(ts);
    a.mixer.update(dt);
  }

  /** World centre of the bottom carried box (the `_carry` anchor, else a fixed point in front of the chest). */
  private carryPos(f: Figure, out: THREE.Vector3): THREE.Vector3 {
    if (f.carry) { f.root.updateMatrixWorld(true); return f.carry.getWorldPosition(out); }
    return out.set(Math.sin(f.yaw) * 0.3, 0.85, Math.cos(f.yaw) * 0.3).add(f.root.position);
  }

  /** Every skinned / placeholder mesh (warm-up). */
  count(): number { let n = 0; for (const l of this.cust.values()) n += l.length; return n + this.work.size; }
}
