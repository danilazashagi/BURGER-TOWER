// Level runtime: builds entities from the level config, animates them,
// handles visibility windows and reports collisions to the game.

import * as THREE from 'three';
import { LEVELS, type LevelDef } from '../config/levels';
import { SEGMENTS, type EntitySpec, type GateEffect, type StationType } from '../config/segments';
import { BALANCE } from '../config/balance';
import { variantFor, type CookState, type Kind } from '../config/ingredients';
import type { IngredientRenderer } from '../render/IngredientRenderer';
import type { Particles } from '../render/Particles';
import { Props, applyLift, type PropHandles } from '../render/Props';

export interface Pickup { kind: Kind; cook: CookState; x: number; d: number; taken: boolean; phase: number }
interface Base { x: number; d: number; done: boolean; props: PropHandles }
export interface Station extends Base { type: StationType; w: number; len: number; active: number }
export interface Gate extends Base { effect: GateEffect; w: number; pair?: Gate }
export interface Hazard extends Base { type: 'knife' | 'hotplate' | 'spoiled' | 'press'; w: number; len: number; r: number; phase: number; hitTimer: number }
export interface Divider { d: number; len: number; props: PropHandles }

export interface BuiltLevel {
  def: LevelDef;
  length: number;
  pickups: Pickup[];
  stations: Station[];
  gates: Gate[];
  hazards: Hazard[];
  dividers: Divider[];
}

const FINISH_PAD = 4;
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3(1, 1, 1);
const SPOIL_COLOR = new THREE.Color(1, 1, 1);

export function levelDef(index: number): LevelDef {
  return LEVELS[index % LEVELS.length];
}

/** Expands a level definition into absolute-distance entity specs. */
export function expandLevel(def: LevelDef): { specs: EntitySpec[]; length: number } {
  const specs: EntitySpec[] = [];
  let cursor = 0;
  for (const [name, params] of def.segments) {
    const seg = SEGMENTS[name];
    if (!seg) { console.warn(`Unknown segment "${name}"`); continue; }
    const s = seg(params ?? {});
    for (const it of s.items) specs.push({ ...it, d: it.d + cursor } as EntitySpec);
    cursor += s.len;
  }
  return { specs, length: cursor + FINISH_PAD };
}

