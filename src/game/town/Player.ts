// Burger Town player character. Model priority: player.glb (the bellhop, clips idle / walk / run / cheer, authored
// at 1.70 m and used at its own scale) → people.glb `customer_a` scaled to 1.75 m (stand-in, clips idle / walk /
// cheer / pay) → a procedural rigid figure with a bob. Locomotion is done by the controller; this only animates.
// player.glb locomotion = one blend (`Loco`): idle / walk / run weights eased toward targets from the ground speed
// (time constant TOWN.player.anim.blendTau ≈ 0.2 s crossfade), walk ↔ run blended around TOWN.player.anim.runAt
// with ONE shared stride phase, advanced by distance / blended stride length, so a pure walk or run plays at exactly
// speed / clip speed (no foot sliding at any speed) and the walk↔run blend never mixes opposite feet.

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

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * player.glb locomotion: idle / walk / run actions always playing, weights eased (exponential, frame-rate
 * independent) toward targets from the ground speed; walk and run share one normalized stride phase (both clips
 * start at the same foot contact) that advances by distance / blended stride length. Their `time` is set from that
 * phase each frame (timeScale 0), so at a pure walk or run the clip runs at exactly speed / clip speed. A one-shot
 * (cheer) fades in over the blend and back out at its end. Allocation-free per frame.
 */
class Loco {
  readonly mixer: THREE.AnimationMixer;
  private idle: THREE.AnimationAction;
  private walk: THREE.AnimationAction;
  private run: THREE.AnimationAction | null;
  /** Carry set (player.glb carry_idle / carry_walk / carry_run: same legs, timing and phase as the plain set). */
  private cIdle: THREE.AnimationAction | null;
  private cWalk: THREE.AnimationAction | null;
  private cRun: THREE.AnimationAction | null;
  /** Carry blend weight (0 = plain set, 1 = carry set), eased like the locomotion weights. */
  private wCarry = 0;
  carrying = false;
  private shot: THREE.AnimationAction | null = null;
  private wIdle = 1;
  private wWalk = 0;
  private wRun = 0;
  private wShot = 0;
  private shotLeft = 0;
  private shotFade: number = TOWN.player.anim.shotFade;
  private phase = 0;
  /** Metres covered by one walk / run cycle (clip duration × clip speed). */
  private walkStride: number;
  private runStride: number;
  private actions = new Map<string, THREE.AnimationAction>();

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[], walkRef: number, runRef: number) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const c of clips) this.actions.set(c.name.includes('|') ? c.name.slice(c.name.lastIndexOf('|') + 1) : c.name, this.mixer.clipAction(c));
    const loop = (name: string) => {
      const a = this.actions.get(name);
      if (!a) return null;
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.play();
      a.setEffectiveWeight(0);
      return a;
    };
    this.idle = loop('idle')!;
    this.walk = loop('walk') ?? this.idle;
    this.run = loop('run');
    this.cIdle = loop('carry_idle');
    this.cWalk = this.cIdle ? loop('carry_walk') : null;
    this.cRun = this.cIdle ? loop('carry_run') : null;
    this.idle.setEffectiveWeight(1);
    this.walk.timeScale = 0;
    if (this.run) this.run.timeScale = 0;
    if (this.cWalk) this.cWalk.timeScale = 0;
    if (this.cRun) this.cRun.timeScale = 0;
    this.walkStride = Math.max(0.1, this.walk.getClip().duration * walkRef);
    this.runStride = this.run ? Math.max(0.1, this.run.getClip().duration * runRef) : this.walkStride;
  }

  static usable(clips: THREE.AnimationClip[]): boolean {
    const n = new Set(clips.map((c) => c.name));
    return n.has('idle') && n.has('walk');
  }

  has(name: string): boolean { return this.actions.has(name); }

  /** One-shot over the locomotion (cheer). Returns its length (0 if missing). */
  oneShot(name: string, fade: number = TOWN.player.anim.shotFade): number {
    const a = this.actions.get(name);
    if (!a || a === this.idle || a === this.walk || a === this.run || a === this.cIdle || a === this.cWalk || a === this.cRun) return 0;
    if (this.shot && this.shot !== a) this.shot.stop();
    this.shot = a;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.play();
    this.shotLeft = a.getClip().duration;
    this.shotFade = Math.max(0.02, fade);
    return this.shotLeft;
  }

  cancelShot(): void { this.shotLeft = 0; }

  update(dt: number, ground: number): void {
    const A = TOWN.player.anim;
    // a collision push-out or teleport can read as a one-frame speed spike: never let it jump the stride phase
    const speed = Math.min(ground, TOWN.player.speed * 1.1);
    const moving = smooth(A.idleBelow, A.walkAbove, speed);
    const r = this.run ? smooth(A.runFrom, A.runTo, speed) : 0;
    const k = 1 - Math.exp(-dt / A.blendTau);
    this.wIdle += ((1 - moving) - this.wIdle) * k;
    this.wWalk += (moving * (1 - r) - this.wWalk) * k;
    this.wRun += (moving * r - this.wRun) * k;
    // shared stride phase: distance / stride length blended by the run weight actually shown
    const wr = this.wWalk + this.wRun > 1e-4 ? this.wRun / (this.wWalk + this.wRun) : r;
    const stride = this.walkStride + (this.runStride - this.walkStride) * wr;
    this.phase = (this.phase + (speed * dt) / stride) % 1;
    this.walk.time = this.phase * this.walk.getClip().duration;
    if (this.run) this.run.time = this.phase * this.run.getClip().duration;
    if (this.cWalk) this.cWalk.time = this.phase * this.cWalk.getClip().duration;
    if (this.cRun) this.cRun.time = this.phase * this.cRun.getClip().duration;
    this.wCarry += ((this.carrying && this.cIdle ? 1 : 0) - this.wCarry) * k;
    // one-shot: fade in, hold, fade out over its last blend time
    if (this.shot) {
      this.shotLeft -= dt;
      const sf = this.shotFade;
      const want = this.shotLeft > sf ? 1 : Math.max(0, this.shotLeft / sf);
      this.wShot += (want - this.wShot) * (want > this.wShot ? 1 - Math.exp(-dt / (sf * 0.35)) : 1);
      if (this.shotLeft <= 0 && this.wShot <= 1e-3) { this.shot.stop(); this.shot = null; this.wShot = 0; }
    }
    const base = 1 - this.wShot;
    const plain = base * (1 - this.wCarry), carry = base * this.wCarry;
    this.idle.setEffectiveWeight(this.wIdle * plain);
    if (this.walk !== this.idle) this.walk.setEffectiveWeight(this.wWalk * plain);
    this.run?.setEffectiveWeight(this.wRun * plain);
    this.cIdle?.setEffectiveWeight(this.wIdle * carry);
    if (this.cWalk) this.cWalk.setEffectiveWeight(this.wWalk * carry);
    else this.cIdle?.setEffectiveWeight((this.wIdle + this.wWalk) * carry);
    this.cRun?.setEffectiveWeight(this.wRun * carry);
    this.shot?.setEffectiveWeight(this.wShot);
    this.mixer.update(dt);
  }

  /** Dev: current blend state. */
  info(): { idle: number; walk: number; run: number; shot: number; carry: number; phase: number } {
    return { idle: +this.wIdle.toFixed(3), walk: +this.wWalk.toFixed(3), run: +this.wRun.toFixed(3), shot: +this.wShot.toFixed(3), carry: +this.wCarry.toFixed(3), phase: +this.phase.toFixed(3) };
  }
}

