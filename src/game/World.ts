// Level runtime: builds entities from the level config, animates them,
// handles visibility windows and reports collisions to the game.

import * as THREE from 'three';
import type { LevelDef } from '../config/levels';
import type { GateEffect, StationType } from '../config/segments';
import { BALANCE, KITCHEN_HAZARDS as KH } from '../config/balance';
import { FEEL } from '../config/feel';
import { TALL } from '../config/towerMode';
import { variantFor, type CookState, type Kind } from '../config/ingredients';
import type { IngredientRenderer } from '../render/IngredientRenderer';
import { col, type Particles } from '../render/Particles';
import { Props, applyLift, type PropHandles } from '../render/Props';
import { PropsKitchen, type KitchenHandles } from '../render/PropsKitchen';
import type { Materials } from '../render/Materials';
import { collectGeometries, disposeOrphanGeometries } from '../render/geo';
import { drawVariant } from './drawVariant';
import { levelDef } from './LevelComposer';
import { expandLevel, spatulaBand, validateLevel } from './LevelCheck';

export { levelDef, expandLevel, validateLevel };

export interface Pickup { kind: Kind; cook: CookState; x: number; d: number; taken: boolean; phase: number }
interface Base { x: number; d: number; done: boolean; props: PropHandles; kit?: KitchenHandles }
export interface Station extends Base {
  type: StationType; w: number; len: number; active: number;
  /** Dispensers: kind and count to drop. */
  kind?: Kind; n?: number;
  /** Recipe printers: index among the level's printers (picks the featured recipe). */
  kitIndex: number;
}
export interface Gate extends Base { effect: GateEffect; w: number; pair?: Gate; /** Seconds since passed (-1 = not passed). */ flash: number; good: boolean }
export type HazardType = 'knife' | 'hotplate' | 'spoiled' | 'press' | 'spatula' | 'hands' | 'flambe' | 'claw' | 'laser';
export interface Hazard extends Base {
  type: HazardType; w: number; len: number; r: number; phase: number; hitTimer: number;
  // ---- v0.2 timing / motion (see EntitySpec docs in segments.ts)
  period: number; on: number; tele: number; side: -1 | 0 | 1; h: number; range: number; speed: number; dir: 1 | -1;
}
export interface Divider { d: number; len: number; props: PropHandles }

/** Timed hazard phase: 0 = off (safe), 1 = telegraph, 2 = active (dangerous). */
export type CycleState = 0 | 1 | 2;

export interface BuiltLevel {
  def: LevelDef;
  length: number;
  pickups: Pickup[];
  stations: Station[];
  gates: Gate[];
  hazards: Hazard[];
  dividers: Divider[];
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3(1, 1, 1);
const tmpW = new THREE.Vector3();
const SPOIL_COLOR = new THREE.Color(1, 1, 1);
const GATE_FLASH = 0.32;
const C_EMBER = col('#ff9a2a');
const C_EMBER_HOT = col('#ff3a10');
const C_PLATE = col('#ff4a1a');
const C_PLATE_HAZE = col('#ffd2a0');
const C_SMOKE = col('#e8e2dc');
const C_SMOKE_HOT = col('#8a817b');
const C_SPOIL = col('#9ccc3a');
const C_FLAME = col('#ff8a1a');
const C_FLAME_HOT = col('#ffd060');
const C_BBQ_SMOKE = col('#5b4d46');
const C_CYAN = col('#7ff6ff');
const C_LASER = col('#ff6bff');
const frac = (x: number) => ((x % 1) + 1) % 1;
const NO_TIMING = { period: 1, on: 0, tele: 0, side: 0 as const, h: 0, range: 0, speed: 0, dir: 1 as const };
const C_DUST = col('#efe6da');
// Spatula arm angles (rad, rotation.z of the pivot): 0 = horizontal over the belt, PI/2 = straight up
const SP_UP = 1.78;      // raised: up and slightly back (away from the belt)
const SP_WIND = 2.12;    // telegraph wind-up: lifted further back
const SP_BOUNCE = 0.26;  // impact rebound amplitude
/** World y of a handle part (nozzle, chimney, rail carriage...), relative to the prop group's base. */
function partY(o: THREE.Object3D, groupY = 0): number {
  o.updateWorldMatrix(true, false);
  return tmpW.setFromMatrixPosition(o.matrixWorld).y - groupY;
}

/** TALL mode: a checkered finish tape across the belt that tears when the burger reaches it (visual only). */
class FinishTape {
  readonly group = new THREE.Group();
  private halves: THREE.Mesh[] = [];
  private t = -1;
  private ang = 0;
  private angV = 0;
  constructor() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 16;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#1d1d22' : '#ffffff'; g.fillRect(i * 8, j * 8, 8, 8); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide });
    const half = 4.3; // hinge at the finish pillars (inner face ±4.35) to the centre line
    for (const s of [-1, 1]) {
      // hinged at the pillar (outer end), the free end at the centre
      const m = new THREE.Mesh(new THREE.PlaneGeometry(half, 0.24).translate(-s * half / 2, 0, 0), mat);
      m.position.set(s * half, FEEL.tall.tapeY, 0);
      this.halves.push(m);
      this.group.add(m);
    }
  }
  reset(): void { this.t = -1; this.ang = 0; this.angV = 0; this.pose(0); }
  get torn(): boolean { return this.t >= 0; }
  tear(): void { if (this.t < 0) { this.t = 0; this.angV = 7; } }
  private pose(flutter: number): void {
    this.halves[0].rotation.set(flutter, 0, -this.ang);
    this.halves[1].rotation.set(-flutter, 0, this.ang);
  }
  update(dt: number): void {
    if (this.t < 0) { this.pose(0); return; }
    this.t += dt;
    // the two halves swing down from the pillars and settle hanging (one soft overshoot)
    this.angV += ((1.45 - this.ang) * 40 - this.angV * 5) * dt;
    this.ang += this.angV * dt;
    this.pose(Math.sin(this.t * 17) * 0.4 * Math.exp(-this.t * 2.5));
    this.group.visible = this.t < 3;
  }
}