/** Dev-time fairness check: warns if hazards fully block the belt or crowd each other. */
export function validateLevel(def: LevelDef, specs: EntitySpec[]): string[] {
  const warn: string[] = [];
  const half = BALANCE.track.width / 2;
  const hazards = specs.filter((s) => s.t === 'knife' || s.t === 'hotplate' || s.t === 'press') as Array<EntitySpec & { x: number; d: number }>;
  for (const h of hazards) {
    const span = h.t === 'knife' ? (h as { r: number }).r : (h as { w: number }).w / 2;
    const freeL = (h.x - span) + half;
    const freeR = half - (h.x + span);
    const inFork = specs.some((s) => s.t === 'divider' && h.d >= s.d && h.d <= s.d + s.len);
    if (!inFork && Math.max(freeL, freeR) < 1.9) warn.push(`${def.name}: hazard ${h.t} at d=${h.d.toFixed(0)} leaves no free lane`);
  }
  const ordered = [...hazards].sort((a, b) => a.d - b.d);
  for (let i = 1; i < ordered.length; i++) {
    const gap = ordered[i].d - ordered[i - 1].d;
    if (gap < 8 && Math.sign(ordered[i].x) !== Math.sign(ordered[i - 1].x) && ordered[i].x !== 0) {
      warn.push(`${def.name}: hazards at d=${ordered[i - 1].d.toFixed(0)} and ${ordered[i].d.toFixed(0)} alternate sides too fast`);
    }
  }
  return warn;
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

  constructor(scene: THREE.Scene, private props: Props, private particles: Particles) {
    scene.add(this.group);
  }

  build(index: number, speedScale = 1): BuiltLevel {
    // dispose previous level objects (materials/geometries are shared & cached)
    this.group.clear();
    const def = levelDef(index);
    const { specs, length } = expandLevel(def);
    if (import.meta.env.DEV) for (const w of validateLevel(def, specs)) console.warn(w);
    const lvl: BuiltLevel = {
      def: { ...def, speed: def.speed * speedScale },
      length, pickups: [], stations: [], gates: [], hazards: [], dividers: [],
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
          const h = this.props.station(s.s, s.w, s.len);
          place(h, s.x, s.d);
          lvl.stations.push({ type: s.s, x: s.x, d: s.d, w: s.w, len: s.len, done: false, props: h, active: 0 });
          break;
        }
        case 'gate': {
          const h = this.props.gate(s.effect, s.w);
          place(h, s.x, s.d);
          const g: Gate = { effect: s.effect, x: s.x, d: s.d, w: s.w, done: false, props: h };
          if (lastGate && Math.abs(lastGate.d - s.d) < 0.01) { g.pair = lastGate; lastGate.pair = g; }
          lastGate = g;
          lvl.gates.push(g);
          break;
        }
        case 'knife': {
          const h = this.props.knife(s.r, s.x);
          place(h, s.x, s.d);
          lvl.hazards.push({ type: 'knife', x: s.x, d: s.d, w: s.r * 2, len: 0.6, r: s.r, phase: 0, hitTimer: 0, done: false, props: h });
          break;
        }
        case 'hotplate': {
          const h = this.props.hotplate(s.w, s.len);
          place(h, s.x, s.d);
          lvl.hazards.push({ type: 'hotplate', x: s.x, d: s.d, w: s.w, len: s.len, r: 0, phase: 0, hitTimer: 0, done: false, props: h });
          break;
        }
        case 'spoiled': {
          const h = this.props.spoiledMarker();
          place(h, s.x, s.d);
          lvl.hazards.push({ type: 'spoiled', x: s.x, d: s.d, w: 1.0, len: 0.6, r: 0.5, phase: Math.random() * 6, hitTimer: 0, done: false, props: h });
          break;
        }
        case 'press': {
          const h = this.props.press(s.w);
          place(h, s.x, s.d);
          lvl.hazards.push({ type: 'press', x: s.x, d: s.d, w: s.w, len: 1.7, r: 0, phase: s.phase, hitTimer: 0, done: false, props: h });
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
    this.lift = 0;
    this.finishClear = 0;
    this.level = lvl;
    this.time = 0;
    return lvl;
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

  /** Visibility window + animations. */
  update(dt: number, playerD: number, stackTop: number): void {
    this.time += dt;
    // overhead structures rise smoothly to clear the burger
    this.lift += (stackTop - this.lift) * (1 - Math.exp(-4 * dt));
    const liftOf = (h: PropHandles, endD = Infinity) => {
      if (!h.lift || h.baseH === undefined) return;
      // once passed, overhead parts retract upward so they never block the camera
      const retract = playerD > endD ? (playerD - endD) * 5 : 0;
      const extra = Math.max(0, this.lift + 1.3 - h.baseH) + retract;
      applyLift(h, extra);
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
      if ((s.type === 'grill' || s.type === 'hotgrill') && dist < 45 && Math.random() < dt * (s.type === 'hotgrill' ? 22 : 12)) {
        const x = s.x + (Math.random() - 0.5) * (s.w - 0.6);
        const z = -(s.d + Math.random() * s.len);
        this.particles.glow.emit({ x, y: 0.2, z, vy: 1.5 + Math.random() * 1.5, vx: (Math.random() - 0.5) * 0.5, size: 0.07 + Math.random() * 0.08, color: s.type === 'hotgrill' ? '#ff3a10' : '#ff9a2a', life: 0.5 + Math.random() * 0.4, drag: 1 });
        if (Math.random() < 0.3) this.particles.puff(x, 0.3, z, '#e8e2dc', 1, 0.25);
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
      if (g.done) g.props.group.scale.y = Math.max(0.01, g.props.group.scale.y - dt * 4);
    }
    for (const h of this.level.hazards) {
      if (!vis(h.d, h.len, h.props.group)) continue;
      h.hitTimer = Math.max(0, h.hitTimer - dt);
      if (h.type === 'knife' && h.props.rotor) h.props.rotor.rotation.y += dt * 9;
      if (h.type === 'press' && h.props.ram) {
        const y = this.pressHeight(h);
        h.props.ram.position.y = y + 0.5;
        if (h.props.shadow) {
          const k = 1 - (y - 0.5) / 4;
          (h.props.shadow.material as THREE.MeshBasicMaterial).opacity = 0.1 + k * 0.45;
        }
      }
      if (h.type === 'hotplate' && Math.random() < dt * 14) {
        const x = h.x + (Math.random() - 0.5) * h.w;
        const z = -(h.d + Math.random() * h.len);
        this.particles.glow.emit({ x, y: 0.1, z, vy: 1.8, size: 0.08, color: '#ff4a1a', life: 0.6, drag: 0.5 });
      }
      if (h.type === 'spoiled' && !h.done && Math.random() < dt * 5) {
        this.particles.smoke.emit({ x: h.x + (Math.random() - 0.5) * 0.6, y: 0.6, z: -h.d, vy: 0.8, size: 0.12, color: '#9ccc3a', life: 1.2, grow: 1.5 });
      }
    }
    for (const dv of this.level.dividers) vis(dv.d, dv.len, dv.props.group);
  }

  /** Pushes pickups and spoiled items into the instanced renderer. */
  render(r: IngredientRenderer, playerD: number): void {
    const near = playerD - 3, far = playerD + 85;
    const t = this.time;
    for (const p of this.level.pickups) {
      if (p.taken || p.d < near) continue;
      if (p.d > far) break;
      const bob = Math.sin(t * 3 + p.phase) * 0.08;
      tmpP.set(p.x, 0.32 + bob, -p.d);
      tmpQ.setFromEuler(tmpE.set(0.45, t * 1.4 + p.phase, 0.12, 'YXZ'));
      tmpS.set(1, 1, 1);
      tmpM.compose(tmpP, tmpQ, tmpS);
      r.push(variantFor(p.kind, p.cook), tmpM);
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
