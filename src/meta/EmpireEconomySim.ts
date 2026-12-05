// Food Empire Rush v0.3: headless economy sim of district 1 (dev `__game.debugEmpireSim`, tests). A bot plays the
// real EmpireSim on a scratch save, like a decisive player: run (measured seconds + products per level, plus the
// start / finish / results overheads; the empire keeps simulating meanwhile) → the empire opens at the spawn →
// buy what is affordable, restock (warehouse → arms → vitrine), wait at the stand only while a goal is about to
// become affordable or stock is waiting for vitrine space (no worker yet) → walk onto the RUN circle → next run.
// Walks are straight lines at EMPIRE_SIM.simPlayerSpeed between the real zones / pads; pads use the real dwell and
// fill time. Returns a per-minute timeline, the first-minute milestones and a time breakdown.

import { BUSINESSES, PRODUCTS, RUN_YIELD, type BizId, type ProductId } from '../config/empire';
import { DISTRICT, PAD_SLOTS } from '../config/districtLayout';
import { EMPIRE_SIM, EMPIRE_SIM_RUNS } from '../config/empireSim';
import { TOWN, padFillTime } from '../config/town';
import { EmpireSim } from './EmpireSim';
import { BIZ_IDS, defaultEmpire, type EmpireState } from './EmpireState';

export interface EconomySimOpts {
  /** Run seconds of run `i` (0-based; level i + 1) without overheads. Default: the measured table. */
  runSecOf?: (run: number) => number;
  /** Products of run `i`. Default: the measured bot table × `skill` (RUN_YIELD min / max / first-run min apply). */
  yieldOf?: (run: number) => number;
  /** Multiplier on the measured bot products (default 1 = the bot). */
  skill?: number;
  /** Simulation step (s). */
  dt?: number;
  /** Longest idle wait at the stand for a goal about to become affordable (s, default 15). */
  waitMax?: number;
}

export interface EconomyMinute {
  min: number;
  money: number;
  earned: number;
  runs: number;
  /** Sales $ during this minute. */
  sales: number;
  /** Automated (offline-relevant) $/min at the end of the minute. */
  passivePerMin: number;
  bought: string[];
  warehouse: number;
}

export interface EconomySimResult {
  timeline: EconomyMinute[];
  /** Seconds from a clean start: first pickup / vitrine restock / sale / purchase, and every purchase. */
  events: Array<{ t: number; what: string }>;
  /** Seconds spent per activity. */
  time: { run: number; walk: number; transfer: number; pad: number; wait: number };
  final: Record<string, unknown>;
}

const R = EMPIRE_SIM_RUNS;
const tail = (a: readonly number[]) => a.slice(-8).reduce((s, v) => s + v, 0) / Math.min(8, a.length);

export function defaultRunSec(run: number): number { return run < R.sec.length ? R.sec[run] : tail(R.sec); }

export function defaultYield(run: number, skill = 1): number {
  const v = (run < R.products.length ? R.products[run] : tail(R.products)) * skill;
  const n = Math.min(RUN_YIELD.max, Math.max(RUN_YIELD.min, Math.round(v)));
  return run === 0 ? Math.max(RUN_YIELD.firstRunMin, n) : n;
}

const W_PRODUCTS = (Object.keys(PRODUCTS) as ProductId[]).filter((p) => PRODUCTS[p].supply === 'warehouse');

