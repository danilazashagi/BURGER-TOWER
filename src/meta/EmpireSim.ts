// Food Empire Rush v0.3: the district-1 empire simulation. Pure, UI-free, deterministic (dt-stepped, no clocks,
// no randomness) and allocation-free per step. The scene (src/game/empire) mirrors its people / stocks and turns
// its events into visuals and sounds; it never changes the outcome.
//
// Flow: runs put boxes into the WAREHOUSE (`addProducts`) → the player stands in the warehouse pickup zone and boxes
// move into his arms one by one → in a business STOCK zone the matching boxes move onto free VITRINE slots →
// customers (only while the vitrine has stock: each reserves one item when it spawns) walk in, queue, buy one item
// every `saleSpeed` s and pay → money buys businesses / upgrades on floor pads (partial deposits saved).
// Workers carry warehouse → vitrine, auto-production fills the warehouse (big) or the vitrine (mini).
// Money is credited exactly once per sale; there is no other online income.
// Only the tab that holds the passive lock may call update() / pay().

import { BUSINESSES, EMPIRE_FEEL, GLOBAL_TRACKS, PRODUCTS, type BizId, type BizUpgradeKey, type GlobalUpgradeKey, type ProductId, type UpgradeTrack } from '../config/empire';
import { DISTRICT, PAD_SLOTS, inRect, type PadSlot } from '../config/districtLayout';
import { EMPIRE_SIM } from '../config/empireSim';
import { BIZ_IDS, PRODUCT_IDS, bizTrack, bizValue, clampEmpire, globalValue, trackValue, type EmpireState } from './EmpireState';

/** What the sim needs from the save (Save satisfies it; tests / the economy sim pass a scratch object). */
export interface SimSave {
  data: { money: number; totalEarned: number; empire: EmpireState };
  addMoney(amount: number): void;
  write(): void;
}

/** Visual / audio hooks (all optional). Indices are stable for the event's duration. */
export interface EmpireEvents {
  /** Warehouse → arms: the box landed at `stackIndex` of the carried stack. */
  pickup?(p: ProductId, stackIndex: number): void;
  /** Arms → vitrine: the box at `stackIndex` (removed; boxes above shift down) goes to vitrine `slot`. */
  place?(biz: BizId, p: ProductId, stackIndex: number, slot: number): void;
  /** A customer bought the item on vitrine `slot` (the last filled one) and paid `amount`. */
  sale?(biz: BizId, amount: number, slot: number, customer: number): void;
  customerSpawn?(biz: BizId, customer: number): void;
  customerLeave?(biz: BizId, customer: number): void;
  /** A worker loaded `n` boxes at the warehouse. */
  workerLoad?(biz: BizId, n: number): void;
  /** A worker put one box on vitrine `slot`. */
  workerPlace?(biz: BizId, slot: number): void;
  /** Auto-production made one item (into the warehouse, or onto vitrine `slot` for minis). */
  produced?(biz: BizId, where: 'warehouse' | 'vitrine', slot: number): void;
  /** A pad purchase completed. */
  built?(offer: Readonly<PadOffer>): void;
}

/** What a pad sells right now (mutable, refreshed in place; `on` false = the pad is hidden). */
export interface PadOffer {
  slot: PadSlot;
  on: boolean;
  /** Deposit key. */
  key: string;
  kind: 'buy' | 'track' | 'global';
  biz: BizId | null;
  track: BizUpgradeKey | GlobalUpgradeKey | null;
  name: string;
  unit: string;
  cost: number;
  deposit: number;
  /** Next level (1-based) and the track length; buy pads: 1 / 1. */
  level: number;
  maxLevel: number;
  /** Value once bought. */
  value: number;
}

export const PHASE = { off: 0, walk: 1, buy: 2, leave: 3 } as const;

