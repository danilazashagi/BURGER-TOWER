// Burger Town player character. Model priority: player.glb (the dedicated rigged character, clips idle / walk /
// run / cheer / wave / pay) → people.glb `customer_a` scaled to 1.75 m (stand-in, clips idle / walk / cheer / pay)
// → a procedural rigid figure with a bob. Locomotion is done by the controller; this only animates.

import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { TOWN } from '../../config/town';
import type { GltfLite } from '../../render/Assets';
import { Actor } from '../../render/FinishProps';
import { merge, paint } from '../../render/geo';

export type PlayerSource = 'player' | 'people' | 'placeholder';

/** Strips GLTFLoader's de-duplication suffixes (`hips_3`) from clip track node names (idempotent). */
function plainTracks(clips: THREE.AnimationClip[]): void {
  for (const c of clips) for (const t of c.tracks) {
    const dot = t.name.indexOf('.');
    if (dot > 0) t.name = t.name.slice(0, dot).replace(/_\d+$/, '') + t.name.slice(dot);
  }
}

export class Player {
  readonly root = new THREE.Group();
  source: PlayerSource = 'placeholder';
  private actor: Actor | null = null;
  private body: THREE.Object3D | null = null;
  /** m/s the walk / run clips cover at timeScale 1. */
  private walkRef = 1.3;
  private runRef = 4.5;
  private hasRun = false;
  private hasWave = false;
  private hasPay = false;
  private cheerT = 0;
  private bobT = 0;
  private mode: 'idle' | 'walk' | 'run' | 'cheer' | 'pay' | 'wave' = 'idle';

  constructor() {
    this.root.name = 'player';
    this.placeholder();
  }

  private placeholder(): void {
    const g = merge([
      paint(new THREE.BoxGeometry(0.46, 0.75, 0.28).translate(0, 0.38, 0), '#2b3a67'),
      paint(new THREE.CylinderGeometry(0.3, 0.34, 0.72, 10).translate(0, 1.08, 0), '#e5322b'),
      paint(new THREE.BoxGeometry(0.34, 0.3, 0.05).translate(0, 1.1, 0.31), '#ffd23f'),
      paint(new THREE.SphereGeometry(0.3, 12, 10).translate(0, 1.62, 0), '#f1c9a5'),
      paint(new THREE.SphereGeometry(0.31, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.66, 0), '#e5322b'),
      paint(new THREE.BoxGeometry(0.5, 0.06, 0.3).translate(0, 1.7, 0.25), '#e5322b'),
    ]);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
    m.castShadow = true;
    this.setBody(m, null, 'placeholder');
  }

  private setBody(obj: THREE.Object3D, actor: Actor | null, src: PlayerSource): void {
    if (this.body) this.root.remove(this.body);
    this.body = obj;
    this.actor = actor;
    this.source = src;
    this.root.add(obj);
    this.mode = 'idle';
    actor?.play('idle', false, 0);
  }

  /** player.glb (preferred) or people.glb customer_a. Returns true if the model changed. */
  applyGlb(player: GltfLite | null, people: GltfLite | null): boolean {
    if (player && this.source !== 'player') {
      const src = player.scene.getObjectByName('player') ?? player.scene.children.find((o) => o.getObjectByProperty('isSkinnedMesh', true));
      if (src) {
        plainTracks(player.animations);
        const obj = this.cloneRig(src, player.animations);
        const s = this.fitScale(obj, 1);
        obj.scale.multiplyScalar(s);
        const a = new Actor(obj, player.animations, true);
        const ud = player.scene.userData as { walkSpeed?: number; runSpeed?: number };
        this.walkRef = (Number(ud.walkSpeed) > 0 ? Number(ud.walkSpeed) : 1.4) * s;
        this.runRef = (Number(ud.runSpeed) > 0 ? Number(ud.runSpeed) : 4.6) * s;
        this.hasRun = a.has('run');
        this.hasWave = a.has('wave');
        this.hasPay = a.has('pay');
        this.setBody(obj, a, 'player');
        return true;
      }
    }
    if (people && this.source === 'placeholder') {
      const src = people.scene.getObjectByName('customer_a');
      if (src) {
        plainTracks(people.animations);
        const obj = this.cloneRig(src, people.animations);
        const s = this.fitScale(obj, src.scale.y);
        obj.scale.setScalar(src.scale.y * s);
        const a = new Actor(obj, people.animations, true);
        const ws = Number(people.scene.userData.walkSpeed);
        this.walkRef = (ws > 0 ? ws : 0.79) * src.scale.y * s;
        this.runRef = this.walkRef * 2.6;
        this.hasRun = false;
        this.hasWave = false;
        this.hasPay = a.has('pay');
        this.setBody(obj, a, 'people');
        return true;
      }
    }
    return false;
  }