/** Runs the bot for `minutes` from a clean save; pure (no DOM, no storage). */
export function simulateEconomy(minutes: number, opts: EconomySimOpts = {}): EconomySimResult {
  const dt = opts.dt ?? 0.05;
  const runSecOf = opts.runSecOf ?? defaultRunSec;
  const yieldOf = opts.yieldOf ?? ((i: number) => defaultYield(i, opts.skill ?? 1));
  const waitMax = opts.waitMax ?? 15;
  const data = { money: 0, totalEarned: 0, empire: defaultEmpire() as EmpireState };
  const save = { data, addMoney(n: number) { data.money += n; data.totalEarned += n; }, write() { /* scratch */ } };
  const sim = new EmpireSim(save);
  const events: EconomySimResult['events'] = [];
  const bought: string[] = [];
  let t = 0;
  const mark = (what: string) => { if (!events.some((e) => e.what === what)) events.push({ t: Math.round(t * 10) / 10, what }); };
  sim.ev = {
    built: (o) => { const n = o.kind === 'buy' ? o.name : `${o.name} ${o.level}`; bought.push(n); events.push({ t: Math.round(t * 10) / 10, what: `buy ${n} ($${o.cost})` }); mark('first purchase'); },
    pickup: () => mark('first pickup'),
    place: () => mark('first restock'),
    sale: () => mark('first sale'),
  };
  const time = { run: 0, walk: 0, transfer: 0, pad: 0, wait: 0 };
  const V = EMPIRE_SIM.simPlayerSpeed;
  const RUN = DISTRICT.runPad.pos;
  const bigStock = BIZ_IDS.filter((id) => DISTRICT.businesses[id].stock);
  let runs = 0;
  // a clean save boots onto the track
  type Mode = 'run' | 'walk' | 'stand';
  type Act = 'pad' | 'pickup' | 'stock' | 'wait' | 'leave';
  let mode: Mode = 'run' as Mode;
  let runLeft = R.startSec + runSecOf(0) + R.finishSec + R.resultsSec;
  let px = DISTRICT.spawn[0], pz = DISTRICT.spawn[1], tx = px, tz = pz;
  let act: Act = 'wait' as Act;
  let padI = -1, budget = 0, standT = 0, waitLeft = 0;
  let stockBiz: BizId = 'burgerStand';
  const timeline: EconomyMinute[] = [];
  let nextMin = 60, lastEarned = 0;

  const goTo = (x: number, z: number) => { tx = x; tz = z; mode = 'walk'; standT = 0; budget = 0; };
  const insidePad = (i: number) => {
    const s = PAD_SLOTS[i], m = TOWN.pad.margin * 0.5;
    return Math.abs(px - s.x) < s.w / 2 + m && Math.abs(pz - s.z) < s.d / 2 + m;
  };
  /** Stock that will turn into money without a run (vitrines + arms + warehouse stock the player can still move). */
  const pendingValue = () => {
    let v = 0;
    for (const id of BIZ_IDS) if (sim.state.biz[id].owned) v += sim.state.biz[id].vitrine * sim.price(id);
    for (const p of sim.state.carried) v += sim.price(p === 'fries' ? 'fries' : 'burgerStand');
    return v;
  };
  const needsHands = (id: BizId) => sim.state.biz[id].owned && sim.workerBoxes(id) <= 0;

  const decide = () => {
    const s = sim.state;
    padI = -1;
    // 1) an affordable pad (the cheapest)
    const i = sim.cheapestAffordable();
    if (i >= 0) { padI = i; act = 'pad'; goTo(PAD_SLOTS[i].x, PAD_SLOTS[i].z); return; }
    // 2) carried boxes → a stock zone with space
    for (const id of bigStock) {
      const p = BUSINESSES[id].product;
      if (s.biz[id].owned && s.carried.includes(p) && s.biz[id].vitrine < sim.showcase(id)) { const st = DISTRICT.businesses[id].stock!; stockBiz = id; act = 'stock'; goTo(st[0], st[1]); return; }
    }
    // 3) warehouse → arms when some vitrine has room for it
    const want = bigStock.some((id) => {
      const p = BUSINESSES[id].product;
      return s.biz[id].owned && s.warehouse[p] > 0 && s.biz[id].vitrine + s.carried.filter((c) => c === p).length < sim.showcase(id);
    });
    if (want && s.carried.length < sim.carryCap()) { const pk = DISTRICT.warehouse.pickup; act = 'pickup'; goTo(pk[0], pk[1]); return; }
    // 4) wait at the stand: a goal about to become affordable from the stock on the vitrines, or stock waiting in
    //    the warehouse / arms for vitrine space while nobody else restocks (no worker yet)
    const g = sim.nextGoal();
    const gap = g ? g.cost - g.deposit - sim.money : Infinity;
    const soon = g !== null && gap > 0 && gap <= pendingValue() && gap / (sim.price('burgerStand') / sim.saleTime('burgerStand')) <= waitMax;
    const backlog = bigStock.some((id) => needsHands(id) && (s.warehouse[BUSINESSES[id].product] > 0 || s.carried.includes(BUSINESSES[id].product)));
    if (soon || backlog) {
      act = 'wait';
      waitLeft = 1;
      const st = DISTRICT.businesses[stockBiz].stock!;
      if (Math.hypot(px - st[0], pz - st[1]) > 0.5) goTo(st[0], st[1]); else { mode = 'stand'; standT = 0; }
      return;
    }
    // 5) back to the track
    act = 'leave';
    goTo(RUN[0], RUN[1]);
  };

  while (t < minutes * 60) {
    t += dt;
    if (mode === 'run') {
      time.run += dt;
      sim.update(dt);
      runLeft -= dt;
      if (runLeft <= 0) {
        sim.addProducts('burger', yieldOf(runs));
        if (runs === 0) sim.seedWaiting('burgerStand'); // the first visit: one customer already waits
        runs++;
        px = DISTRICT.spawn[0]; pz = DISTRICT.spawn[1];
        decide();
      }
    } else {
      if (mode === 'walk') {
        time.walk += dt;
        const dx = tx - px, dz = tz - pz, d = Math.hypot(dx, dz), step = V * dt;
        if (d <= step) { px = tx; pz = tz; mode = 'stand'; standT = 0; budget = 0; }
        else { px += (dx / d) * step; pz += (dz / d) * step; }
      }
      sim.update(dt, px, pz);
      if (mode === 'stand') {
        standT += dt;
        if (act === 'leave') {
          mode = 'run';
          runLeft = R.startSec + runSecOf(runs) + R.finishSec + R.resultsSec;
        } else if (act === 'pad') {
          time.pad += dt;
          const o = sim.offers[padI];
          if (!o.on || !insidePad(padI) || o.cost - o.deposit > sim.money + 0.5) decide();
          else if (standT >= TOWN.pad.dwell) {
            budget += (o.cost / padFillTime(o.cost)) * dt;
            const whole = Math.floor(budget);
            if (whole > 0) { budget -= whole; const r = sim.pay(padI, whole); if (r.done || r.paid < whole) decide(); }
          }
        } else if (act === 'pickup') {
          time.transfer += dt;
          const s = sim.state;
          if (s.carried.length >= sim.carryCap() || W_PRODUCTS.every((p) => s.warehouse[p] <= 0) || standT > 6) decide();
          else if (!bigStock.some((id) => s.biz[id].owned && s.biz[id].vitrine + s.carried.filter((c) => c === BUSINESSES[id].product).length < sim.showcase(id))) decide();
        } else if (act === 'stock') {
          time.transfer += dt;
          const p = BUSINESSES[stockBiz].product, b = sim.state.biz[stockBiz];
          if (!sim.state.carried.includes(p) || b.vitrine >= sim.showcase(stockBiz) || standT > 6) decide();
        } else {
          time.wait += dt;
          waitLeft -= dt;
          if (waitLeft <= 0) decide();
        }
      }
    }
    if (t >= nextMin) {
      timeline.push({
        min: Math.round(nextMin / 60), money: Math.floor(data.money), earned: data.totalEarned, runs, sales: data.totalEarned - lastEarned,
        passivePerMin: Math.round(sim.automatedRatePerMin()), bought: bought.splice(0), warehouse: sim.state.warehouse.burger,
      });
      lastEarned = data.totalEarned;
      nextMin += 60;
    }
  }
  for (const k of Object.keys(time) as Array<keyof typeof time>) time[k] = Math.round(time[k]);
  return { timeline, events, time, final: sim.debugInfo() };
}