/** A functional customer (pooled). */
export interface SimCustomer {
  phase: number;
  x: number;
  z: number;
  /** Facing (atan2(dx, dz)). */
  yaw: number;
  /** Ground speed this step (m/s; animation). */
  speed: number;
  /** Waypoints (x, z pairs) and the current one. */
  path: Float32Array;
  n: number;
  wp: number;
  /** Queue index (0 = being served), -1 when leaving. */
  q: number;
  t: number;
  /** Look variant (deterministic). */
  look: number;
  /** Set on the sale step, cleared by the scene (pay animation trigger). */
  paid: boolean;
}

export const WPHASE = { home: 0, toWh: 1, load: 2, back: 3, unload: 4 } as const;

export interface SimWorker {
  on: boolean;
  phase: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  path: Float32Array;
  n: number;
  wp: number;
  t: number;
}

export interface BizRuntime {
  id: BizId;
  product: ProductId;
  big: boolean;
  cust: SimCustomer[];
  /** Pool indices in queue order (q = index); `qn` used. */
  queue: Int16Array;
  qn: number;
  spawnT: number;
  prodT: number;
  worker: SimWorker;
  /** Worker path points: home, stock front, warehouse point. */
  home: readonly [number, number];
  front: readonly [number, number];
  whPoint: readonly [number, number];
  /** Spots (x, z) of the queue, front first. */
  spots: ReadonlyArray<readonly [number, number]>;
  side: number;
}

const tmpOut = { paid: 0, done: false };

function mkCustomer(): SimCustomer {
  return { phase: PHASE.off, x: 0, z: 0, yaw: Math.PI, speed: 0, path: new Float32Array(16), n: 0, wp: 0, q: -1, t: 0, look: 0, paid: false };
}

/** Moves (x, z) toward the current waypoint; returns true when the path end is reached. */
function walk(o: { x: number; z: number; yaw: number; speed: number; path: Float32Array; n: number; wp: number }, v: number, dt: number): boolean {
  let left = v * dt;
  const x0 = o.x, z0 = o.z;
  while (o.wp < o.n && left > 0) {
    const tx = o.path[o.wp * 2], tz = o.path[o.wp * 2 + 1];
    const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    if (d > 1e-4) o.yaw = Math.atan2(dx, dz);
    if (d <= left) { o.x = tx; o.z = tz; left -= d; o.wp++; } else { o.x += (dx / d) * left; o.z += (dz / d) * left; left = 0; }
  }
  o.speed = dt > 0 ? Math.hypot(o.x - x0, o.z - z0) / dt : 0;
  return o.wp >= o.n;
}

function setPath(o: { path: Float32Array; n: number; wp: number }, ...pts: number[]): void {
  for (let i = 0; i < pts.length; i++) o.path[i] = pts[i];
  o.n = pts.length / 2;
  o.wp = 0;
}

export class EmpireSim {
  readonly save: SimSave;
  ev: EmpireEvents = {};
  readonly rt: Record<BizId, BizRuntime>;
  readonly offers: PadOffer[];
  /** Bumps on every change of pads / ownership / levels (views re-read). */
  version = 0;
  /** Player transfer zone: -1 none, 0 warehouse pickup, 1 + i = stock zone of BIZ_IDS[i]. */
  zone = -1;
  private zoneT = 0;
  private xferT = 0;
  private dirtyT = 0;
  private dirty = false;
  private lookN = 0;
  /** Sales $ since the last read (economy sim / HUD). */
  salesAcc = 0;
  private readonly gateIn: readonly [number, number];

