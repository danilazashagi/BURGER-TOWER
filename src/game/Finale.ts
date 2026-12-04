// Finish sequence actors (visual only): customers walk in, the drawn tower splits into wrapped portions that fly
// to them, they receive / cheer / pay, the coins go to the HUD (Game.onPay) and they walk out. The payout is
// computed by Game exactly as before; this only distributes it over the customers (shares sum to the total).
// Deterministic under debugStep (no wall clock); allocation-free per frame (pooled state, temp vectors).

import * as THREE from 'three';
import { FEEL, KIND_FX_COLOR } from '../config/feel';
import type { SfxId } from '../audio/Audio';
import type { Particles } from '../render/Particles';
import { MAX_CUSTOMERS, type Actor, type FinishProps } from '../render/FinishProps';
import type { Stack } from './Stack';
import { PLATE_TOP } from '../render/IngredientModels';

const STEP_TIME = 0.28; // s of the step-up toward the counter
const enum St { Off, Enter, Wait, Step, Receive, Cheer, Pay, Leave, Gone }
const enum Pt { Off, Pop, Hop, Tray, Fly, Held }

interface Cust {
  a: Actor; slot: number; st: St; t: number;
  path: THREE.Vector3[]; pn: number; pi: number; delay: number;
  faceY: number; served: boolean; paid: boolean; share: number; portion: number; leaveT: number;
  step: THREE.Vector3;
  /** TALL admire beat: head bone (looks up at the tower), its animated pose before the tilt, cheer timing. */
  head: THREE.Object3D | null; headQ: THREE.Quaternion; tilted: boolean; cheerAt: number; cheerEnd: number;
}
interface Portion { st: Pt; t: number; cust: number; from: THREE.Vector3; pos: THREE.Vector3; spin: number; tray: THREE.Vector3 }
interface Coin { life: number; pos: THREE.Vector3; vel: THREE.Vector3; rot: number; spin: number }