export class Player {
  readonly root = new THREE.Group();
  source: PlayerSource = 'placeholder';
  private actor: Actor | null = null;
  private loco: Loco | null = null;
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
  private carrying = false;
  /** Bottom-box centre of a carried stack (player.glb `player_carry` on the chest bone, else a fixed fallback). */
  carryAnchor: THREE.Object3D;
  private fallbackAnchor = new THREE.Object3D();

  constructor() {
    this.root.name = 'player';
    this.fallbackAnchor.name = 'player_carry_fallback';
    this.fallbackAnchor.position.set(0, 1.0, 0.42);
    this.root.add(this.fallbackAnchor);
    this.carryAnchor = this.fallbackAnchor;
    this.placeholder();
  }

  /** Carry pose on/off (player.glb carry clips; the stand-ins keep their normal clips). */
  setCarry(on: boolean): void {
    this.carrying = on;
    if (this.loco) this.loco.carrying = on;
  }

  /** Short knee-dip as a box lands on the stack (player.glb `carry_pickup`, only while standing). */
  pickupKick(speed: number): void {
    if (this.loco && this.carrying && speed < 0.3 && this.cheerT <= 0) this.loco.oneShot('carry_pickup', 0.08);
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

  private setBody(obj: THREE.Object3D, actor: Actor | null, src: PlayerSource, loco: Loco | null = null): void {
    if (this.body) this.root.remove(this.body);
    this.body = obj;
    this.actor = actor;
    this.loco = loco;
    this.source = src;
    this.root.add(obj);
    this.mode = 'idle';
    this.cheerT = 0;
    actor?.play('idle', false, 0);
    this.carryAnchor = obj.getObjectByName('player_carry') ?? this.fallbackAnchor;
    if (loco) loco.carrying = this.carrying;
  }

  /** player.glb (preferred) or people.glb customer_a. Returns true if the model changed. */
  applyGlb(player: GltfLite | null, people: GltfLite | null): boolean {
    if (player && this.source !== 'player') {
      const src = player.scene.getObjectByName('player') ?? player.scene.children.find((o) => o.getObjectByProperty('isSkinnedMesh', true));
      if (src) {
        plainTracks(player.animations);
        const obj = this.cloneRig(src, player.animations);
        const ud = player.scene.userData as { walkSpeed?: number; runSpeed?: number; heightM?: number };
        // the bellhop is authored to scale (1 u = 1 m, heightM); older files without it are fitted to the height
        const s = Number(ud.heightM) > 0 ? 1 : this.fitScale(obj, 1);
        obj.scale.multiplyScalar(s);
        this.walkRef = (Number(ud.walkSpeed) > 0 ? Number(ud.walkSpeed) : 1.4) * s;
        this.runRef = (Number(ud.runSpeed) > 0 ? Number(ud.runSpeed) : 4.6) * s;
        if (Loco.usable(player.animations)) {
          const loco = new Loco(obj, player.animations, this.walkRef, this.runRef);
          this.hasRun = loco.has('run');
          this.hasWave = false;
          this.hasPay = false;
          this.setBody(obj, null, 'player', loco);
          return true;
        }
        const a = new Actor(obj, player.animations, true);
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
    if (this.loco) { this.cheerT = Math.max(0.6, this.loco.oneShot('cheer') || 0.8); this.mode = 'cheer'; return; }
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
      if (speed > 0.6) { this.cheerT = 0; this.loco?.cancelShot(); }
    }
    if (this.loco) {
      this.loco.update(dt, speed);
      this.mode = this.cheerT > 0 ? 'cheer' : speed > TOWN.player.anim.runFrom ? 'run' : speed > TOWN.player.anim.idleBelow ? 'walk' : 'idle';
      return;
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

  /** Dev: animation state (`__game.debugTownInfo`). */
  animInfo(): object {
    return { source: this.source, mode: this.mode, blend: this.loco?.info() ?? null, walkRef: this.walkRef, runRef: this.runRef };
  }
}