  constructor(save: SimSave) {
    this.save = save;
    const D = DISTRICT;
    this.gateIn = [(D.wall.gate[0] + D.wall.gate[1]) / 2, D.bounds[3] - EMPIRE_SIM.gateInset];
    const rt = {} as Record<BizId, BizRuntime>;
    const pk = D.warehouse.pickup;
    for (const id of BIZ_IDS) {
      const L = D.businesses[id];
      const spots = L.customer.map((p) => [p[0], p[1]] as const);
      const side = L.rect[0] < 0 ? 1 : -1; // toward the district centre
      const home = (L.worker ?? L.machine) as readonly [number, number];
      const st = L.stock ?? L.vitrine;
      const front = [st[0], st[1] + st[3] / 2 + EMPIRE_SIM.workerFront] as const;
      const whPoint = [pk[0] - side * (pk[2] / 2 - EMPIRE_SIM.workerPickupInset), pk[1]] as const;
      const cust: SimCustomer[] = [];
      for (let i = 0; i < spots.length + EMPIRE_SIM.leavingPool; i++) cust.push(mkCustomer());
      rt[id] = {
        id, product: BUSINESSES[id].product, big: BUSINESSES[id].kind === 'big', cust, queue: new Int16Array(spots.length), qn: 0, spawnT: 0, prodT: 0,
        worker: { on: false, phase: WPHASE.home, x: home[0], z: home[1], yaw: 0, speed: 0, path: new Float32Array(8), n: 0, wp: 0, t: 0 },
        home, front, whPoint, spots, side,
      };
    }
    this.rt = rt;
    this.offers = PAD_SLOTS.map((slot) => ({ slot, on: false, key: '', kind: slot.kind, biz: slot.biz, track: null, name: '', unit: '', cost: 0, deposit: 0, level: 0, maxLevel: 0, value: 0 }));
    this.reset();
  }

  get state(): EmpireState { return this.save.data.empire; }
  get money(): number { return this.save.data.money; }

  /** Re-reads the saved state (load, external reload, dev set): clamps, clears people, refreshes pads. */
  reset(): void {
    clampEmpire(this.state);
    for (const id of BIZ_IDS) {
      const r = this.rt[id];
      for (const c of r.cust) c.phase = PHASE.off;
      r.qn = 0; r.spawnT = 0; r.prodT = 0;
      const w = r.worker;
      w.phase = this.state.biz[id].workerCarry > 0 ? WPHASE.back : WPHASE.home;
      w.x = r.home[0]; w.z = r.home[1]; w.n = 0; w.wp = 0; w.t = 0; w.speed = 0;
      if (w.phase === WPHASE.back) setPath(w, r.home[0], r.home[1]);
    }
    this.zone = -1; this.zoneT = 0; this.xferT = 0;
    this.refreshOffers();
  }

  // ------------------------------------------------------------ capacities / values

  warehouseCap(): number { return globalValue(this.state, 'warehouse'); }
  carryCap(): number { return globalValue(this.state, 'carry'); }
  showcase(id: BizId): number { return this.state.biz[id].owned ? bizValue(this.state, id, 'showcase') : 0; }
  price(id: BizId): number { return bizValue(this.state, id, 'price'); }
  saleTime(id: BizId): number { return Math.max(0.05, bizValue(this.state, id, 'saleSpeed', 2)); }
  /** Seconds per auto-produced item (0 = off): big = 'autoProd', mini = its 'autoProd' track or selfProdTime. */
  prodTime(id: BizId): number {
    const b = BUSINESSES[id];
    if (b.kind === 'mini' && !bizTrack(id, 'autoProd')) return b.selfProdTime ?? 0;
    return bizValue(this.state, id, 'autoProd');
  }
  workerBoxes(id: BizId): number { return this.state.biz[id].owned ? bizValue(this.state, id, 'worker') : 0; }

  /** Business stage 1..3 from the share of its track levels bought (0 = not owned). */
  stage(id: BizId): number {
    const b = this.state.biz[id];
    if (!b.owned) return 0;
    let total = 0, got = 0;
    for (const t of BUSINESSES[id].tracks) { total += t.levels.length; got += b.levels[t.key as BizUpgradeKey]; }
    if (total <= 0) return 1;
    const f = got / total;
    return f >= 2 / 3 ? 3 : f >= 1 / 3 ? 2 : 1;
  }

  /** Boxes held by the player of a product. */
  carriedOf(p: ProductId): number { let n = 0; for (const c of this.state.carried) if (c === p) n++; return n; }