export interface FinaleHooks {
  /** A customer pays its share; `at` = world position of the hand. */
  onPay(share: number, at: THREE.Vector3): void;
  sfx(id: SfxId, fallback: SfxId | null): void;
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();
const tmpQ2 = new THREE.Quaternion();
const tmpAx = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const smooth = (k: number) => { const u = Math.min(1, Math.max(0, k)); return u * u * (3 - 2 * u); };
const easeOutBack = (k: number) => { const c = 1.9; const u = Math.min(1, k) - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Customers served (visual only): grows with the real layer count, the recipes and the burger's multiplier. */
export function customersFor(layers: number, recipes: number, burgerMult: number): number {
  const S = FEEL.finish.serve;
  const n = S.base + layers / S.layersPer + S.recipeWeight * Math.min(recipes, S.recipeMax) + (burgerMult >= S.qualityAt ? S.qualityBonus : 0);
  return Math.max(S.min, Math.min(S.max, Math.round(n)));
}

export class Finale {
  /** World position of the zone origin (FinishProps local space). */
  readonly origin = new THREE.Vector3();
  private cust: Cust[] = [];
  private portions: Portion[] = [];
  private coins: Coin[] = [];
  private t = 0;
  private n = 0;
  private serving = false;
  private serveT = 0;
  private launched = 0;
  private nextLaunch = 0;
  private bounds: number[] = [];
  private lastCoinT = -1;
  private paidCount = 0;
  private workerMode = '';
  private lastLaunchT = -1;
  /** TALL admire beat (see admire()): size factor, current head tilt, worker step-back (current / target). */
  private admireZ = 0;
  private lookAmt = 0;
  private workerOff = 0;
  private workerOffTarget = 0;
  /** Seconds since the last portion left the burger (the empty plate then pops away), or -1. */
  get plateOut(): number { return this.serving && this.launched >= this.n && this.lastLaunchT >= 0 ? this.t - this.lastLaunchT : -1; }
  /** Customers served this finish (0 before begin()). */
  get served(): number { return this.n; }

  constructor(private zone: FinishProps, private stack: Stack, private particles: Particles, private hooks: FinaleHooks) {
    for (let i = 0; i < MAX_CUSTOMERS; i++) {
      this.portions.push({ st: Pt.Off, t: 0, cust: -1, from: new THREE.Vector3(), pos: new THREE.Vector3(), spin: 0, tray: new THREE.Vector3() });
    }
    for (let i = 0; i < 40; i++) this.coins.push({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: 0, spin: 0 });
  }

  /** Level load: the zone sits at `origin`; a few customers already wait at the counter, the worker idles. */
  reset(): void {
    const A = this.zone.anchors;
    this.t = 0; this.n = 0; this.serving = false; this.launched = 0; this.lastCoinT = -1; this.paidCount = 0;
    this.admireZ = 0; this.lookAmt = 0; this.workerOff = 0; this.workerOffTarget = 0;
    this.zone.group.position.copy(this.origin);
    this.cust.length = 0;
    this.zone.customers.forEach((a, i) => {
      const c: Cust = {
        a, slot: i, st: St.Off, t: 0, path: Array.from({ length: MAX_CUSTOMERS + 3 }, () => new THREE.Vector3()), pn: 0, pi: 0, delay: 0,
        faceY: A.queueRotY[i] ?? 0, served: false, paid: false, share: 0, portion: -1, leaveT: 0, step: new THREE.Vector3(),
        head: a.root.getObjectByName('head') ?? null, headQ: new THREE.Quaternion(), tilted: false, cheerAt: -1, cheerEnd: -1,
      };
      this.cust.push(c);
      a.root.visible = false;
      if (i < FEEL.finish.preQueue) this.place(c);
    });
    for (const p of this.portions) p.st = Pt.Off;
    for (const c of this.coins) c.life = 0;
    const w = this.zone.worker;
    if (w) {
      w.root.position.copy(A.worker);
      w.root.rotation.y = A.workerRotY;
      w.root.visible = true;
      w.play('w_idle', false, 0);
    }
    this.workerMode = 'w_idle';
    this.syncInstances();
  }

  private place(c: Cust): void {
    const A = this.zone.anchors;
    c.a.root.visible = true;
    c.a.root.position.copy(A.queue[c.slot]);
    c.a.root.rotation.y = A.queueRotY[c.slot];
    c.st = St.Wait; c.t = 0;
    c.a.play('idle', false, 0);
    // desync the idle loops
    c.a.mixer.setTime((c.slot * 0.37) % 2);
  }

  /** Outward direction of a queue slot (away from the handoff, xz). */
  private outDir(slot: number, out: THREE.Vector3): THREE.Vector3 {
    const A = this.zone.anchors;
    out.copy(A.queue[slot]).sub(A.handoff);
    out.y = 0;
    if (out.lengthSq() < 1e-6) out.set(0, 0, -1);
    return out.normalize();
  }

  /** The finish line: `n` customers will be served (newcomers walk in now). */
  begin(n: number): void {
    const F = FEEL.finish;
    const A = this.zone.anchors;
    this.n = Math.max(1, Math.min(MAX_CUSTOMERS, n));
    let k = 0;
    // newcomers join at the queue tail and walk up the line to their slot in single file: the one going
    // farthest (the lowest free slot) leads, the others follow `enterStagger` apart and stop earlier
    for (let i = 0; i < this.cust.length; i++) {
      const c = this.cust[i];
      c.served = i < this.n;
      c.share = 0;
      if (!c.served || c.st !== St.Off) continue;
      let pn = 0;
      c.path[pn++].copy(A.entry);
      for (let s = MAX_CUSTOMERS - 1; s >= i; s--) c.path[pn++].copy(A.queue[s]);
      c.pn = pn; c.pi = 1;
      c.delay = k++ * F.enterStagger;
      c.st = St.Enter; c.t = 0;
      c.a.root.position.copy(A.entry);
      c.a.root.visible = c.delay <= 0;
      c.a.root.rotation.y = Math.atan2(c.path[1].x - A.entry.x, c.path[1].z - A.entry.z);
      c.a.play('walk', false, 0, F.walkSpeed / c.a.walkRef);
    }
  }

  /** The payout is known: split it over the served customers (integer shares summing exactly to `total`). */
  setTotal(total: number): void {
    const n = this.n || 1;
    for (let i = 0; i < this.cust.length; i++) {
      const c = this.cust[i];
      c.share = c.served ? Math.floor(total / n) + (i < total % n ? 1 : 0) : 0;
    }
  }

  /**
   * TALL mode, big tower (z > 0): right after the bun lands the waiting queue looks up at the tower and cheers, and
   * the worker steps back from the belt end (scale reference for the camera). Visual only; undone by the serve.
   */
  admire(z: number): void {
    const TF = FEEL.tall.finish;
    this.admireZ = z;
    this.workerOffTarget = TF.workerStep * z;
    for (const c of this.cust) if (c.st === St.Wait) c.cheerAt = this.t + 0.05 + c.slot * 0.07;
  }

  /** The burger stands on the handoff: split it into n portions (display entries from the top down). */
  startServe(): void {
    if (this.serving) return;
    this.serving = true;
    this.workerOffTarget = 0;
    this.serveT = this.t;
    const D = this.stack.disp.length;
    const n = Math.min(this.n, D);
    this.n = n;
    this.bounds.length = 0;
    for (let k = 0; k <= n; k++) this.bounds.push(Math.round((D * (n - k)) / n));
    this.launched = 0;
    this.lastLaunchT = -1;
    this.nextLaunch = this.t + FEEL.finish.serveDelay;
    this.workerPlay('w_present', true);
    // anticipation: the burger squashes down and steams before it bursts into portions
    this.stack.squashKick(FEEL.finish.anticipation);
    const b = this.stack.base;
    this.particles.steam(b.x, b.y + PLATE_TOP + this.stack.drawnHeight * 0.6, b.z, 2, 0.16, 0.8);
  }

  private workerPlay(name: string, once: boolean): void {
    const w = this.zone.worker;
    if (!w) return;
    this.workerMode = name;
    w.play(name, once, 0.12);
  }

  /** Every served customer has paid and the last coin is on its way. */
  get finished(): boolean {
    return this.serving && this.paidCount >= this.n && this.t - this.lastCoinT >= FEEL.finish.resultsDelay;
  }

  /** Skip: the rest of the burger is served at once (no coins: Game settles the money), customers walk out. */
  skip(): void {
    this.serving = true;
    this.stack.drawLimit = 0;
    for (let i = 0; i < this.cust.length; i++) {
      const c = this.cust[i];
      if (!c.served) continue;
      if (c.portion < 0) {
        const p = this.portions[i];
        p.st = Pt.Held; p.cust = i; c.portion = i;
      } else this.portions[c.portion].st = Pt.Held;
      if (!c.paid) { c.paid = true; this.paidCount++; }
      if (c.st === St.Off) this.place(c);
      if (c.st !== St.Leave && c.st !== St.Gone) this.leave(c);
    }
    this.launched = this.n;
    this.lastLaunchT = this.t - 10;
    this.lastCoinT = -1e9;
    this.workerPlay('w_wave', false);
  }

  private leave(c: Cust): void {
    const A = this.zone.anchors;
    // up the line (the customers in front left first), then off past the front of the counter
    let pn = 0;
    c.path[pn++].copy(c.a.root.position);
    for (let s = c.slot - 1; s >= 0; s--) c.path[pn++].copy(A.queue[s]);
    c.path[pn++].copy(A.exit);
    c.pn = pn; c.pi = 1; c.delay = 0;
    c.st = St.Leave; c.t = 0; c.leaveT = this.t;
    c.a.root.visible = true;
    c.a.play('walk', false, 0.2, FEEL.finish.walkSpeed / c.a.walkRef);
  }

  /** Walks along the path; true when the last waypoint is reached. */
  private walk(c: Cust, dt: number): boolean {
    const F = FEEL.finish;
    const p = c.a.root.position;
    let left = F.walkSpeed * dt;
    while (left > 0 && c.pi < c.pn) {
      const w = c.path[c.pi];
      tmpV.copy(w).sub(p); tmpV.y = 0;
      const d = tmpV.length();
      if (d <= left) { p.x = w.x; p.z = w.z; left -= d; c.pi++; continue; }
      p.addScaledVector(tmpV, left / d);
      left = 0;
      this.turn(c, Math.atan2(tmpV.x, tmpV.z), dt);
    }
    return c.pi >= c.pn;
  }

  private turn(c: Cust, target: number, dt: number): void {
    const r = c.a.root.rotation;
    r.y += wrapPi(target - r.y) * (1 - Math.exp(-FEEL.finish.turnRate * dt));
  }

  /** Per frame. `active` = the zone is near enough to be seen (mixers only run then). */
  update(dt: number, active: boolean): void {
    this.t += dt;
    if (!active) return;
    const F = FEEL.finish;
    const A = this.zone.anchors;
    // ---- launches (front customers first; a late newcomer is waited for)
    if (this.serving && this.launched < this.n && this.t >= this.nextLaunch) {
      const c = this.cust[this.launched];
      // a newcomer on its last leg can be served already: the portion homes to the hand and lands after it arrives
      const near = c.st === St.Enter && c.delay <= 0 && c.pi === c.pn - 1 && c.a.root.position.distanceTo(c.path[c.pi]) < F.walkSpeed * F.flyTime;
      if (c.st === St.Wait || near) {
        this.launch(this.launched);
        this.launched++;
        this.nextLaunch = this.t + Math.min(F.gapMax, Math.max(F.gapMin, F.gapSpan / this.n));
        if (this.launched >= this.n) this.hooks.sfx('serve_done', null);
      }
    }
    // ---- worker: present once, serve per launch, then wave
    const w = this.zone.worker;
    if (w && this.serving && this.workerMode !== 'w_wave' && this.launched >= this.n && this.t - this.nextLaunch > 0.5) this.workerPlay('w_wave', false);
    // ---- customers
    for (let i = 0; i < this.cust.length; i++) {
      const c = this.cust[i];
      if (c.st === St.Off || c.st === St.Gone) continue;
      c.t += dt;
      switch (c.st) {
        case St.Enter:
          if (c.delay > 0) { c.delay -= dt; c.a.root.visible = c.delay <= 0; break; }
          if (this.walk(c, dt)) {
            c.st = St.Wait; c.t = 0; c.a.play('idle', false, 0.2);
            // served on the way in: step up for the portion that is already flying
            if (c.portion >= 0 && this.portions[c.portion].st !== Pt.Off) { c.st = St.Step; c.a.play('walk', false, 0.1, F.stepUp / STEP_TIME / c.a.walkRef); }
          }
          break;
        case St.Wait:
          this.turn(c, A.queueRotY[c.slot], dt);
          if (c.cheerAt >= 0 && this.t >= c.cheerAt) { c.cheerAt = -1; c.a.play('cheer', true, 0.12); c.cheerEnd = this.t + (c.a.duration('cheer') || 1); }
          if (c.cheerEnd >= 0 && this.t >= c.cheerEnd) { c.cheerEnd = -1; if (c.a.curName === 'cheer') c.a.play('idle', false, 0.25); }
          break;
        case St.Step: {
          const k = smooth(c.t / STEP_TIME);
          c.a.root.position.lerpVectors(A.queue[c.slot], c.step, k);
          this.turn(c, A.queueRotY[c.slot], dt);
          if (c.t > STEP_TIME && c.a.curName === 'walk') c.a.play('idle', false, 0.12);
          break;
        }
        case St.Receive:
          if (c.t >= F.receiveTime) { c.st = St.Cheer; c.t = 0; c.a.play('cheer', true, 0.1, c.a.duration('cheer') / F.cheerTime || 1); this.hooks.sfx('cheer', null); }
          break;
        case St.Cheer:
          if (c.t >= F.cheerTime) { c.st = St.Pay; c.t = 0; c.a.play('pay', true, 0.1, c.a.duration('pay') / F.payTime || 1); }
          break;
        case St.Pay:
          if (!c.paid && c.t >= F.coinAt) this.pay(c);
          if (c.t >= F.payTime) {
            // single file: wait until the customer ahead has walked a body length up the line
            const ahead = c.slot > 0 ? this.cust[c.slot - 1] : null;
            const free = !ahead || !ahead.served || ahead.st === St.Gone
              || (ahead.st === St.Leave && this.t - ahead.leaveT >= F.leaveSpacing / F.walkSpeed);
            if (free) this.leave(c);
            else if (c.a.curName === 'pay') c.a.play('idle', false, 0.25);
          }
          break;
        case St.Leave:
          if (this.walk(c, dt)) { c.st = St.Gone; c.a.root.visible = false; if (c.portion >= 0) this.portions[c.portion].st = Pt.Off; }
          break;
        default: break;
      }
      if (c.tilted) { c.head!.quaternion.copy(c.headQ); c.tilted = false; }
      c.a.mixer.update(dt);
      if (this.lookAmt > 1e-3 && c.head && (c.st === St.Wait || c.st === St.Step)) this.lookUp(c);
    }
    // TALL admire: the queue's look up eases in after the landing and back down once portions fly
    if (this.admireZ > 0 || this.lookAmt > 0) {
      const target = this.admireZ > 0 && (!this.serving || this.t - this.serveT < 0.4) ? FEEL.tall.finish.lookUp * this.admireZ : 0;
      this.lookAmt += (target - this.lookAmt) * (1 - Math.exp(-6 * dt));
      if (this.lookAmt < 1e-3 && target === 0) this.lookAmt = 0;
    }
    if (w && (this.workerOff !== 0 || this.workerOffTarget !== 0)) {
      this.workerOff += (this.workerOffTarget - this.workerOff) * (1 - Math.exp(-8 * dt));
      if (Math.abs(this.workerOff) < 1e-3 && this.workerOffTarget === 0) this.workerOff = 0;
      // away from the belt end (the hand-off), in the floor plane
      tmpV.copy(A.worker).sub(A.handoff); tmpV.y = 0;
      if (tmpV.lengthSq() > 1e-6) tmpV.normalize();
      w.root.position.copy(A.worker).addScaledVector(tmpV, this.workerOff);
    }
    if (w) w.mixer.update(dt);
    this.zone.group.updateMatrixWorld(true);
    // ---- portions
    for (let i = 0; i < this.portions.length; i++) {
      const p = this.portions[i];
      if (p.st === Pt.Off) continue;
      p.t += dt;
      const c = this.cust[p.cust];
      if (p.st === Pt.Pop && p.t >= F.popTime) { p.st = Pt.Hop; p.t = 0; }
      if (p.st === Pt.Hop) {
        // a little spinning hop off the burger onto the serving tray at the counter edge
        const u = Math.min(1, p.t / F.trayTime);
        p.pos.lerpVectors(p.from, p.tray, smooth(u)).addScaledVector(UP, Math.sin(Math.PI * u) * F.trayArc);
        if (u >= 1) {
          p.st = Pt.Tray; p.t = 0;
          p.pos.copy(p.tray);
          tmpV.copy(p.tray).add(this.origin);
          this.particles.dust(tmpV.x, tmpV.y + 0.05, tmpV.z, '#fff4e0', 5, 0.35, 0.09);
        }
      }
      if (p.st === Pt.Tray && p.t >= F.trayHold) { p.st = Pt.Fly; p.t = 0; p.from.copy(p.tray); }
      if (p.st === Pt.Fly) {
        this.handLocal(c, tmpV2);
        const u = Math.min(1, p.t / F.flyTime);
        const e = u * u * (3 - 2 * u);
        p.pos.lerpVectors(p.from, tmpV2, e).addScaledVector(UP, Math.sin(Math.PI * u) * F.flyArc);
        if (u >= 1) {
          p.st = Pt.Held; p.t = 0;
          c.st = St.Receive; c.t = 0;
          c.a.play('receive', true, 0.08, c.a.duration('receive') / F.receiveTime || 1);
          tmpV.copy(p.pos).add(this.origin);
          this.particles.sparkle(tmpV.x, tmpV.y + 0.3, tmpV.z, '#fff3a0', 8, 2.4);
        }
      }
      if (p.st === Pt.Held) this.handLocal(c, p.pos);
    }
    // ---- coins
    for (const k of this.coins) {
      if (k.life <= 0) continue;
      k.life -= dt;
      k.vel.y -= 14 * dt;
      k.pos.addScaledVector(k.vel, dt);
      k.rot += k.spin * dt;
    }
    this.syncInstances();
  }

  /** Tilts a customer's head bone up by lookAmt about the figure's own right axis (after the mixer pose). */
  private lookUp(c: Cust): void {
    const h = c.head!;
    c.headQ.copy(h.quaternion);
    const ry = c.a.root.rotation.y;
    tmpAx.set(Math.cos(ry), 0, -Math.sin(ry));
    if (h.parent) { h.parent.getWorldQuaternion(tmpQ2); tmpAx.applyQuaternion(tmpQ2.invert()); }
    h.quaternion.premultiply(tmpQ2.setFromAxisAngle(tmpAx.normalize(), -this.lookAmt));
    c.tilted = true;
  }

  /** Portion rest point at a customer's hand (local space). */
  private handLocal(c: Cust, out: THREE.Vector3): THREE.Vector3 {
    const h = c.a.hand ?? c.a.root;
    h.getWorldPosition(out).sub(this.origin);
    if (!c.a.hand) out.y += 1.0;
    out.y -= 0.12;
    return out;
  }

  private launch(i: number): void {
    const F = FEEL.finish;
    const c = this.cust[i];
    const p = this.portions[i];
    const lo = this.bounds[i + 1], hi = this.bounds[i];
    // the section [lo, hi) of the drawn tower vanishes into a wrapped portion at its centre
    const D = this.stack.disp;
    this.stack.drawLimit = lo;
    const y0 = D[lo]?.vy ?? 0;
    const top = D[hi - 1] ? D[hi - 1].vy + D[hi - 1].h : y0 + 0.3;
    const b = this.stack.base;
    p.from.set(b.x, b.y + PLATE_TOP + (y0 + top) * 0.5 - 0.2, b.z).sub(this.origin);
    p.pos.copy(p.from);
    p.st = Pt.Pop; p.t = 0; p.cust = i; p.spin = (i % 2 ? 1 : -1) * (5 + (i % 3));
    const T = FEEL.finish.tray, h = this.zone.anchors.handoff;
    p.tray.set(h.x + T[0] + ((i % 3) - 1) * 0.18, h.y + T[1], h.z + T[2]);
    this.lastLaunchT = this.t;
    c.portion = i;
    const wx = b.x, wy = p.from.y + this.origin.y + 0.2, wz = b.z;
    const kind = D[Math.max(lo, hi - 2)]?.kind ?? D[lo]?.kind;
    if (kind) this.particles.crumbs(wx, wy, wz, KIND_FX_COLOR[kind], 8, 2.6, 0.06);
    this.particles.sparkle(wx, wy, wz, '#ffe066', 12, 3.4);
    this.particles.steam(wx, wy, wz, 1, 0.14, 0.4);
    this.particles.confettiBurst(wx, wy + 0.2, wz, 10, 3.5);
    this.hooks.sfx('serve', 'whoosh');
    // the customer steps up to take it, the worker hands it over
    this.outDir(c.slot, tmpV);
    c.step.copy(this.zone.anchors.queue[c.slot]).addScaledVector(tmpV, -F.stepUp);
    if (c.st === St.Wait) { c.st = St.Step; c.t = 0; c.a.play('walk', false, 0.1, F.stepUp / STEP_TIME / c.a.walkRef); }
    if (this.launched > 0 || this.t - this.serveT > 0.5) this.workerPlay('w_serve', true);
  }

  private pay(c: Cust): void {
    c.paid = true;
    this.paidCount++;
    this.lastCoinT = this.t;
    const h = c.a.hand ?? c.a.root;
    h.getWorldPosition(tmpV);
    this.hooks.onPay(c.share, tmpV);
    this.hooks.sfx('pay', 'coin');
    tmpV.sub(this.origin);
    tmpV.z += 0.35; // start just in front of the hand (camera side), clear of the head
    let n = 2;
    for (const k of this.coins) {
      if (k.life > 0) continue;
      k.life = 0.75;
      k.pos.copy(tmpV);
      // out of the hand toward the camera and to the side, not straight up past the customer's face
      k.vel.set((n - 1.5) * 2.2, 2.6 + n * 0.8, 3.4 + n * 0.5);
      k.rot = 0; k.spin = 14 + n * 3;
      if (--n === 0) break;
    }
    tmpV.add(this.origin);
    this.particles.sparkle(tmpV.x, tmpV.y + 0.2, tmpV.z, '#ffe066', 10, 3);
  }

  /** Instance buffers of portions + coins (local space). */
  private syncInstances(): void {
    let n = 0;
    const pm = this.zone.portions.meshes;
    for (const p of this.portions) {
      if (p.st === Pt.Off) continue;
      let s = 1, ry = 0, rx = 0;
      if (p.st === Pt.Pop) s = 0.35 + 0.75 * easeOutBack(p.t / FEEL.finish.popTime) * 0.9;
      else if (p.st === Pt.Hop) { ry = p.t * p.spin * 1.4; s = 1.0; }
      else if (p.st === Pt.Tray) { const k = Math.min(1, p.t / FEEL.finish.trayHold); s = 1 + 0.18 * Math.sin(Math.PI * k); ry = -0.4; }
      else if (p.st === Pt.Fly) { ry = p.t * p.spin; rx = Math.sin(p.t * 9) * 0.25; s = 1.1 - 0.1 * Math.min(1, p.t / FEEL.finish.flyTime); }
      else ry = -0.4;
      tmpM.compose(p.pos, tmpQ.setFromEuler(tmpE.set(rx, ry, 0)), tmpS.set(s, s, s));
      for (const m of pm) m.setMatrixAt(n, tmpM);
      n++;
    }
    for (const m of pm) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }
    n = 0;
    const cm = this.zone.coins.meshes;
    for (const k of this.coins) {
      if (k.life <= 0) continue;
      const s = Math.min(1, k.life * 4) * 1.4;
      tmpM.compose(k.pos, tmpQ.setFromEuler(tmpE.set(0, k.rot, 0)), tmpS.set(s, s, s));
      for (const m of cm) m.setMatrixAt(n, tmpM);
      n++;
    }
    for (const m of cm) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }
  }

  /** Dev: launches / payments so far and per-customer state. */
  debugTrace(): Record<string, number> {
    const o: Record<string, number> = { launched: this.launched, paid: this.paidCount, n: this.n, lastCoin: +this.lastCoinT.toFixed(2) };
    this.cust.forEach((c, i) => { o[`c${i}`] = c.st; });
    return o;
  }

}
