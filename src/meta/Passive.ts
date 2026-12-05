// Passive (online) and offline business income with the anti-exploit rules from GAME_DESIGN.md.
// UI-free. All clocks and storage are injectable so the logic is unit-testable.
// v0.3 (Food Empire Rush): Game passes `onlineAccrual: false` (the EmpireSim itself earns online, one credit per
// sale: no double credit) and `offline` = empire.ts OFFLINE (factor × the sustainable automated $/min, capped,
// nothing below minAwaySec). The claim token, high-water clock and tab lock are unchanged.
//
// Usage: const p = new Passive({ save, incomePerMin: () => empire.incomePerMin(), onCredit });
//        const offline = p.start(document.visibilityState === 'visible');  // once, after load
//        p.update();            // every frame (or every ~250 ms) in every game state
//        p.onHide() / p.onShow() on visibilitychange; p.onHide() on pagehide
//        p.claim(seq)           // from the offline popup; p.flush() on results/empire screens

import type { Save, PendingOffline } from '../core/Save';
import type { Platform } from '../platform/Platform';
import { PASSIVE } from '../config/economy';

export const LOCK_KEY = 'burgerTower.lock';

export type OfflineKind = 'none' | 'tooShort' | 'rollback' | 'locked' | 'silent' | 'claim';

export interface OfflineResult {
  kind: OfflineKind;
  /** 'silent': $ credited now. 'claim': $ in the pending token (incl. any earlier unclaimed amount). */
  amount: number;
  /** Absence used for the payout (capped). For 'claim': total away time in the pending token. */
  awayMs: number;
  /** 'claim' only: pass to claim(). */
  seq?: number;
}

export interface PassiveDeps {
  save: Save;
  /** Online passive $/min before the safety cap (Empire.incomePerMin). */
  incomePerMin: () => number;
  /** Monotonic ms clock (default performance.now). */
  monoNow?: () => number;
  /** Wall-clock ms (default Date.now). */
  wallNow?: () => number;
  /** Storage for the cross-tab lock (pass the Platform; default localStorage). */
  storage?: Pick<Platform, 'getItem' | 'setItem'>;
  /** Unique id of this tab/session. */
  tabId?: string;
  /** Whole dollars just added to save.data.money by online accrual or a silent offline credit. */
  onCredit?: (amount: number) => void;
  /** This tab took the lock over from another tab and reloaded the save from storage. */
  onExternalReload?: () => void;
  /** Online accrual (v0.2 passive income). Default true; v0.3 passes false. */
  onlineAccrual?: boolean;
  /** Offline rule override (v0.3 empire.ts OFFLINE): share of the rate, cap, minimum absence (no popup below it). */
  offline?: { factor: number; capHours: number; minAwaySec: number };
}

const A = PASSIVE.antiExploit;
const O = PASSIVE.offline;
const STEP_MAX_MS = A.maxOnlineStepSec * 1000;
const CREDIT_MS = PASSIVE.autoCreditSec * 1000;
const HEARTBEAT_MS = A.heartbeatSec * 1000;
const LOCK_REFRESH_MS = A.sessionLockStaleMs / 4;

function defaultStorage(): Pick<Platform, 'getItem' | 'setItem'> {
  return {
    getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  };
}

export class Passive {
  private save: Save;
  private incomeFn: () => number;
  private mono: () => number;
  private wall: () => number;
  private storage: Pick<Platform, 'getItem' | 'setItem'>;
  readonly tabId: string;
  private onCredit?: (amount: number) => void;
  private onExternalReload?: () => void;
  private online: boolean;
  private factor: number;
  private capMs: number;
  private minCreditMs: number;
  private minPopupMs: number;

  private visible = false;
  private held = false;
  /** Lock was seen held by another tab since we last held it → reload save before writing. */
  private lostToOther = false;
  private lastMono = 0;
  private creditT = 0;
  private heartbeatT = 0;
  private lockT = 0;

  constructor(deps: PassiveDeps) {
    this.save = deps.save;
    this.incomeFn = deps.incomePerMin;
    this.mono = deps.monoNow ?? (() => performance.now());
    this.wall = deps.wallNow ?? (() => Date.now());
    this.storage = deps.storage ?? defaultStorage();
    this.tabId = deps.tabId ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.onCredit = deps.onCredit;
    this.onExternalReload = deps.onExternalReload;
    this.online = deps.onlineAccrual ?? true;
    const off = deps.offline;
    this.factor = off ? off.factor : O.efficiency;
    this.capMs = (off ? off.capHours : O.offlineCapHours) * 3600_000;
    this.minCreditMs = (off ? off.minAwaySec : O.minAwaySecToCredit) * 1000;
    this.minPopupMs = (off ? off.minAwaySec : O.minAwaySecForPopup) * 1000;
  }