  // ------------------------------------------------------------ runs

  /**
   * Run output into the warehouse. Runs never lose products: everything is added, even above the capacity (the tag
   * shows e.g. 52/40); only auto-production pauses at / above the capacity. Returns the amount added.
   */
  addProducts(p: ProductId, n: number): number {
    if (!(n > 0) || !PRODUCTS[p] || PRODUCTS[p].supply !== 'warehouse') return 0;
    const add = Math.floor(n);
    this.state.warehouse[p] += add;
    this.save.write();
    return add;
  }

  /** True while a product is at / above the warehouse capacity (auto-production paused). */
  warehouseFull(p: ProductId): boolean { return this.state.warehouse[p] >= this.warehouseCap(); }

  /**
   * First empire visit after the very first run: one customer already waits at the counter of `id` (no stock
   * reserved), so the first sale lands right after the first restock.
   */
  seedWaiting(id: BizId): void {
    const r = this.rt[id];
    if (r.qn > 0 || !this.state.biz[id].owned) return;
    const ci = r.cust.findIndex((c) => c.phase === PHASE.off);
    if (ci < 0) return;
    const c = r.cust[ci], spot = r.spots[0];
    c.phase = PHASE.walk; c.q = 0; c.paid = false; c.t = 0; c.look = this.lookN++ % 9;
    c.x = spot[0]; c.z = spot[1]; c.yaw = Math.PI; c.n = 0; c.wp = 0;
    r.queue[r.qn++] = ci;
    r.spawnT = 0;
    this.ev.customerSpawn?.(id, ci);
  }

  // ------------------------------------------------------------ pads

  /** Recomputes every pad offer (after purchases, deposits, loads; cheap, no allocations). */
  refreshOffers(): void {
    const s = this.state;
    for (const o of this.offers) {
      o.on = false;
      const sl = o.slot;
      if (sl.kind === 'buy') {
        const id = sl.biz!, b = BUSINESSES[id];
        if (s.biz[id].owned || !this.unlocked(id)) continue;
        this.fill(o, `buy.${id}`, null, b.name, '', b.buyCost, 1, 1, 0);
      } else if (sl.kind === 'global') {
        const t = GLOBAL_TRACKS[sl.global!], lv = s.global[sl.global!];
        if (lv >= t.levels.length) continue;
        this.fill(o, `g.${t.key}`, t.key, t.name, t.unit, t.levels[lv].cost, lv + 1, t.levels.length, t.levels[lv].value);
      } else {
        const id = sl.biz!;
        if (!s.biz[id].owned) continue;
        const t = this.trackFor(id, sl.index);
        if (!t) continue;
        const lv = s.biz[id].levels[t.key as BizUpgradeKey];
        this.fill(o, `${id}.${t.key}`, t.key, t.name, t.unit, t.levels[lv].cost, lv + 1, t.levels.length, t.levels[lv].value);
      }
    }
    this.version++;
  }

  private fill(o: PadOffer, key: string, track: PadOffer['track'], name: string, unit: string, cost: number, level: number, max: number, value: number): void {
    o.on = true; o.key = key; o.track = track; o.name = name; o.unit = unit; o.cost = cost; o.level = level; o.maxLevel = max; o.value = value;
    o.deposit = this.state.deposits[key] ?? 0;
  }

  /**
   * What pad `index` offers: the first track (config order) at that index whose requirements are met and that still
   * has levels to buy (lead rule; a track with `levels: []` is a fixed value and never shows a pad).
   */
  trackFor(id: BizId, index: number): UpgradeTrack | null {
    const b = this.state.biz[id];
    for (const t of BUSINESSES[id].tracks) {
      if (t.pad !== index || b.levels[t.key as BizUpgradeKey] >= t.levels.length) continue;
      let ok = true;
      if (t.requires) for (const k in t.requires) if (b.levels[k as BizUpgradeKey] < (t.requires[k as BizUpgradeKey] ?? 0)) ok = false;
      if (ok) return t;
    }
    return null;
  }

