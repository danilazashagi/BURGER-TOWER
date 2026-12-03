// The burger tower: layer data, fly-in animation, procedural sway/squash,
// losing layers as debris, cooking transforms, value & recipe evaluation.

import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import {
  INGREDIENTS, MELT_HEIGHT, MELT_VALUE, SAUCE_HEIGHT, SAUCE_VALUE, variantFor,
  type CookState, type Kind, type Variant,
} from '../config/ingredients';
import { RECIPES, type RecipeToken } from '../config/recipes';
import type { IngredientRenderer } from '../render/IngredientRenderer';
import { PLATE_TOP } from '../render/IngredientModels';

export interface Layer {
  kind: Kind;
  cook: CookState;
  melt: boolean;
  sauce: boolean;
  spoiled: boolean;
  charred: boolean;
  rotY: number;
  /** Stack-space bottom y (before squash), recomputed on change. */
  y: number;
  h: number;
  /** Seconds since landing (for punch/flash animations). */
  age: number;
  /** Flash timer for cook/melt transitions. */
  flash: number;
  flashColor: THREE.Color;
}

interface Flyer {
  kind: Kind; cook: CookState;
  from: THREE.Vector3;
  t: number; dur: number; delay: number;
  rotY: number; spin: number;
}

interface Debris {
  variant: Variant;
  pos: THREE.Vector3; vel: THREE.Vector3;
  rot: THREE.Euler; rotVel: THREE.Vector3;
  life: number; tint: THREE.Color;
}

export interface RecipeResult { counts: Record<string, number>; bonus: number }

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
const SPOILED_TINT = new THREE.Color(0.62, 0.95, 0.45);
const CHAR_TINT = new THREE.Color(0.28, 0.24, 0.22);

export class Stack {
  layers: Layer[] = [];
  private flyers: Flyer[] = [];
  private debris: Debris[] = [];
  private pool: Layer[] = [];
  /** Base position of the plate (world). */
  readonly base = new THREE.Vector3();
  /** Sway state: lateral displacement of the top per unit height. */
  private sway = 0;
  private swayVel = 0;
  private squash = 0;
  private squashVel = 0;
  private time = 0;
  height = 0;
  /** Smoothed height used by camera (includes in-flight items). */
  pendingHeight = 0;
  valueMultiplier = 0; // from gates (additive %)
  saucePasses = 0;
  onLand: ((layer: Layer, index: number) => void) | null = null;
  /** True while the finish sequence holds the stack still. */
  frozen = false;
  topBunDrop = -1; // >=0 while the finish top bun is dropping (0..1)

  reset(): void {
    for (const l of this.layers) this.pool.push(l);
    this.layers.length = 0;
    this.flyers.length = 0;
    this.debris.length = 0;
    this.sway = this.swayVel = this.squash = this.squashVel = 0;
    this.valueMultiplier = 0;
    this.saucePasses = 0;
    this.frozen = false;
    this.topBunDrop = -1;
    this.addLayer('bunBottom', 0);
  }

  private makeLayer(kind: Kind, cook: CookState): Layer {
    const l = this.pool.pop() ?? ({ flashColor: new THREE.Color() } as Layer);
    l.kind = kind; l.cook = cook; l.melt = false; l.sauce = false; l.spoiled = false; l.charred = false;
    l.rotY = kind === 'bunBottom' || kind === 'bunTop' ? 0 : Math.random() * Math.PI * 2;
    l.age = 10; l.flash = 0; l.y = 0; l.h = INGREDIENTS[kind].height;
    return l;
  }

  addLayer(kind: Kind, cook: CookState = 0): Layer | null {
    if (this.layers.length >= BALANCE.stack.maxLayers) return null;
    const l = this.makeLayer(kind, cook);
    l.age = 0;
    this.layers.push(l);
    this.relayout();
    return l;
  }

  get canAdd(): boolean {
    return this.layers.length + this.flyers.length < BALANCE.stack.maxLayers;
  }

