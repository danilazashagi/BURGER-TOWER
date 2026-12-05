// Food Empire Rush v0.3: headless economy sim of district 1 (dev `__game.debugEmpireSim`, tests). A bot plays the
// real EmpireSim on a scratch save: it alternates runs (products from a yield schedule, automation keeps running
// meanwhile) with empire visits (walks at EMPIRE_SIM.simPlayerSpeed in straight lines between the real zones and
// pads; restocks, buys the cheapest affordable pad with the real pad timing, waits for sales). Returns a per-minute
// timeline: money, earned, purchases, active (sales while the bot is in the empire + run-made sales) vs passive $/min.

import { BUSINESSES, PRODUCTS, RUN_YIELD, type ProductId } from '../config/empire';
import { DISTRICT, PAD_SLOTS, inRect } from '../config/districtLayout';
import { EMPIRE_SIM } from '../config/empireSim';
import { padFillTime } from '../config/town';
import { EmpireSim } from './EmpireSim';
import { BIZ_IDS, defaultEmpire, type EmpireState } from './EmpireState';

export interface EconomySimOpts {
  /** Seconds per run incl. finish, results and switching (default 45). */
  runSec?: number;
  /** Products per run (index 0 = the first run); default: the RUN_YIELD estimates (10, 19, 17, 18, 38, then 25). */
  yieldOf?: (run: number) => number;
  /** Simulation step (s). */
  dt?: number;
  /** Run first (a clean save starts on the track). Default true. */
  startWithRun?: boolean;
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

export function defaultYield(run: number): number {
  const est = [10, 19, 17, 18, 38];
  return Math.min(RUN_YIELD.max, Math.max(RUN_YIELD.min, run < est.length ? est[run] : 25));
}

/** Runs the bot for `minutes`; pure (no DOM, no storage). */
export function simulateEconomy(minutes: number, opts: EconomySimOpts = {}): { timeline: EconomyMinute[]; final: Record<string, unknown> } {
  const dt = opts.dt ?? 0.1;
  const runSec = opts.runSec ?? 45;
  const yieldOf = opts.yieldOf ?? defaultYield;
  const data = { money: 0, totalEarned: 0, empire: defaultEmpire() as EmpireState };
  const save = { data, addMoney(n: number) { data.money += n; data.totalEarned += n; }, write() { /* scratch */ } };
  const sim = new EmpireSim(save);
  const bought: string[] = [];
  sim.ev = { built: (o) => bought.push(o.kind === 'buy' ? `${o.name}` : `${o.name} ${o.level}`) };
  const V = EMPIRE_SIM.simPlayerSpeed;
  let t = 0, runs = 0, runLeft = opts.startWithRun === false ? 0 : runSec;
  let px = DISTRICT.spawn[0], pz = DISTRICT.spawn[1];
  let tx = px, tz = pz;
  let mode = (runLeft > 0 ? 'run' : 'stand') as 'run' | 'walk' | 'stand';
  let standT = 0, padI = -1, budget = 0, waitT = 0;
  let salesMin = 0, lastSales = 0;
  const timeline: EconomyMinute[] = [];
  let nextMin = 60;
  let first = true;

  const goTo = (x: number, z: number) => { tx = x; tz = z; mode = 'walk'; };
  const bigStock = BIZ_IDS.filter((id) => DISTRICT.businesses[id].stock);

  const decide = () => {
    const s = sim.state;
    padI = -1;
    // 1) the cheapest affordable pad
    const i = sim.cheapestAffordable();
    if (i >= 0) { padI = i; goTo(PAD_SLOTS[i].x, PAD_SLOTS[i].z); return; }
    // 2) carried boxes → a stock zone with space
    for (const id of bigStock) {
      if (!s.biz[id].owned) continue;
      const p = BUSINESSES[id].product;
      if (s.carried.includes(p) && s.biz[id].vitrine < sim.showcase(id)) { const st = DISTRICT.businesses[id].stock!; goTo(st[0], st[1]); return; }
    }
    // 3) warehouse → arms (when some vitrine could take them)
    const need = bigStock.some((id) => s.biz[id].owned && s.biz[id].vitrine + s.carried.filter((c) => c === BUSINESSES[id].product).length < sim.showcase(id) && s.warehouse[BUSINESSES[id].product] > 0);
    if (need && s.carried.length < sim.carryCap()) { const pk = DISTRICT.warehouse.pickup; goTo(pk[0], pk[1]); return; }
    // 4) stock still selling: wait near the counter (a while), else run
    const left = bigStock.reduce((n, id) => n + (s.biz[id].owned ? s.biz[id].vitrine : 0), 0) + s.carried.length;
    const wh = PRODUCT_ID_W.reduce((n, p) => n + s.warehouse[p], 0);
    if ((left > 1 || wh > 0) && waitT < 25) { mode = 'stand'; standT = 1; return; }
    waitT = 0;
    mode = 'run';
    runLeft = runSec;
  };

  while (t < minutes * 60) {
    t += dt;
    if (mode === 'run') {
      sim.update(dt);
      runLeft -= dt;
      if (runLeft <= 0) {
        sim.addProducts('burger', first ? Math.max(RUN_YIELD.firstRunMin, yieldOf(runs)) : yieldOf(runs));
        runs++;
        if (first) { sim.seedWaiting('burgerStand'); first = false; }
        px = DISTRICT.spawn[0]; pz = DISTRICT.spawn[1];
        decide();
      }
    } else {
      if (mode === 'walk') {
        const dx = tx - px, dz = tz - pz, d = Math.hypot(dx, dz), step = V * dt;
        if (d <= step) { px = tx; pz = tz; mode = 'stand'; standT = 0; budget = 0; }
        else { px += (dx / d) * step; pz += (dz / d) * step; }
      }
      sim.update(dt, px, pz);
      if (mode === 'stand') {
        standT += dt;
        if (padI >= 0) {
          const o = sim.offers[padI];
          if (!o.on || o.cost - o.deposit > sim.money + 0.5) { padI = -1; decide(); }
          else if (standT >= 0.4) {
            budget += (o.cost / padFillTime(o.cost)) * dt;
            const whole = Math.floor(budget);
            if (whole > 0) { budget -= whole; const r = sim.pay(padI, whole); if (r.done || r.paid < whole) { padI = -1; decide(); } }
          }
        } else if (inRect(DISTRICT.warehouse.pickup, px, pz)) {
          const s = sim.state;
          if (s.carried.length >= sim.carryCap() || PRODUCT_ID_W.every((p) => s.warehouse[p] <= 0) || standT > 6) decide();
        } else if (bigStock.some((id) => inRect(DISTRICT.businesses[id].stock!, px, pz))) {
          if (standT > 0.3 && sim.zone > 0) {
            const id = BIZ_IDS[sim.zone - 1], p = BUSINESSES[id].product;
            if (!sim.state.carried.includes(p) || sim.state.biz[id].vitrine >= sim.showcase(id) || standT > 6) decide();
          } else if (standT > 1) decide();
        } else {
          waitT += dt;
          if (standT >= 1) decide();
        }
      }
    }
    if (t >= nextMin) {
      const earned = data.totalEarned;
      salesMin = earned - lastSales;
      lastSales = earned;
      timeline.push({
        min: Math.round(nextMin / 60), money: Math.floor(data.money), earned, runs, sales: salesMin,
        passivePerMin: Math.round(sim.automatedRatePerMin()), bought: bought.splice(0), warehouse: sim.state.warehouse.burger,
      });
      nextMin += 60;
    }
  }
  return { timeline, final: sim.debugInfo() };
}

const PRODUCT_ID_W = (Object.keys(PRODUCTS) as ProductId[]).filter((p) => PRODUCTS[p].supply === 'warehouse');