  unlocked(id: BizId): boolean {
    const u = BUSINESSES[id].unlock;
    if (!u) return true;
    if (u.owned && !this.state.biz[u.owned].owned) return false;
    if (u.totalEarned !== undefined && this.save.data.totalEarned < u.totalEarned) return false;
    return true;
  }

  /**
   * Pays up to `amount` (whole $) from money into pad `i`. Completes the purchase once the deposit reaches the price
   * (exactly once; writes at once). The returned object is reused.
   */
  pay(i: number, amount: number): { paid: number; done: boolean } {
    tmpOut.paid = 0; tmpOut.done = false;
    const o = this.offers[i];
    const d = this.save.data;
    if (!o || !o.on || !(amount >= 1)) return tmpOut;
    const s = this.state;
    const dep = s.deposits[o.key] ?? 0;
    const pay = Math.min(Math.floor(amount), Math.floor(d.money), o.cost - dep);
    if (pay <= 0) return tmpOut;
    d.money -= pay;
    tmpOut.paid = pay;
    if (dep + pay >= o.cost) {
      delete s.deposits[o.key];
      this.apply(o);
      tmpOut.done = true;
      this.ev.built?.(o);
      this.save.write();
      this.refreshOffers();
    } else {
      s.deposits[o.key] = dep + pay;
      o.deposit = dep + pay;
      this.markDirty();
    }
    return tmpOut;
  }

  private apply(o: PadOffer): void {
    const s = this.state;
    if (o.kind === 'buy') { const b = s.biz[o.biz!]; b.owned = true; b.vitrine = 0; b.workerCarry = 0; this.rt[o.biz!].prodT = 0; }
    else if (o.kind === 'global') s.global[o.track as GlobalUpgradeKey]++;
    else s.biz[o.biz!].levels[o.track as BizUpgradeKey]++;
  }

  /** The cheapest visible business purchase, else the cheapest visible upgrade (the "Next:" strip). */
  nextGoal(): PadOffer | null {
    let best: PadOffer | null = null;
    for (const o of this.offers) if (o.on && o.kind === 'buy' && (!best || o.cost - o.deposit < best.cost - best.deposit)) best = o;
    if (best) return best;
    for (const o of this.offers) if (o.on && (!best || o.cost - o.deposit < best.cost - best.deposit)) best = o;
    return best;
  }

  /** Cheapest affordable visible pad (onboarding arrow), or null. */
  cheapestAffordable(): number {
    let bi = -1, bc = Infinity;
    this.offers.forEach((o, i) => { const r = o.cost - o.deposit; if (o.on && r <= this.money && r < bc) { bc = r; bi = i; } });
    return bi;
  }

  // ------------------------------------------------------------ rates

  /** Sustainable sales rate of a business limited by customers (items / min). */
  private sellPerMin(id: BizId): number {
    return 60 / Math.max(this.saleTime(id), BUSINESSES[id].customerGap);
  }

  /** Worker round-trip throughput (boxes / min). */
  workerPerMin(id: BizId): number {
    const n = this.workerBoxes(id);
    if (n <= 0) return 0;
    const r = this.rt[id];
    const L = Math.hypot(r.front[0] - r.home[0], r.front[1] - r.home[1]) + Math.hypot(r.whPoint[0] - r.front[0], r.whPoint[1] - r.front[1]);
    const trip = (2 * L) / EMPIRE_FEEL.workerSpeed + (2 * n) / EMPIRE_FEEL.transferRate;
    return (n / trip) * 60;
  }

  /** Automated $/min of one business (what keeps earning with nobody carrying); 0 if it needs the player. */
  automatedPerMin(id: BizId): number {
    if (!this.state.biz[id].owned) return 0;
    const prod = this.prodTime(id);
    if (prod <= 0) return 0;
    let items = Math.min(60 / prod, this.sellPerMin(id));
    if (BUSINESSES[id].kind === 'big') {
      if (this.workerBoxes(id) < 1) return 0;
      items = Math.min(items, this.workerPerMin(id));
    }
    return items * this.price(id);
  }