  /** Launches an ingredient from a world position toward the top of the stack. */
  fly(kind: Kind, cook: CookState, from: THREE.Vector3, delay = 0): boolean {
    if (!this.canAdd) return false;
    this.flyers.push({
      kind, cook, from: from.clone(), t: 0, dur: BALANCE.stack.flyDuration, delay,
      rotY: Math.random() * Math.PI * 2, spin: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 4),
    });
    return true;
  }

  relayout(): void {
    let y = 0;
    for (const l of this.layers) {
      l.h = INGREDIENTS[l.kind].height + (l.melt ? MELT_HEIGHT : 0) + (l.sauce ? SAUCE_HEIGHT : 0);
      l.y = y;
      y += l.h;
    }
    this.height = y;
  }

  /** Height the next flyer will land at (stack + earlier flyers). */
  private flyerTargetY(index: number): number {
    let y = this.height;
    for (let i = 0; i < index; i++) y += INGREDIENTS[this.flyers[i].kind].height;
    return y;
  }

  // ------------------------------------------------------------ mutations
  /** Removes the top n layers (never the bottom bun). Returns removed count. */
  loseTop(n: number, burst = 6): number {
    let removed = 0;
    while (removed < n && this.layers.length > 1) {
      const l = this.layers[this.layers.length - 1];
      if (l.kind === 'bunBottom') break;
      this.spawnDebris(l, this.layers.length - 1, burst);
      this.layers.pop();
      this.pool.push(l);
      removed++;
    }
    if (removed) this.relayout();
    return removed;
  }

  /** Removes every layer whose bottom is at or above `y` (stack space). */
  cutAbove(y: number, minCut: number): number {
    let count = 0;
    for (let i = this.layers.length - 1; i > 0; i--) {
      if (this.layers[i].y + this.layers[i].h * 0.5 > y) count++;
      else break;
    }
    if (count === 0) return 0;
    return this.loseTop(Math.max(count, Math.min(minCut, this.layers.length - 1)), 9);
  }

  private spawnDebris(l: Layer, index: number, strength: number): void {
    const p = this.layerWorldPos(index, tmpP);
    const side = Math.random() < 0.5 ? -1 : 1;
    this.debris.push({
      variant: variantFor(l.kind, l.cook),
      pos: p.clone(),
      vel: new THREE.Vector3(side * (2 + Math.random() * strength * 0.5), 3 + Math.random() * 3, 2 + Math.random() * 3),
      rot: new THREE.Euler(0, l.rotY, 0),
      rotVel: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 12),
      life: 1.2,
      tint: (l.spoiled ? SPOILED_TINT : l.charred ? CHAR_TINT : WHITE).clone(),
    });
    if (l.melt) {
      this.debris.push({
        variant: 'melt', pos: p.clone().add(new THREE.Vector3(0, INGREDIENTS[l.kind].height, 0)),
        vel: new THREE.Vector3(side * 3, 4, 2), rot: new THREE.Euler(0, l.rotY, 0),
        rotVel: new THREE.Vector3(5, 1, 5), life: 1.2, tint: WHITE.clone(),
      });
    }
  }

  cookAll(hot: boolean): { cooked: number; burnt: number; indices: number[] } {
    let cooked = 0, burnt = 0;
    const indices: number[] = [];
    this.layers.forEach((l, i) => {
      if (l.kind !== 'patty' || l.spoiled) return;
      if (l.cook === 0) { l.cook = 1; cooked++; indices.push(i); this.flashLayer(l, '#ffb35a', i); }
      else if (l.cook === 1 && hot) { l.cook = 2; burnt++; indices.push(i); this.flashLayer(l, '#ff4010', i); }
    });
    return { cooked, burnt, indices };
  }

  burnLayers(n: number, fromTop: boolean): number {
    let done = 0;
    const order = fromTop ? [...this.layers.keys()].reverse() : [...this.layers.keys()];
    for (const i of order) {
      if (done >= n) break;
      const l = this.layers[i];
      if (l.kind === 'bunBottom' || l.kind === 'bunTop') continue;
      if (l.kind === 'patty') {
        if (l.cook === 2) continue;
        l.cook = 2;
      } else {
        if (l.charred) continue;
        l.charred = true;
      }
      this.flashLayer(l, '#ff3a10', i);
      done++;
    }
    return done;
  }

  burnFraction(f: number): number {
    const patties = this.layers.filter((l) => l.kind === 'patty' && l.cook !== 2);
    const n = Math.ceil(patties.length * f);
    let done = 0;
    for (let i = this.layers.length - 1; i >= 0 && done < n; i--) {
      const l = this.layers[i];
      if (l.kind === 'patty' && l.cook !== 2) { l.cook = 2; this.flashLayer(l, '#ff3a10', i); done++; }
    }
    return done;
  }

  spoilTop(n: number): number {
    let done = 0;
    for (let i = this.layers.length - 1; i > 0 && done < n; i--) {
      const l = this.layers[i];
      if (l.spoiled) continue;
      l.spoiled = true;
      this.flashLayer(l, '#8cff3a', i);
      done++;
    }
    return done;
  }

  /** Quality gate: cooks raw patties, cleans spoiled/charred items. */
  improveQuality(): number {
    let n = 0;
    this.layers.forEach((l, i) => {
      let changed = false;
      if (l.kind === 'patty' && l.cook !== 1) { l.cook = 1; changed = true; }
      if (l.spoiled || l.charred) { l.spoiled = false; l.charred = false; changed = true; }
      if (changed) { n++; this.flashLayer(l, '#fff6a0', i); }
    });
    return n;
  }

  meltCheese(): number {
    let n = 0;
    this.layers.forEach((l, i) => {
      if (INGREDIENTS[l.kind].meltable && !l.melt && !l.spoiled) { l.melt = true; n++; this.flashLayer(l, '#ffe066', i); }
    });
    if (n) this.relayout();
    return n;
  }

  addSauce(): number {
    let n = 0;
    this.layers.forEach((l, i) => {
      if (l.kind === 'patty' && !l.sauce) { l.sauce = true; n++; this.flashLayer(l, '#ff6a5a', i); }
    });
    if (this.saucePasses < BALANCE.stations.maxSaucePasses) this.saucePasses++;
    if (n) this.relayout();
    return n;
  }

  private flashLayer(l: Layer, color: string, index: number): void {
    // stagger so transformations ripple upward through the tower
    l.flash = 0.45 + index * 0.012;
    l.flashColor.set(color);
  }

  count(pred: (l: Layer) => boolean): number {
    let n = 0;
    for (const l of this.layers) if (pred(l)) n++;
    return n;
  }

  // ------------------------------------------------------------ economy
  layerValue(l: Layer): number {
    if (l.spoiled || l.charred) return 0;
    const v = INGREDIENTS[l.kind].value;
    let val = Array.isArray(v) ? v[l.cook] : v;
    if (l.melt) val += MELT_VALUE;
    if (l.sauce) val += SAUCE_VALUE;
    return val;
  }

  baseValue(): number {
    let s = 0;
    for (const l of this.layers) s += this.layerValue(l);
    return s;
  }

  multiplier(): number {
    return Math.max(0.2, 1 + this.valueMultiplier + this.saucePasses * BALANCE.stations.sauceMultiplier);
  }

  tokens(): Record<RecipeToken, number> {
    const t: Record<RecipeToken, number> = { cookedPatty: 0, cheese: 0, lettuce: 0, tomato: 0, bacon: 0, pickle: 0 };
    for (const l of this.layers) {
      if (l.spoiled || l.charred) continue;
      if (l.kind === 'patty' && l.cook === 1) t.cookedPatty++;
      if (l.kind === 'cheese') t.cheese++;
      if (l.melt) t.cheese++;
      if (l.kind === 'lettuce') t.lettuce++;
      if (l.kind === 'tomato') t.tomato++;
      if (l.kind === 'bacon') t.bacon++;
      if (l.kind === 'pickle') t.pickle++;
    }
    return t;
  }

  /** Best non-overlapping recipe assignment (each ingredient used once). */
  recipes(): RecipeResult {
    const tok = this.tokens();
    const [A, B, Cc] = RECIPES; // double, bacon, classic
    const fits = (r: typeof A, k: number, pool: Record<RecipeToken, number>) => {
      for (const key in r.needs) {
        const need = r.needs[key as RecipeToken]! * k;
        if (pool[key as RecipeToken] < need) return false;
      }
      return true;
    };
    const take = (r: typeof A, k: number, pool: Record<RecipeToken, number>) => {
      const p = { ...pool };
      for (const key in r.needs) p[key as RecipeToken] -= r.needs[key as RecipeToken]! * k;
      return p;
    };
    let best = { bonus: 0, a: 0, b: 0, c: 0 };
    for (let a = 0; fits(A, a, tok); a++) {
      const p1 = take(A, a, tok);
      for (let b = 0; fits(B, b, p1); b++) {
        const p2 = take(B, b, p1);
        let c = 0;
        while (fits(Cc, c + 1, p2)) c++;
        const bonus = a * A.bonus + b * B.bonus + c * Cc.bonus;
        if (bonus > best.bonus) best = { bonus, a, b, c };
      }
    }
    return { counts: { [A.id]: best.a, [B.id]: best.b, [Cc.id]: best.c }, bonus: best.bonus };
  }

  // ------------------------------------------------------------ simulation
  /** lateralVel: player x velocity (units/s). */
  update(dt: number, lateralVel: number): Layer[] {
    this.time += dt;
    const S = BALANCE.stack;
    const landed: Layer[] = [];
    // flyers
    for (let i = 0; i < this.flyers.length; i++) {
      const f = this.flyers[i];
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.t += dt;
      if (f.t >= f.dur && i === 0) {
        this.flyers.shift();
        i--;
        const l = this.addLayer(f.kind, f.cook);
        if (l) {
          l.rotY = f.rotY + f.spin * f.dur;
          this.squashVel -= S.squashImpulse * (1 + Math.min(1, this.height / 8)) * 9;
          landed.push(l);
          this.onLand?.(l, this.layers.length - 1);
        }
      }
    }
    // sway spring (top displacement per unit height)
    if (!this.frozen) {
      const target = -lateralVel * S.swayFromVelocity;
      this.swayVel += ((target - this.sway) * S.swayStiffness - this.swayVel * S.swayDamping) * dt;
      this.sway += this.swayVel * dt;
      const lim = S.swayMaxPerUnit;
      if (this.sway > lim) { this.sway = lim; this.swayVel *= -0.3; }
      if (this.sway < -lim) { this.sway = -lim; this.swayVel *= -0.3; }
    } else {
      this.sway *= Math.exp(-4 * dt);
    }
    // squash spring
    this.squashVel += (-this.squash * 260 - this.squashVel * 14) * dt;
    this.squash += this.squashVel * dt;
    this.squash = Math.max(-0.12, Math.min(0.1, this.squash));
    for (const l of this.layers) {
      l.age += dt;
      if (l.flash > 0) l.flash = Math.max(0, l.flash - dt);
    }
    // debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) { this.debris.splice(i, 1); continue; }
      d.vel.y -= 22 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < 0.1 && Math.abs(d.pos.x) < 3.6) { d.pos.y = 0.1; d.vel.y *= -0.35; d.vel.x *= 0.7; d.vel.z *= 0.7; }
      d.rot.x += d.rotVel.x * dt; d.rot.y += d.rotVel.y * dt; d.rot.z += d.rotVel.z * dt;
    }
    let pend = this.height;
    for (const f of this.flyers) pend += INGREDIENTS[f.kind].height;
    this.pendingHeight = pend;
    return landed;
  }

  /** Horizontal offset and tilt of the tower at stack-space height y. */
  private bend(y: number, out: { x: number; tilt: number }): void {
    const H = Math.max(1.5, this.height);
    const idle = Math.sin(this.time * 2.1) * 0.006 * Math.min(1, H / 6);
    const s = this.sway + idle;
    const k = Math.min(1.6, H / 5);
    const n = y / H;
    out.x = s * H * k * n * n;
    out.tilt = -Math.atan(s * k * 2 * n);
  }

  private bendOut = { x: 0, tilt: 0 };

  layerWorldPos(index: number, out: THREE.Vector3): THREE.Vector3 {
    const l = this.layers[index];
    this.bend(l.y, this.bendOut);
    const sq = 1 - this.squash;
    return out.set(this.base.x + this.bendOut.x, this.base.y + PLATE_TOP + l.y * sq, this.base.z);
  }

  topWorld(out: THREE.Vector3): THREE.Vector3 {
    this.bend(this.height, this.bendOut);
    return out.set(this.base.x + this.bendOut.x, this.base.y + PLATE_TOP + this.height * (1 - this.squash), this.base.z);
  }

  // ------------------------------------------------------------ rendering
  render(r: IngredientRenderer): void {
    const sq = 1 - this.squash;
    const sxz = 1 + this.squash * 0.6;
    const baseY = this.base.y + PLATE_TOP;
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i];
      this.bend(l.y, this.bendOut);
      const punch = l.age < 0.25 ? 1 + Math.sin((l.age / 0.25) * Math.PI) * 0.14 : 1;
      tmpP.set(this.base.x + this.bendOut.x, baseY + l.y * sq, this.base.z);
      tmpQ.setFromEuler(tmpE.set(0, l.rotY, this.bendOut.tilt, 'ZYX'));
      tmpS.set(sxz * punch, sq * (punch > 1 ? 1 + (punch - 1) * 0.3 : 1), sxz * punch);
      tmpM.compose(tmpP, tmpQ, tmpS);
      const tint = l.spoiled ? SPOILED_TINT : l.charred ? CHAR_TINT : WHITE;
      tmpC.copy(tint);
      if (l.flash > 0) tmpC.lerp(l.flashColor, Math.min(1, l.flash / 0.25) * 0.8).multiplyScalar(1 + l.flash);
      if (l.age < 0.12) tmpC.multiplyScalar(1 + (0.12 - l.age) * 5);
      r.push(variantFor(l.kind, l.cook), tmpM, tmpC);
      const baseH = INGREDIENTS[l.kind].height;
      if (l.melt) {
        tmpP.y = baseY + (l.y + baseH) * sq;
        tmpM.compose(tmpP, tmpQ, tmpS);
        r.push('melt', tmpM, l.spoiled ? SPOILED_TINT : WHITE);
      }
      if (l.sauce) {
        tmpP.y = baseY + (l.y + baseH + (l.melt ? MELT_HEIGHT : 0)) * sq;
        tmpQ.setFromEuler(tmpE.set(0, l.rotY * 1.7, this.bendOut.tilt, 'ZYX'));
        tmpM.compose(tmpP, tmpQ, tmpS);
        r.push('sauce', tmpM, WHITE);
      }
    }
    // flyers: arc from origin to (moving) top
    for (let i = 0; i < this.flyers.length; i++) {
      const f = this.flyers[i];
      if (f.delay > 0) continue;
      const t = Math.min(1, f.t / f.dur);
      const e = t * t * (3 - 2 * t);
      const ty = this.flyerTargetY(i);
      this.bend(ty, this.bendOut);
      const tx = this.base.x + this.bendOut.x;
      const tz = this.base.z;
      const arc = Math.sin(t * Math.PI) * BALANCE.stack.flyArc;
      tmpP.set(
        f.from.x + (tx - f.from.x) * e,
        f.from.y + (baseY + ty - f.from.y) * e + arc,
        f.from.z + (tz - f.from.z) * e,
      );
      tmpQ.setFromEuler(tmpE.set(Math.sin(t * Math.PI) * 0.9, f.rotY + f.spin * f.t, Math.sin(t * Math.PI * 2) * 0.3));
      const s = 0.85 + 0.15 * e;
      tmpS.set(s, s, s);
      tmpM.compose(tmpP, tmpQ, tmpS);
      r.push(variantFor(f.kind, f.cook), tmpM);
    }
    for (const d of this.debris) {
      const s = Math.min(1, d.life * 2.5);
      tmpQ.setFromEuler(d.rot);
      tmpS.set(s, s, s);
      tmpM.compose(d.pos, tmpQ, tmpS);
      r.push(d.variant, tmpM, d.tint);
    }
  }

  get flyerCount(): number { return this.flyers.length; }
}