  private cloneRig(src: THREE.Object3D, clips: THREE.AnimationClip[]): THREE.Object3D {
    const obj = cloneSkinned(src);
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    const targets = new Set<string>();
    for (const c of clips) for (const t of c.tracks) targets.add(THREE.PropertyBinding.parseTrackName(t.name).nodeName);
    obj.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
      if (!(o as THREE.Bone).isBone) return;
      const base = o.name.replace(/_\d+$/, '');
      if (base !== o.name && targets.has(base)) o.name = base;
    });
    return obj;
  }

  /** Scale that makes the model TOWN.player.height tall (measured from its bind-pose bounds). */
  private fitScale(obj: THREE.Object3D, current: number): number {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.update(); });
    const box = new THREE.Box3().setFromObject(obj, true);
    const h = box.isEmpty() ? 0 : box.max.y - box.min.y;
    return h > 0.2 ? TOWN.player.height / h : TOWN.player.height / (2.38 * current);
  }

  /** A short cheer (purchase). */
  cheer(): void {
    this.cheerT = this.actor?.has('cheer') ? Math.max(0.6, this.actor.duration('cheer')) : 0.8;
    this.mode = 'cheer';
    this.actor?.play('cheer', true, 0.1);
  }

  get isCheering(): boolean { return this.cheerT > 0; }

  /**
   * Picks the clip from the ground speed (m/s). `paying` = standing on a draining pad, `waving` = on the Play stop.
   */
  update(dt: number, speed: number, paying: boolean, waving: boolean): void {
    this.bobT += dt * (3 + speed * 1.6);
    if (this.cheerT > 0) {
      this.cheerT -= dt;
      if (speed > 0.6) this.cheerT = 0;
    }
    if (this.cheerT <= 0) {
      const want = speed > 3.4 ? 'run' : speed > 0.25 ? 'walk' : paying && this.hasPay ? 'pay' : waving && this.hasWave ? 'wave' : 'idle';
      const a = this.actor;
      if (a) {
        if (want === 'run' && this.hasRun) {
          if (this.mode !== 'run') a.play('run', false, 0.15);
          a.setTimeScale(Math.max(0.6, Math.min(1.8, speed / this.runRef)));
        } else if (want === 'run' || want === 'walk') {
          if (this.mode !== 'walk' && !(this.mode === 'run' && !this.hasRun)) a.play('walk', false, 0.15);
          a.setTimeScale(Math.max(0.7, Math.min(this.hasRun ? 2 : 3.2, speed / this.walkRef)));
        } else if (this.mode !== want) a.play(want, false, 0.2);
      }
      this.mode = want;
    }
    this.actor?.mixer.update(dt);
    if (!this.actor && this.body) {
      // procedural bob for the rigid placeholder
      const moving = speed > 0.25;
      this.body.position.y = moving ? Math.abs(Math.sin(this.bobT)) * 0.12 : this.cheerT > 0 ? Math.abs(Math.sin(this.cheerT * 12)) * 0.25 : 0;
      this.body.rotation.z = moving ? Math.sin(this.bobT) * 0.06 : 0;
    }
  }
}