  /** Sustainable automated $/min of the district (offline income base, HUD rate). */
  automatedRatePerMin(): number {
    let s = 0;
    for (const id of BIZ_IDS) s += this.automatedPerMin(id);
    return s;
  }

  // ------------------------------------------------------------ step

  /** One simulation step. `px`/`pz` = the player in the district (NaN = not there: no transfers). */
  update(dt: number, px = NaN, pz = NaN): void {
    if (!(dt > 0)) return;
    this.transfers(dt, px, pz);
    for (const id of BIZ_IDS) {
      if (!this.state.biz[id].owned) continue;
      this.production(id, dt);
      this.workerStep(id, dt);
      this.customers(id, dt);
    }
    if (this.dirty) {
      this.dirtyT += dt;
      if (this.dirtyT >= EMPIRE_SIM.writeEvery) { this.dirty = false; this.dirtyT = 0; this.save.write(); }
    }
  }

  /** Writes now if anything changed since the last write (leaving the empire, tab hide). */
  flush(): void { if (this.dirty) { this.dirty = false; this.dirtyT = 0; this.save.write(); } }

  private markDirty(): void { this.dirty = true; }

  private transfers(dt: number, px: number, pz: number): void {
    let zone = -1;
    if (Number.isFinite(px) && Number.isFinite(pz)) {
      if (inRect(DISTRICT.warehouse.pickup, px, pz)) zone = 0;
      else for (let i = 0; i < BIZ_IDS.length && zone < 0; i++) {
        const id = BIZ_IDS[i], st = DISTRICT.businesses[id].stock;
        if (st && this.state.biz[id].owned && inRect(st, px, pz)) zone = i + 1;
      }
    }
    if (zone !== this.zone) { this.zone = zone; this.zoneT = 0; this.xferT = 0; }
    if (zone < 0) return;
    this.zoneT += dt;
    if (this.zoneT < EMPIRE_FEEL.transferDwell) return;
    this.xferT += dt;
    const step = 1 / EMPIRE_FEEL.transferRate;
    const s = this.state;
    while (this.xferT >= step) {
      this.xferT -= step;
      if (zone === 0) {
        if (s.carried.length >= this.carryCap()) { this.xferT = 0; return; }
        let p: ProductId | null = null;
        for (const q of PRODUCT_IDS) if (PRODUCTS[q].supply === 'warehouse' && s.warehouse[q] > 0) { p = q; break; }
        if (!p) { this.xferT = 0; return; }
        s.warehouse[p]--;
        s.carried.push(p);
        this.markDirty();
        this.ev.pickup?.(p, s.carried.length - 1);
      } else {
        const id = BIZ_IDS[zone - 1], b = s.biz[id], p = this.rt[id].product;
        if (b.vitrine >= this.showcase(id)) { this.xferT = 0; return; }
        const k = s.carried.lastIndexOf(p);
        if (k < 0) { this.xferT = 0; return; }
        s.carried.splice(k, 1);
        const slot = b.vitrine++;
        this.markDirty();
        this.ev.place?.(id, p, k, slot);
      }
    }
  }

  private production(id: BizId, dt: number): void {
    const T = this.prodTime(id);
    const r = this.rt[id];
    if (T <= 0) { r.prodT = 0; return; }
    r.prodT += dt;
    const s = this.state;
    while (r.prodT >= T) {
      if (r.big) {
        if (s.warehouse[r.product] >= this.warehouseCap()) { r.prodT = T; return; }
        r.prodT -= T;
        s.warehouse[r.product]++;
        this.ev.produced?.(id, 'warehouse', s.warehouse[r.product] - 1);
      } else {
        const b = s.biz[id];
        if (b.vitrine >= this.showcase(id)) { r.prodT = T; return; }
        r.prodT -= T;
        const slot = b.vitrine++;
        this.ev.produced?.(id, 'vitrine', slot);
      }
      this.markDirty();
    }
  }