  // ------------------------------------------------------------ rates

  /** Online $/min actually paid (safety cap applied when enabled in config). */
  ratePerMin(): number {
    let r = this.incomeFn();
    if (!Number.isFinite(r) || r < 0) return 0;
    const cap = PASSIVE.safetyCap;
    if (cap.enabled) {
      const active = this.save.activePerMin;
      if (active > 0) r = Math.min(r, active * cap.maxShareOfActive);
    }
    return r;
  }

  offlineRatePerMin(): number { return this.ratePerMin() * this.factor; }

  /** Offline cap in hours (UI). */
  get capHours(): number { return this.capMs / 3600_000; }

  /** Max offline payout at the current rate (for UI: "up to $X / 4 h"). */
  offlineCapAmount(): number { return Math.floor((this.offlineRatePerMin() / 60000) * this.capMs); }

  get pending(): PendingOffline | null { return this.save.data.passive.pending; }
  get hasLock(): boolean { return this.held; }
  get isVisible(): boolean { return this.visible; }

  // ------------------------------------------------------------ lifecycle

  /** Call once after the save is loaded. Returns the offline result for this load. */
  start(visible = true): OfflineResult {
    this.lastMono = this.mono();
    if (!visible) {
      this.visible = false;
      return { kind: 'none', amount: 0, awayMs: 0 };
    }
    return this.onShow();
  }

  /** Tab became visible (or the game started visible): take the lock and settle the absence. */
  onShow(): OfflineResult {
    this.visible = true;
    this.lastMono = this.mono();
    this.creditT = 0;
    this.heartbeatT = 0;
    this.lockT = 0;
    if (!this.tryLock()) return { kind: 'locked', amount: 0, awayMs: 0 };
    return this.settleOffline();
  }

  /** Tab hidden / pagehide: credit what accrued, save lastSeen, release the lock. */
  onHide(): void {
    if (this.visible) this.accrue();
    this.visible = false;
    if (!this.held) return;
    this.creditWhole(false);
    this.stamp(this.wall());
    this.save.write();
    this.releaseLock();
  }

  /** Call every frame (any game state). Cheap: no allocations unless writing. */
  update(): void {
    if (!this.visible) { this.lastMono = this.mono(); return; }
    const step = this.accrue();
    this.lockT += step;
    if (this.lockT >= LOCK_REFRESH_MS) {
      this.lockT = 0;
      const wasHeld = this.held;
      if (!this.tryLock()) return;
      if (!wasHeld) { this.settleOffline(); return; }
    }
    if (!this.held) return;
    this.creditT += step;
    this.heartbeatT += step;
    if (this.heartbeatT >= HEARTBEAT_MS) {
      this.heartbeatT = 0;
      this.stamp(this.wall());
      if (this.creditT >= CREDIT_MS) { this.creditT = 0; this.creditWhole(false); }
      this.save.write();
    } else if (this.creditT >= CREDIT_MS) {
      this.creditT = 0;
      this.creditWhole(true);
    }
  }

  /** Credit accrued whole dollars right now (results / empire screens). Returns the amount. */
  flush(): number {
    if (this.visible) this.accrue();
    if (!this.held) return 0;
    this.creditT = 0;
    return this.creditWhole(true);
  }

  /** Credits the pending offline claim once. Returns the amount credited (0 if invalid/already claimed). */
  claim(seq: number): number {
    const p = this.save.data.passive;
    const pend = p.pending;
    if (!pend || pend.seq !== seq || seq <= p.lastClaimedSeq) return 0;
    p.lastClaimedSeq = seq;
    p.pending = null;
    this.save.addMoney(pend.amount);
    this.save.write();
    return pend.amount;
  }

  /** Release the lock (e.g. before unload). */
  dispose(): void { this.onHide(); }

  // ------------------------------------------------------------ internals

  /** Adds the clamped monotonic step to the remainder; returns the step in ms. */
  private accrue(): number {
    const t = this.mono();
    let step = t - this.lastMono;
    this.lastMono = t;
    if (!(step > 0)) return 0;
    if (step > STEP_MAX_MS) step = STEP_MAX_MS;
    if (this.held && this.online) {
      const add = (this.ratePerMin() / 60000) * step;
      if (add > 0) this.save.data.passive.remainder += add;
    }
    return step;
  }