export class World {
  readonly group = new THREE.Group();
  level!: BuiltLevel;
  private finish: PropHandles | null = null;
  /** Current lift of overhead structures (smoothed). */
  private lift = 0;
  /** Raises the finish arch out of the way during the finish sequence. */
  finishClear = 0;
  private time = 0;
  /** First pickup index that can still be on screen (render cursor). */
  private pickStart = 0;
  /** A spatula slammed onto the empty belt this frame (Game: thud SFX + small kick when close). */
  onSlam: ((h: Hazard) => void) | null = null;
  private flashGood = new THREE.MeshBasicMaterial({ color: '#7dff96', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  private flashBad = new THREE.MeshBasicMaterial({ color: '#ff5a4a', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });

  private kprops: PropsKitchen;
  /** TALL mode only: the tearing finish tape (null in classic). */
  private tape: FinishTape | null = TALL ? new FinishTape() : null;

  constructor(private scene: THREE.Scene, private props: Props, private particles: Particles, mats: Materials) {
    scene.add(this.group);
    // hidden holders so renderer.compile() at level load also builds the gate-flash programs (swapped in mid-run)
    for (const m of [this.flashGood, this.flashBad]) {
      const holder = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      holder.visible = false;
      scene.add(holder);
    }
    this.kprops = new PropsKitchen(mats);
  }

  /** Passed-gate feedback: the panel flashes and bursts into sparkles. */
  flashGate(g: Gate): void {
    const panel = g.props.panel;
    if (!panel) return;
    g.flash = 0;
    panel.userData.mat ??= panel.material;
    panel.material = g.good ? this.flashGood : this.flashBad;
    const color = g.good ? '#7dff96' : '#ff6a5a';
    const h = panel.scale.y;
    const pr = this.particles;
    const c = col(color);
    for (let i = 0; i < 26; i++) {
      const x = g.x + (Math.random() - 0.5) * (g.w - 0.4);
      const y = 0.3 + Math.random() * h;
      pr.glow.emitRaw(x, y, -g.d, (x - g.x) * 1.6, (Math.random() - 0.3) * 2, 1.5 + Math.random() * 2.5, 0.07 + Math.random() * 0.06, c, 0.35 + Math.random() * 0.2, 0, 3.5);
    }
  }

  build(index: number): BuiltLevel {
    // remove the previous level; geometries only it used are freed below (GPU buffers)
    const oldGeos = new Set<THREE.BufferGeometry>();
    collectGeometries(this.group, oldGeos);
    this.group.clear();
    const def = levelDef(index);
    const { specs, length } = expandLevel(def);
    if (import.meta.env.DEV) for (const w of validateLevel(def, specs, length)) console.warn(w);
    const lvl: BuiltLevel = {
      def: { ...def },
      length, pickups: [], stations: [], gates: [], hazards: [], dividers: [],
    };
    let kits = 0;
    // fairness clamp: every timed hazard keeps at least KH.minSafeWindow seconds per cycle safe
    const onOf = (period: number, on: number) => Math.max(0.2, Math.min(on, period - KH.minSafeWindow));
    const pushHazard = (h: Partial<Hazard> & Pick<Hazard, 'type' | 'x' | 'd' | 'w' | 'len' | 'props'>) => {
      lvl.hazards.push({ r: 0, phase: 0, hitTimer: 0, done: false, ...NO_TIMING, ...h });
    };
    const place = (h: PropHandles, x: number, d: number) => {
      h.group.position.set(x, 0, -d);
      this.group.add(h.group);
    };
    let lastGate: Gate | null = null;
    for (const s of specs) {
      switch (s.t) {
        case 'pickup':
          lvl.pickups.push({ kind: s.kind, cook: s.cook ?? 0, x: s.x, d: s.d, taken: false, phase: Math.random() * 6 });
          break;
        case 'station': {
          const v01 = s.s === 'grill' || s.s === 'hotgrill' || s.s === 'cheese' || s.s === 'sauce';
          const kit = v01 ? undefined : this.kprops.station(s.s, s.w, s.len, { kind: s.kind, n: s.n });
          const h = kit ?? this.props.station(s.s, s.w, s.len);
          place(h, s.x, s.d);
          lvl.stations.push({ type: s.s, x: s.x, d: s.d, w: s.w, len: s.len, done: false, props: h, kit, active: 0, kind: s.kind, n: s.n, kitIndex: s.s === 'recipeDispenser' ? kits++ : 0 });
          break;
        }
        case 'gate': {
          const h = this.props.gate(s.effect, s.w);
          place(h, s.x, s.d);
          const g: Gate = { effect: s.effect, x: s.x, d: s.d, w: s.w, done: false, props: h, flash: -1, good: Props.gateInfo(s.effect).good };
          if (lastGate && Math.abs(lastGate.d - s.d) < 0.01) { g.pair = lastGate; lastGate.pair = g; }
          lastGate = g;
          lvl.gates.push(g);
          break;
        }
        case 'knife': {
          const h = this.props.knife(s.r, s.x);
          place(h, s.x, s.d);
          pushHazard({ type: 'knife', x: s.x, d: s.d, w: s.r * 2, len: 0.6, r: s.r, props: h });
          break;
        }
        case 'hotplate': {
          const h = this.props.hotplate(s.w, s.len);
          place(h, s.x, s.d);
          pushHazard({ type: 'hotplate', x: s.x, d: s.d, w: s.w, len: s.len, props: h });
          break;
        }
        case 'spoiled': {
          const h = this.props.spoiledMarker();
          place(h, s.x, s.d);
          pushHazard({ type: 'spoiled', x: s.x, d: s.d, w: 1.0, len: 0.6, r: 0.5, phase: Math.random() * 6, props: h });
          break;
        }
        case 'press': {
          const h = this.props.press(s.w, Math.sign(s.x));
          place(h, s.x, s.d);
          pushHazard({ type: 'press', x: s.x, d: s.d, w: s.w, len: 1.7, phase: s.phase, props: h });
          break;
        }
        case 'spatula': {
          const k = this.kprops.spatula(s.side);
          place(k, s.x, s.d);
          const [lo, hi] = spatulaBand(s.side);
          pushHazard({ type: 'spatula', x: s.x, d: s.d, w: hi - lo, len: KH.spatula.depth, props: k, kit: k, side: s.side, period: s.period, on: onOf(s.period, s.on), phase: s.phase, tele: KH.spatula.telegraph });
          break;
        }
        case 'hands': {
          const k = this.kprops.hands(s.side);
          place(k, 0, s.d);
          pushHazard({ type: 'hands', x: 0, d: s.d, w: BALANCE.track.width, len: 1.2, props: k, kit: k, side: s.side, period: s.period, on: onOf(s.period, s.on), phase: s.phase, tele: KH.hands.telegraph });
          break;
        }
        case 'flambe': {
          const k = this.kprops.flambe(s.w, s.len);
          place(k, s.x, s.d);
          pushHazard({ type: 'flambe', x: s.x, d: s.d, w: s.w, len: s.len, props: k, kit: k, period: s.period, on: onOf(s.period, s.on), phase: s.phase, tele: KH.flambe.telegraph });
          break;
        }
        case 'claw': {
          const k = this.kprops.claw();
          place(k, s.x, s.d);
          pushHazard({ type: 'claw', x: s.x, d: s.d, w: KH.claw.ring * 2, len: 1.0, props: k, kit: k, range: s.range, speed: s.speed, phase: s.phase, dir: s.dir });
          break;
        }
        case 'laser': {
          const k = this.kprops.laser(s.w, s.h);
          place(k, s.x, s.d);
          pushHazard({ type: 'laser', x: s.x, d: s.d, w: s.w, len: 0.5, props: k, kit: k, h: s.h, period: s.period, on: onOf(s.period, s.on), phase: s.phase, tele: KH.laser.telegraph });
          break;
        }
        case 'divider': {
          const h = this.props.divider(s.len);
          place(h, 0, s.d);
          lvl.dividers.push({ d: s.d, len: s.len, props: h });
          break;
        }
      }
    }
    lvl.pickups.sort((a, b) => a.d - b.d);
    this.finish = this.props.finishArch();
    this.finish.group.position.set(0, 0, -length);
    this.group.add(this.finish.group);
    if (this.tape) {
      this.tape.reset();
      this.tape.group.visible = true;
      this.tape.group.position.set(0, 0, -length);
      this.group.add(this.tape.group);
    }
    this.lift = 0;
    this.finishClear = 0;
    this.level = lvl;
    this.pickStart = 0;
    this.time = 0;
    disposeOrphanGeometries(oldGeos, this.scene);
    return lvl;
  }

  /** Current world time (seconds since the level was built). */
  get now(): number { return this.time; }

  /** Timed hazard state at time t (defaults to now). */
  cycle(h: Hazard, t = this.time): CycleState {
    const s = frac(t / h.period + h.phase) * h.period;
    if (s < h.on) return 2;
    if (s >= h.period - h.tele) return 1;
    return 0;
  }

  /** Seconds into the current cycle (0 = activation). */
  cycleTime(h: Hazard, t = this.time): number {
    return frac(t / h.period + h.phase) * h.period;
  }

  /** Is a burger at lateral x inside a down spatula's band (gameplay; `margin` widens it, the bot uses it)? */
  inSpatulaBand(h: Hazard, x: number, margin = 0): boolean {
    const reach = KH.spatula.tipPastCentre + BALANCE.player.hitRadius * 0.5 + margin;
    return h.side < 0 ? x < reach : x > -reach;
  }

  /** Animated spatula arm angle at cycle time ct (no burger contact): wind-up, slam, bounce, hold, rise, raised. */
  private spatulaAngle(h: Hazard, ct: number): number {
    const SP = KH.spatula;
    const t = this.time;
    if (ct < SP.slam) { const k = ct / SP.slam; return SP_WIND * (1 - k * k); } // ease-in drop
    if (ct < h.on) { const q = ct - SP.slam; return SP_BOUNCE * Math.exp(-q * 9) * Math.abs(Math.sin(q * 20)); }
    if (ct < h.on + SP.rise) { const k = (ct - h.on) / SP.rise; return SP_UP * (1 - (1 - k) * (1 - k) * (1 - k)); } // ease-out
    const tele = h.period - h.tele;
    if (ct < tele) return SP_UP + Math.sin(t * 1.7 + h.d) * 0.015;
    const k = (ct - tele) / h.tele;
    const wind = 1 - (1 - Math.min(1, k * 1.6)) ** 2;
    return SP_UP + (SP_WIND - SP_UP) * wind + Math.sin(t * 52) * 0.045 * (0.4 + 0.6 * k); // lift further + shiver
  }

  /** Lateral position of a rail claw at time t (triangle wave over [-range, range]). */
  clawX(h: Hazard, t = this.time): number {
    const P = (4 * h.range) / Math.max(0.1, h.speed);
    const u = frac(t / P + h.phase);
    const tri = u < 0.5 ? -1 + 4 * u : 3 - 4 * u;
    return h.x + h.dir * h.range * tri;
  }

  /** Press ram height above the belt (0 = fully down) at the current time. */
  pressHeight(h: Hazard): number {
    const P = BALANCE.obstacles.pressPeriod;
    const t = ((this.time / P + h.phase) % 1 + 1) % 1;
    // slow rise, hold, fast slam, short hold down
    if (t < 0.45) return 0.5 + (t / 0.45) * 4.0;
    if (t < 0.7) return 4.5;
    if (t < 0.78) { const k = (t - 0.7) / 0.08; return 4.5 - k * k * 4.0; }
    return 0.5;
  }

  /** Visibility window + animations. `playerX` / `stackTop` (drawn tower top) are visual inputs only. */
  update(dt: number, playerD: number, stackTop: number, playerX = 0): void {
    this.time += dt;
    // overhead structures rise smoothly to clear the burger
    this.lift += (stackTop - this.lift) * (1 - Math.exp(-4 * dt));
    const liftOf = (h: PropHandles, endD = Infinity) => {
      if (!h.lift || h.baseH === undefined) return;
      // once passed, overhead parts retract upward so they never block the camera
      const retract = playerD > endD ? (playerD - endD) * 5 : 0;
      const extra = Math.max(0, this.lift + 1.3 - h.baseH) + retract;
      applyLift(h, extra, retract);
      if (h.panel) {
        const ph = (h.panel.userData.h as number) + extra;
        h.panel.scale.y = ph;
        h.panel.position.y = ph / 2;
      }
    };
    if (this.finish) {
      liftOf(this.finish);
      // during the finish the whole arch rises away so it never blocks the hero shot
      this.finish.group.position.y = this.finishClear;
      this.finish.group.visible = this.finishClear < 25;
    }
    const near = playerD - 25, far = playerD + 140;
    const vis = (d: number, len: number, o: THREE.Object3D) => { o.visible = d + len > near && d < far; return o.visible; };
    for (const s of this.level.stations) {
      if (!vis(s.d, s.len, s.props.group)) continue;
      liftOf(s.props, s.d + s.len * 0.5 + 0.6);
      const dist = s.d - playerD;
      if (s.kit) this.updateKitchenStation(s, dt, dist);
      if ((s.type === 'grill' || s.type === 'hotgrill' || s.type === 'doubleGrill') && dist < 45 && Math.random() < dt * (s.type === 'hotgrill' ? 22 : 12)) {
        const hot = s.type === 'hotgrill';
        const x = s.x + (Math.random() - 0.5) * (s.w - 0.6);
        const z = -(s.d + Math.random() * s.len);
        const pr = this.particles;
        // rising embers
        pr.glow.emitRaw(x, 0.2, z, (Math.random() - 0.5) * 0.5, 1.5 + Math.random() * 1.5, 0, 0.07 + Math.random() * 0.08, hot ? C_EMBER_HOT : C_EMBER, 0.5 + Math.random() * 0.4, 0, 1);
        const r = Math.random();
        // grease spit: a quick arcing spark
        if (r < 0.25) pr.glow.emitRaw(x, 0.25, z, (Math.random() - 0.5) * 2.4, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 1.2, 0.035, C_EMBER, 0.35, 12, 0.5);
        // smoke wisps (darker over the hot grill)
        else if (r < 0.55) pr.smoke.emitRaw(x, 0.3, z, (Math.random() - 0.5) * 0.3, 1.1 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3, 0.2 + Math.random() * 0.12, hot ? C_SMOKE_HOT : C_SMOKE, 1 + Math.random() * 0.5, -0.3, 1, 1.8, 1);
      }
      if (s.props.stream) {
        s.active = Math.max(0, s.active - dt);
        s.props.stream.visible = s.active > 0;
      }
    }
    for (const g of this.level.gates) {
      if (!vis(g.d, 1, g.props.group)) continue;
      liftOf(g.props, g.d + 0.6);
      if (g.props.panel) {
        const m = g.props.panel.material as THREE.MeshBasicMaterial;
        m.opacity = 0.26 + Math.sin(this.time * 4) * 0.06;
      }
      if (g.flash >= 0) {
        g.flash += dt;
        const k = Math.min(1, g.flash / GATE_FLASH);
        const panel = g.props.panel;
        if (panel) {
          (panel.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - k) * (1 - k);
          panel.scale.x = 1 + 0.18 * Math.sin(k * Math.PI);
          if (k >= 1) { panel.material = panel.userData.mat as THREE.Material; panel.scale.x = 1; g.flash = -2; }
        }
      }
      // passed gates hold for the flash, then fold away (missed ones fold immediately)
      if (g.done && (g.flash < 0 || g.flash > GATE_FLASH * 0.6)) g.props.group.scale.y = Math.max(0.01, g.props.group.scale.y - dt * 4);
    }
    for (const h of this.level.hazards) {
      if (!vis(h.d, h.len, h.props.group)) continue;
      h.hitTimer = Math.max(0, h.hitTimer - dt);
      if (h.type === 'knife' && h.props.rotor) h.props.rotor.rotation.y += dt * 9;
      if (h.type === 'press' && h.props.ram) {
        let y = this.pressHeight(h);
        if (TALL) {
          y = this.tallPressY(h, y, stackTop, playerD, playerX);
          // the column retracts upward once passed (liftOf below): the ram rides along so they never separate
          if (h.props.lift) y += playerD > h.d + 0.6 ? (playerD - h.d - 0.6) * 5 : 0;
        }
        h.props.ram.position.y = y + 0.5;
        if (TALL && h.props.lift) liftOf(h.props, h.d + 0.6); // telescopic column (open-top model), if it has one
      }
      if (h.type === 'hotplate' && Math.random() < dt * 16) {
        const x = h.x + (Math.random() - 0.5) * h.w;
        const z = -(h.d + Math.random() * h.len);
        const r = Math.random();
        if (r < 0.7) this.particles.glow.emitRaw(x, 0.1, z, 0, 1.8, 0, 0.08, C_PLATE, 0.6, 0, 0.5);
        // heat shimmer: faint, fast-rising pale streaks
        else if (r < 0.92) this.particles.glow.emitRaw(x, 0.15, z, 0, 3.2 + Math.random(), 0, 0.05, C_PLATE_HAZE, 0.4, 0, 0.3, 0, 0);
        else this.particles.smoke.emitRaw(x, 0.2, z, 0, 0.9, 0, 0.16, C_SMOKE_HOT, 0.9, -0.3, 1, 1.6, 1);
      }
      if (h.type === 'spoiled' && !h.done && Math.random() < dt * 5) {
        this.particles.smoke.emitRaw(h.x + (Math.random() - 0.5) * 0.6, 0.6, -h.d, 0, 0.8, 0, 0.12, C_SPOIL, 1.2, 0, 0, 1.5);
      }
      if (h.kit) {
        if (h.props.lift) liftOf(h.props, h.d + 0.6);
        this.updateKitchenHazard(h, dt, stackTop, playerD, playerX);
      }
    }
    for (const dv of this.level.dividers) vis(dv.d, dv.len, dv.props.group);
    if (this.tape) {
      if (!this.tape.torn && playerD >= this.level.length - 1.0) {
        this.tape.tear();
        this.particles.confettiBurst(playerX, FEEL.tall.tapeY, -this.level.length + 0.6, 30, 5);
        this.onTape?.();
      }
      this.tape.update(dt);
    }
  }

  /** The finish tape tore (Game: a little sound). */
  onTape: (() => void) | null = null;

  /**
   * TALL: visual press ram height. The ram's travel spans from the belt to above the drawn top (the gameplay ram
   * stays `pressHeight`), and while the burger is under the head it never goes below the drawn top: it rests just
   * above it and slams onto it.
   */
  private tallPressY(h: Hazard, y: number, stackTop: number, playerD: number, playerX: number): number {
    const top = Math.max(4.5, this.lift + 0.4);
    const v = 0.5 + ((y - 0.5) / 4.0) * (top - 0.5);
    const under = Math.abs(playerD - h.d) < 1.2 && Math.abs(playerX - h.x) < h.w / 2 + BALANCE.player.hitRadius * 0.5;
    return under ? Math.max(v, stackTop + 0.12) : v;
  }

  // ------------------------------------------------------------ v0.2 prop animation
  private updateKitchenStation(s: Station, dt: number, dist: number): void {
    const k = s.kit!;
    const P = k.parts;
    const pr = this.particles;
    const t = this.time;
    if (s.active > 0 && !s.props.stream) s.active = Math.max(0, s.active - dt);
    const a = s.active;
    switch (s.type) {
      case 'dispenser':
      case 'megaDispenser':
        if (P.hopper) { const q = a > 0 ? Math.sin(a * 30) * 0.06 * a : 0; P.hopper.scale.set(1 + q, 1 - q, 1 + q); }
        break;
      case 'recipeDispenser':
        // TALL: the print head rides its side rail up to the drawn top (shows the height)
        if (P.scan) P.scan.position.y = 0.3 + (Math.sin(t * 2.6) * 0.5 + 0.5) * (TALL ? Math.max(3.2, this.lift - 0.3) : 3.2);
        if (k.fx.panel) k.fx.panel.opacity = 0.12 + Math.sin(t * 5) * 0.04 + a * 0.4;
        if (dist < 40 && Math.random() < dt * 6) pr.glow.emitRaw(s.x + (Math.random() - 0.5) * s.w, 0.2, -(s.d + s.len / 2), 0, 1.6, 0, 0.05, C_CYAN, 0.8, 0, 0.5);
        break;
      case 'doubleGrill':
        if (P.lid) P.lid.position.y = 3.55 - (a > 0 ? Math.sin(Math.min(1, (0.7 - a) / 0.7) * Math.PI) * 0.9 : 0);
        // TALL open-top model: the clamshell halves (rest -1.2 = open) clap shut over their cabinets while active
        if (TALL && P.lidL) {
          const z = -1.2 * (1 - (a > 0 ? Math.sin(Math.min(1, (0.7 - a) / 0.7) * Math.PI) : 0));
          P.lidL.rotation.z = z;
          if (P.lidR) P.lidR.rotation.z = z;
        }
        break;
      case 'slicer':
        if (P.disc) P.disc.rotation.z += dt * (a > 0 ? 40 : 10);
        break;
      case 'bbq':
        if (P.chimney && dist < 45 && Math.random() < dt * 7) {
          // TALL: smoke from the chimney handle itself (open-top models move it), classic: the arch header
          const y = TALL ? partY(P.chimney, s.props.group.position.y) : (s.props.lift?.position.y ?? 0) + 5.7;
          pr.smoke.emitRaw(s.x - 0.8 + (Math.random() - 0.5) * 0.2, y, -(s.d + s.len / 2), 0.3, 1.2, 0, 0.3, C_BBQ_SMOKE, 1.6, -0.2, 1, 2.2, 1);
        }
        break;
      default: break;
    }
  }

  private updateKitchenHazard(h: Hazard, dt: number, stackTop: number, playerD: number, playerX: number): void {
    const k = h.kit!;
    const P = k.parts;
    const t = this.time;
    const lift = h.props.lift?.position.y ?? 0;
    switch (h.type) {
      case 'spatula': {
        // barrier arm: hinge at the pivot origin, rotation.z = arm angle (0 = flat over its half of the belt)
        const SP = KH.spatula;
        const ct = this.cycleTime(h);
        let ang = this.spatulaAngle(h, ct);
        // contact (visual): while the burger is under the arm, the arm never passes through the drawn tower;
        // after a hit (hitTimer) it rests on the new top: the clear impact frame
        const R = BALANCE.player.hitRadius;
        // TALL: the hinge rides a telescopic post (drawn top - 1.6), so the slam lands on a tall tower's top
        const hingeY = TALL ? Math.max(SP.hingeY, this.lift - 1.6) : SP.hingeY;
        if (TALL) {
          P.pivot.position.y = hingeY;
          if (P.postLift) P.postLift.position.y = hingeY - SP.hingeY;
        }
        const u = SP.hingeX - h.side * playerX; // burger centre, measured from the hinge toward the belt
        const armLen = k.armLength ?? SP.hingeX + SP.tipPastCentre;
        let contact = 0;
        if (Math.abs(playerD - h.d) < SP.depth + 0.45 && u - R * 0.7 < armLen) {
          const uc = Math.max(0.45, u - R * 0.7);
          // lowest arm edge above the hinge axis: the blade's bottom edge (just above the belt) or the handle
          const below = uc > armLen - (k.bladeLength ?? 1.7) ? SP.hingeY - 0.08 : 0.15;
          contact = Math.atan2(stackTop + 0.04 - (hingeY - below), uc);
          if (h.hitTimer > 0) ang = contact;
          else ang = Math.max(ang, contact);
        }
        // impact on the empty belt: dust puff + event (Game plays the thud / small kick when it is close)
        const prev = this.cycleTime(h, t - dt);
        if (prev < SP.slam && ct >= SP.slam && contact < 0.08 && hingeY < SP.hingeY + 0.5 && playerD > h.d - 90 && playerD < h.d + 4) {
          const s = -h.side;
          for (let i = 0; i < 10; i++) {
            const x = h.x + s * (SP.hingeX - 0.4 - Math.random() * (armLen - 0.6));
            this.particles.smoke.emitRaw(x, 0.08, -h.d + (Math.random() - 0.5) * 1.1, s * (Math.random() - 0.3) * 0.8, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 1.4, 0.16 + Math.random() * 0.1, C_DUST, 0.55, -0.2, 1, 1.8, 1);
          }
          this.onSlam?.(h);
        }
        P.pivot.rotation.z = ang;
        // impact squash on the blade (flattens, then springs back)
        const q = ct >= SP.slam && ct < SP.slam + 0.22 ? Math.exp(-(ct - SP.slam) * 16) : h.hitTimer > 0 ? h.hitTimer / 0.3 : 0;
        P.blade.scale.set(1 + q * 0.12, 1 - q * 0.35, 1 + q * 0.08);
        break;
      }
      case 'hands': {
        const st = this.cycle(h);
        const ct = this.cycleTime(h);
        // reach: 0 = retracted at the counter, 1 = over the belt edge (|x| ~ 1.4)
        let reach = 0, wig = 0;
        if (st === 2) reach = Math.min(1, ct / 0.12) * Math.min(1, (h.on - ct) / 0.15 + 0.2);
        else if (st === 1) { reach = 0.15; wig = Math.sin(t * 40) * 0.25; }
        const y = TALL ? Math.max(1.0, Math.min(14, stackTop - 0.3)) : Math.max(1.0, Math.min(7, stackTop - 0.2));
        for (const s of [-1, 1]) {
          const arm = P[`arm${s}`];
          if (!arm) continue;
          const tipX = s * (4.1 - reach * 2.7);
          const baseX = s * 4.5;
          const len = Math.abs(baseX - tipX);
          const sleeve = P[`sleeve${s}`];
          sleeve.scale.y = Math.max(0.2, len);
          sleeve.position.set((baseX + tipX) / 2, y, 0);
          P[`hand${s}`].position.set(tipX, y, 0);
          P[`hand${s}`].rotation.x = wig;
          P[`hand${s}`].rotation.z = st === 2 ? -s * 0.25 : 0;
        }
        // TALL: the telescopic masts the sleeves ride up on (one mesh, unit height from y 2.2)
        if (TALL && P.mast) { P.mast.visible = y > 2.3; P.mast.scale.y = Math.max(0.01, y - 2.2); }
        break;
      }
      case 'flambe': {
        const st = this.cycle(h);
        const ct = this.cycleTime(h);
        const fl = 0.85 + Math.sin(t * 37) * 0.1 + Math.sin(t * 23) * 0.06;
        if (k.fx.pilot) k.fx.pilot.opacity = st === 1 ? 0.5 + (Math.sin(t * 45) * 0.5 + 0.5) * 0.5 : 0.55;
        P.pilots.scale.y = st === 1 ? 1.4 + Math.sin(t * 50) * 0.3 : 1;
        const on = st === 2 ? Math.min(1, ct / (TALL ? 0.15 : 0.08)) * Math.min(1, (h.on - ct) / 0.12 + 0.15) : 0;
        P.flames.visible = on > 0.01;
        // TALL: the flame column reaches the drawn top + 0.6 (cap 14) while active
        const fh = TALL ? Math.max(3.6, Math.min(14, this.lift + 0.6)) : 3.6;
        // TALL: the flicker is centred on 1 (classic averages 0.85) so the tip really reaches fh
        const fy = Math.max(0.01, on * fh * (TALL ? fl / 0.85 : fl));
        P.flames.scale.set(1, fy, 1);
        if (TALL) {
          // children per burner: [outer, core, blue base]. The bright core reaches 0.9 of the column (classic 0.62),
          // the blue base keeps its classic absolute height instead of stretching with the column
          const ch = P.flames.children;
          for (let i = 0; i + 2 < ch.length; i += 3) { ch[i + 1].scale.y = 1.45; ch[i + 2].scale.y = (0.6 * 3.6 * 0.85) / Math.max(3.6 * 0.85, fy); }
        }
        if (on > 0.5 && playerD > h.d - 45 && playerD < h.d + 10 && Math.random() < dt * 30) {
          const x = h.x + (Math.random() - 0.5) * h.w * 0.8;
          const z = -(h.d + Math.random() * h.len);
          this.particles.glow.emitRaw(x, 0.6, z, (Math.random() - 0.5) * 0.6, 4 + Math.random() * 3, 0, 0.12, Math.random() < 0.5 ? C_FLAME : C_FLAME_HOT, 0.5, 0, 0.6);
        }
        break;
      }
      case 'claw': {
        const xo = this.clawX(h) - h.x;
        P.carriage.position.x = xo;
        // TALL: the rail / jib height comes from the carriage handle (open-top models may place it anywhere)
        const railY = TALL ? partY(P.carriage, h.props.group.position.y) + 0.05 : 6.15 + lift;
        const headY = Math.max(1.5, Math.min(railY - 1.0, stackTop + 0.9));
        P.head.position.set(xo, headY, 0);
        P.rod.scale.y = Math.max(0.1, railY - headY);
        P.rod.position.set(xo, (railY + headY) / 2, 0);
        P.fingers.rotation.y += dt * 1.5;
        break;
      }
      case 'laser': {
        const st = this.cycle(h);
        P.beam.visible = st === 2;
        P.dots.visible = P.dots2.visible = st === 1;
        if (st === 1 && k.fx.dots) k.fx.dots.opacity = Math.sin(t * 40) > -0.3 ? 1 : 0.35;
        if (st === 2 && k.fx.beam) k.fx.beam.opacity = 0.8 + Math.sin(t * 60) * 0.15;
        if (st === 2 && playerD > h.d - 40 && Math.random() < dt * 10) {
          this.particles.glow.emitRaw(h.x + (Math.random() - 0.5) * h.w, h.h, -h.d, 0, 0.4, 0, 0.06, C_LASER, 0.3, 0, 0);
        }
        break;
      }
      default: break;
    }
  }

  /** Pushes pickups and spoiled items into the instanced renderer. */
  render(r: IngredientRenderer, playerD: number): void {
    // ~85 authored units ahead (the track is zScale longer, so the same number of pickups and seconds of warning)
    const near = playerD - 3, far = playerD + 85 * BALANCE.track.zScale;
    const t = this.time;
    const list = this.level.pickups;
    // pickups are sorted by d and the player only moves forward: skip everything already behind for good
    while (this.pickStart < list.length && list[this.pickStart].d < near) this.pickStart++;
    for (let i = this.pickStart; i < list.length; i++) {
      const p = list[i];
      if (p.taken) continue;
      if (p.d > far) break;
      const bob = Math.sin(t * 3 + p.phase) * 0.08;
      tmpP.set(p.x, 0.32 + bob, -p.d);
      tmpQ.setFromEuler(tmpE.set(0.45, t * 1.4 + p.phase, 0.12, 'YXZ'));
      tmpS.set(1, 1, 1);
      tmpM.compose(tmpP, tmpQ, tmpS);
      drawVariant(r, variantFor(p.kind, p.cook), tmpM);
    }
    for (const h of this.level.hazards) {
      if (h.type !== 'spoiled' || h.done || h.d < near || h.d > far) continue;
      tmpP.set(h.x, 0.25 + Math.sin(t * 2 + h.phase) * 0.05, -h.d);
      tmpQ.setFromEuler(tmpE.set(0.3, t * 0.8 + h.phase, 0));
      tmpS.set(1, 1, 1);
      tmpM.compose(tmpP, tmpQ, tmpS);
      r.push('spoiled', tmpM, SPOIL_COLOR);
    }
  }

  /** Collects pickups overlapping the player at distance d. */
  pickupsAt(x: number, d: number, out: Pickup[]): void {
    const R = BALANCE.player.hitRadius;
    for (const p of this.level.pickups) {
      if (p.d > d + 0.7) break;
      if (p.taken || p.d < d - 0.7) continue;
      if (Math.abs(p.x - x) < R + 0.35) out.push(p);
    }
  }

  /** Lateral constraint from dividers. Returns clamped x. */
  constrainX(x: number, prevX: number, d: number): number {
    for (const dv of this.level.dividers) {
      if (d < dv.d - 0.5 || d > dv.d + dv.len) continue;
      const half = 0.25 + BALANCE.player.hitRadius * 0.95;
      const side = prevX < 0 ? -1 : 1;
      if (side < 0) return Math.min(x, -half);
      return Math.max(x, half);
    }
    return x;
  }

  get finishD(): number { return this.level.length; }
}