  private workerStep(id: BizId, dt: number): void {
    const r = this.rt[id], w = r.worker, b = this.state.biz[id];
    const cap = r.big ? this.workerBoxes(id) : 0;
    w.on = cap > 0;
    if (!w.on) { w.speed = 0; return; }
    const s = this.state, v = EMPIRE_FEEL.workerSpeed, step = 1 / EMPIRE_FEEL.transferRate;
    switch (w.phase) {
      case WPHASE.home: {
        w.speed = 0;
        if (b.workerCarry > 0) { w.phase = WPHASE.unload; w.t = 0; break; }
        if (s.warehouse[r.product] > 0 && b.vitrine < this.showcase(id)) {
          w.phase = WPHASE.toWh;
          setPath(w, r.front[0], r.front[1], r.whPoint[0], r.whPoint[1]);
        }
        break;
      }
      case WPHASE.toWh:
        if (walk(w, v, dt)) { w.phase = WPHASE.load; w.t = 0; }
        break;
      case WPHASE.load: {
        w.speed = 0;
        w.t += dt;
        // load one by one up to the trip size, never more than the free vitrine space
        const want = Math.min(cap, this.showcase(id) - b.vitrine);
        while (w.t >= step && b.workerCarry < want && s.warehouse[r.product] > 0) {
          w.t -= step;
          s.warehouse[r.product]--;
          b.workerCarry++;
          this.markDirty();
        }
        if (b.workerCarry >= want || s.warehouse[r.product] <= 0) {
          if (b.workerCarry > 0) this.ev.workerLoad?.(id, b.workerCarry);
          w.phase = WPHASE.back;
          setPath(w, r.front[0], r.front[1], r.home[0], r.home[1]);
        }
        break;
      }
      case WPHASE.back:
        if (walk(w, v, dt)) { w.phase = b.workerCarry > 0 ? WPHASE.unload : WPHASE.home; w.t = 0; }
        break;
      case WPHASE.unload: {
        w.speed = 0;
        w.t += dt;
        while (w.t >= step && b.workerCarry > 0 && b.vitrine < this.showcase(id)) {
          w.t -= step;
          b.workerCarry--;
          const slot = b.vitrine++;
          this.markDirty();
          this.ev.workerPlace?.(id, slot);
        }
        if (b.workerCarry <= 0) { w.phase = WPHASE.home; w.t = 0; } else if (w.t > step) w.t = step; // vitrine full: wait
        break;
      }
    }
  }

  private customers(id: BizId, dt: number): void {
    const r = this.rt[id], b = this.state.biz[id];
    const v = EMPIRE_FEEL.customerSpeed;
    // spawn: a free queue spot, unreserved stock, the walk-in gap elapsed
    r.spawnT += dt;
    if (r.qn < r.spots.length && b.vitrine > r.qn && r.spawnT >= BUSINESSES[id].customerGap) {
      const ci = r.cust.findIndex((c) => c.phase === PHASE.off);
      if (ci >= 0) {
        r.spawnT = 0;
        const c = r.cust[ci];
        const back = r.spots[r.spots.length - 1], spot = r.spots[r.qn];
        c.phase = PHASE.walk; c.q = r.qn; c.paid = false; c.t = 0;
        c.look = this.lookN++ % 9;
        c.x = DISTRICT.entrance[0]; c.z = DISTRICT.entrance[1];
        setPath(c, this.gateIn[0], this.gateIn[1], back[0], back[1] + 1.2, spot[0], spot[1]);
        r.queue[r.qn++] = ci;
        this.ev.customerSpawn?.(id, ci);
      }
    }
    if (r.qn === 0) r.spawnT = Math.min(r.spawnT, BUSINESSES[id].customerGap);
    for (let ci = 0; ci < r.cust.length; ci++) {
      const c = r.cust[ci];
      if (c.phase === PHASE.off) continue;
      if (c.phase === PHASE.walk) {
        if (walk(c, v, dt)) {
          c.speed = 0;
          c.yaw = Math.PI; // face the vitrine (north)
          // the front customer is served once there is stock (a seeded waiter may wait for the first restock)
          if (c.q === 0 && b.vitrine > 0) { c.phase = PHASE.buy; c.t = this.saleTime(id); }
        }
      } else if (c.phase === PHASE.buy) {
        c.speed = 0;
        c.t -= dt;
        if (c.t <= 0) this.sell(id, ci);
      } else if (walk(c, v, dt)) {
        c.phase = PHASE.off;
        this.ev.customerLeave?.(id, ci);
      }
    }
  }