  private creditWhole(write: boolean): number {
    const p = this.save.data.passive;
    const whole = Math.floor(p.remainder + 1e-6); // absorb float drift of many small steps
    if (whole < 1) return 0;
    p.remainder = Math.max(0, p.remainder - whole);
    this.save.addMoney(whole);
    if (write) this.save.write();
    this.onCredit?.(whole);
    return whole;
  }

  private stamp(now: number): void {
    if (!Number.isFinite(now) || now <= 0) return;
    const p = this.save.data.passive;
    p.lastSeenWallMs = now;
    if (now > p.highWaterWallMs) p.highWaterWallMs = now;
  }

  /** Offline settlement for the absence since max(lastSeen, highWater). Writes once. */
  private settleOffline(): OfflineResult {
    const p = this.save.data.passive;
    const now = this.wall();
    const ref = Math.max(p.lastSeenWallMs, p.highWaterWallMs);
    const delta = now - ref;
    let res: OfflineResult;
    if (ref <= 0 || !Number.isFinite(delta)) {
      res = { kind: 'none', amount: 0, awayMs: 0 }; // first session / migrated save
    } else if (delta < 0) {
      // Clock behind the high-water mark: pay nothing; highWater never moves back.
      res = { kind: delta < -A.rollbackToleranceMs ? 'rollback' : 'none', amount: 0, awayMs: 0 };
    } else if (delta < this.minCreditMs) {
      res = { kind: 'tooShort', amount: 0, awayMs: delta };
    } else {
      const away = Math.min(delta, this.capMs);
      const perMs = this.offlineRatePerMin() / 60000;
      if (away < this.minPopupMs) {
        p.remainder += perMs * away;
        this.stamp(now);
        const credited = this.creditWhole(false);
        this.save.write();
        // An older unclaimed token still wins the popup; the silent $ went through onCredit.
        if (p.pending) return { kind: 'claim', amount: p.pending.amount, awayMs: p.pending.awayMs, seq: p.pending.seq };
        return { kind: 'silent', amount: credited, awayMs: away };
      }
      // Claim token, merged with any unclaimed one; total away time stays within the cap.
      const prev = p.pending;
      const prevAway = prev ? prev.awayMs : 0;
      const addAway = Math.max(0, Math.min(away, this.capMs - prevAway));
      const amount = (prev ? prev.amount : 0) + Math.floor(perMs * addAway);
      p.seq += 1;
      p.pending = { seq: p.seq, amount, awayMs: prevAway + addAway };
      this.stamp(now);
      this.save.write(); // token + lastSeen/highWater in the same write
      return { kind: 'claim', amount, awayMs: prevAway + addAway, seq: p.seq };
    }
    this.stamp(now);
    this.save.write();
    if (p.pending) return { kind: 'claim', amount: p.pending.amount, awayMs: p.pending.awayMs, seq: p.pending.seq };
    return res;
  }

  // ------------------------------------------------------------ cross-tab lock

  private readLock(): { id: string; t: number } | null {
    try {
      const raw = this.storage.getItem(LOCK_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw) as { id?: unknown; t?: unknown };
      if (typeof v.id !== 'string' || typeof v.t !== 'number' || !Number.isFinite(v.t)) return null;
      return { id: v.id, t: v.t };
    } catch {
      return null;
    }
  }

  /** Takes/refreshes the lock unless another tab holds a fresh one. */
  private tryLock(): boolean {
    const now = this.wall();
    const l = this.readLock();
    const fresh = l !== null && l.id !== '' && Math.abs(now - l.t) < A.sessionLockStaleMs;
    if (l && fresh && l.id !== this.tabId) {
      this.held = false;
      this.lostToOther = true;
      return false;
    }
    this.storage.setItem(LOCK_KEY, JSON.stringify({ id: this.tabId, t: now }));
    const check = this.readLock();
    this.held = check !== null && check.id === this.tabId;
    if (this.held && this.lostToOther) {
      // Another tab may have written progress meanwhile: never overwrite it with stale data.
      this.lostToOther = false;
      this.save.load();
      this.onExternalReload?.();
    }
    return this.held;
  }

  private releaseLock(): void {
    const l = this.readLock();
    if (l && l.id === this.tabId) this.storage.setItem(LOCK_KEY, JSON.stringify({ id: '', t: 0 }));
    this.held = false;
  }
}