  private sell(id: BizId, ci: number): void {
    const r = this.rt[id], b = this.state.biz[id], c = r.cust[ci];
    if (b.vitrine <= 0) { c.t = 0.2; return; } // never without stock (reservations make this unreachable)
    const slot = --b.vitrine;
    const amount = Math.max(0, Math.round(this.price(id)));
    this.save.addMoney(amount);
    this.salesAcc += amount;
    this.markDirty();
    c.paid = true;
    // leave: step aside toward the centre, out through the gate
    const sp = r.spots[0];
    c.phase = PHASE.leave; c.q = -1;
    setPath(c, sp[0] + r.side * EMPIRE_SIM.exitStep, sp[1] + 0.4, this.gateIn[0], this.gateIn[1], DISTRICT.entrance[0], DISTRICT.entrance[1]);
    // the queue advances
    for (let k = 1; k < r.qn; k++) {
      const qi = r.queue[k];
      r.queue[k - 1] = qi;
      const q = r.cust[qi];
      q.q = k - 1;
      const to = r.spots[k - 1];
      if (q.phase === PHASE.walk && q.wp < q.n) { q.path[(q.n - 1) * 2] = to[0]; q.path[(q.n - 1) * 2 + 1] = to[1]; }
      else { setPath(q, to[0], to[1]); q.phase = PHASE.walk; }
    }
    r.qn--;
    this.ev.sale?.(id, amount, slot, ci);
    if (!this.offers.every((o) => o.kind !== 'buy' || o.on || this.state.biz[o.biz!].owned)) this.refreshOffers(); // totalEarned unlocks
  }

  // ------------------------------------------------------------ dev

  /** Dev snapshot. */
  debugInfo(): Record<string, unknown> {
    const s = this.state;
    return {
      money: this.money, totalEarned: this.save.data.totalEarned, warehouse: { ...s.warehouse }, warehouseCap: this.warehouseCap(),
      carried: s.carried.length, carryCap: this.carryCap(), zone: this.zone, tut: s.tut,
      biz: Object.fromEntries(BIZ_IDS.map((id) => [id, {
        owned: s.biz[id].owned, stage: this.stage(id), vitrine: s.biz[id].vitrine, showcase: this.showcase(id), levels: { ...s.biz[id].levels },
        queue: this.rt[id].qn, customers: this.rt[id].cust.filter((c) => c.phase !== PHASE.off).length, worker: this.rt[id].worker.on ? this.rt[id].worker.phase : -1,
        workerCarry: s.biz[id].workerCarry, autoPerMin: +this.automatedPerMin(id).toFixed(1),
      }])),
      global: { ...s.global }, deposits: { ...s.deposits },
      pads: this.offers.filter((o) => o.on).map((o) => `${o.slot.id}: ${o.name} L${o.level} $${o.cost - o.deposit}/${o.cost}`),
      automatedPerMin: +this.automatedRatePerMin().toFixed(1),
    };
  }
}

/** Value text of a track level (pads / toasts), e.g. "8 slots". */
export function trackLabel(t: UpgradeTrack, level: number): string {
  const v = trackValue(t, level);
  return t.unit === '$' ? `$${v}` : `${v} ${t.unit}`;
}
