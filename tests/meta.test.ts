// Meta-progression tests (Save v4, Economy, Empire + town deposits, Passive). Dependency-free runner.
// Run: npm run test   (node --experimental-strip-types with tests/ts-resolve.mjs)

import { Save, SAVE_KEYS, defaultSave, v1KioskTier } from '../src/core/Save';
import { Economy, payoutMultiplier, protectedLoss, applyPayoutMultiplier } from '../src/meta/Economy';
import { Empire } from '../src/meta/Empire';
import { Passive, LOCK_KEY } from '../src/meta/Passive';
import { allUnlocks, markUnlocksSeen, pendingUnlocks, seedSeenUnlocks } from '../src/meta/Unlocks';
import { UPGRADES_V2, upgradeCostV2, BUSINESSES, PASSIVE, PAYOUT, type UpgradeIdV2 } from '../src/config/economy';

// Balance numbers come from config (the designer tunes them); tests check the rules, not the values.
const biz = (id: string) => BUSINESSES.find((b) => b.id === id)!;
const BI = UPGRADES_V2.businessIncome;
const KM = PAYOUT.kitchenMenuMult;
import { upgradeCost } from '../src/config/balance';

declare const process: { exitCode?: number };

// ---------------------------------------------------------------- runner

let passed = 0;
const failures: string[] = [];
function test(name: string, fn: () => void): void {
  try { fn(); passed++; } catch (e) { failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
}
function ok(cond: unknown, msg = 'expected truthy'): void { if (!cond) throw new Error(msg); }
function eq<T>(a: T, b: T, msg = ''): void {
  if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}
function near(a: number, b: number, tol: number, msg = ''): void {
  if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg} expected ${b} ±${tol}, got ${a}`);
}

class MemStore {
  m = new Map<string, string>();
  sets = 0;
  getItem(k: string): string | null { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string): void { this.sets++; this.m.set(k, v); }
}

const T0 = 1_800_000_000_000; // fixed wall clock
const MIN = 60_000, HOUR = 3_600_000;

// ---------------------------------------------------------------- Save

test('fresh save = defaults, Stand stage 1, nothing written', () => {
  const st = new MemStore();
  const s = new Save(st);
  eq(s.loadedFrom, 'defaults');
  eq(s.data.businesses.stand, 1);
  eq(s.data.businesses.truck, 0);
  eq(s.kioskTier, 0);
  eq(st.sets, 0);
});

test('v1 -> v2 migration (fields, kiosk tier -> stand stage, tips folded)', () => {
  const st = new MemStore();
  st.setItem(SAVE_KEYS.v1, JSON.stringify({ version: 1, level: 7, money: 1234, totalEarned: 5000, upgrades: { startIngredients: 3, burgerValue: 4, multiplier: 2 }, sound: false, music: true }));
  st.setItem(SAVE_KEYS.tips, JSON.stringify(['grill', 'knife']));
  const v1Raw = st.getItem(SAVE_KEYS.v1);
  const s = new Save(st);
  eq(s.loadedFrom, 'v1');
  eq(s.data.version, 4);
  eq(s.data.level, 7);
  eq(s.data.maxLevelReached, 8);
  eq(s.data.money, 1234);
  eq(s.data.totalEarned, 5000);
  eq(s.data.upgrades.startIngredients, 3);
  eq(s.data.upgrades.protection, 0);
  eq(s.data.upgrades.businessIncome, 0);
  eq(s.data.sound, false);
  eq(s.data.music, true);
  eq(s.data.businesses.stand, 3, 'total 9 -> tier 2 -> stage 3;');
  eq(s.kioskTier, 2);
  eq(s.data.tips.join(','), 'grill,knife');
  ok(st.getItem(SAVE_KEYS.main), 'v2 written');
  ok(st.getItem(SAVE_KEYS.backup), 'backup written');
  eq(st.getItem(SAVE_KEYS.v1), v1Raw, 'v1 untouched');
  const again = new Save(st);
  eq(again.loadedFrom, 'main');
  eq(again.data.businesses.stand, 3);
});

test('v1 kiosk tier boundaries -> stand stage', () => {
  const cases: [number, number, number, number][] = [[0, 0, 0, 1], [1, 1, 1, 2], [3, 2, 1, 2], [4, 2, 1, 3], [4, 4, 4, 4], [6, 6, 6, 5], [12, 15, 10, 5]];
  for (const [a, b, c, stage] of cases) {
    const st = new MemStore();
    st.setItem(SAVE_KEYS.v1, JSON.stringify({ version: 1, level: 1, money: 0, totalEarned: 0, upgrades: { startIngredients: a, burgerValue: b, multiplier: c }, sound: true, music: true }));
    eq(new Save(st).data.businesses.stand, stage, `upgrades ${a}+${b}+${c}:`);
  }
  eq(v1KioskTier(18), 4);
  eq(v1KioskTier(17), 3);
});

test('garbage JSON, no backup -> defaults (and repaired on disk)', () => {
  const st = new MemStore();
  st.setItem(SAVE_KEYS.main, '{not json');
  const s = new Save(st);
  eq(s.loadedFrom, 'defaults');
  eq(s.data.money, 0);
  ok(JSON.parse(st.getItem(SAVE_KEYS.main)!).version === 4);
});

test('garbage JSON with backup -> backup', () => {
  const st = new MemStore();
  const good = defaultSave(); good.money = 777; good.level = 4;
  st.setItem(SAVE_KEYS.backup, JSON.stringify(good));
  st.setItem(SAVE_KEYS.main, 'garbage');
  const s = new Save(st);
  eq(s.loadedFrom, 'backup');
  eq(s.data.money, 777);
  eq(JSON.parse(st.getItem(SAVE_KEYS.main)!).money, 777, 'main repaired');
});

test('non-finite / negative / wrong-type money -> backup, else salvage', () => {
  for (const bad of ['null', '-5', '"1e9"', '1e999']) {
    const st = new MemStore();
    const good = defaultSave(); good.money = 50;
    st.setItem(SAVE_KEYS.backup, JSON.stringify(good));
    st.setItem(SAVE_KEYS.main, `{"version":2,"level":9,"money":${bad}}`);
    const s = new Save(st);
    eq(s.loadedFrom, 'backup', `money ${bad}:`);
    eq(s.data.money, 50);
    const st2 = new MemStore();
    st2.setItem(SAVE_KEYS.main, `{"version":2,"level":9,"money":${bad}}`);
    const s2 = new Save(st2);
    eq(s2.loadedFrom, 'salvage', `money ${bad} no backup:`);
    eq(s2.data.money, 0);
    eq(s2.data.level, 9, 'valid fields kept');
  }
});

test('huge money clamps to 1e15 (not corrupt); over-max upgrades clamp', () => {
  const st = new MemStore();
  st.setItem(SAVE_KEYS.main, JSON.stringify({ version: 2, money: 1e20, totalEarned: 5, upgrades: { burgerValue: 99, protection: 3.7 } }));
  const s = new Save(st);
  eq(s.loadedFrom, 'main');
  eq(s.data.money, 1e15);
  eq(s.data.upgrades.burgerValue, UPGRADES_V2.burgerValue.max);
  eq(s.data.upgrades.protection, 3);
  s.data.money = Infinity; s.write();
  eq(JSON.parse(st.getItem(SAVE_KEYS.main)!).money, 0, 'non-finite never written');
  s.addMoney(NaN); s.addMoney(-10);
  eq(s.data.money, 0);
});

test('missing fields -> defaults filled, stand forced owned', () => {
  const st = new MemStore();
  st.setItem(SAVE_KEYS.main, JSON.stringify({ version: 2, level: 3, money: 10, businesses: { stand: 0, truck: 2 } }));
  const s = new Save(st);
  eq(s.loadedFrom, 'main');
  eq(s.data.businesses.stand, 1);
  eq(s.data.businesses.truck, 2);
  eq(s.data.businesses.franchise, 0);
  eq(s.data.maxLevelReached, 4);
  eq(s.data.settings.musicVolume, 1);
  eq(s.data.passive.pending, null);
  eq(s.data.stats.runs, 0);
});

test('non-object root / array -> defaults', () => {
  for (const raw of ['[]', '42', 'null', '"x"']) {
    const st = new MemStore();
    st.setItem(SAVE_KEYS.main, raw);
    eq(new Save(st).loadedFrom, 'defaults', raw);
  }
});

test('backup written on first write and every 10th', () => {
  const st = new MemStore();
  const s = new Save(st);
  s.data.money = 1; s.write();
  eq(JSON.parse(st.getItem(SAVE_KEYS.backup)!).money, 1);
  for (let i = 2; i <= 10; i++) { s.data.money = i; s.write(); }
  eq(JSON.parse(st.getItem(SAVE_KEYS.backup)!).money, 1, 'not yet');
  s.data.money = 11; s.write();
  eq(JSON.parse(st.getItem(SAVE_KEYS.backup)!).money, 11, '11th write refreshes backup');
});

test('claimed / future pending token is dropped on load', () => {
  const st = new MemStore();
  const d = defaultSave();
  d.passive.seq = 5; d.passive.lastClaimedSeq = 5; d.passive.pending = { seq: 5, amount: 999, awayMs: 1000 };
  st.setItem(SAVE_KEYS.main, JSON.stringify(d));
  eq(new Save(st).data.passive.pending, null, 'already claimed');
  d.passive.lastClaimedSeq = 2; d.passive.pending = { seq: 9, amount: 999, awayMs: 1000 };
  st.setItem(SAVE_KEYS.main, JSON.stringify(d));
  eq(new Save(st).data.passive.pending, null, 'seq beyond issued');
});

test('recordRun updates money, stats, recent list and maxLevelReached on write', () => {
  const st = new MemStore();
  const s = new Save(st);
  s.data.level = 4;
  for (let i = 0; i < 7; i++) s.recordRun(100 + i, 60, 30 + i);
  eq(s.data.money, 721);
  eq(s.data.totalEarned, 721);
  eq(s.data.stats.runs, 7);
  eq(s.data.stats.bestTower, 36);
  eq(s.data.stats.recent.length, PASSIVE.safetyCap.recentRuns);
  eq(s.data.maxLevelReached, 5);
  near(s.recentPayout, 104, 1e-9);
  near(s.activePerMin, 104, 1e-9);
});

// ---------------------------------------------------------------- Economy

const IDS = Object.keys(UPGRADES_V2) as UpgradeIdV2[];

test('upgrade costs match config (and v0.1 formula for v0.1 upgrades)', () => {
  const e = new Economy(new Save(new MemStore()));
  for (const id of IDS) {
    for (let l = 0; l < UPGRADES_V2[id].max; l++) {
      eq(e.cost(id, l), upgradeCostV2(id, l), `${id} L${l}`);
      eq(e.cost(id, l) % 5, 0);
      if (id === 'startIngredients' || id === 'burgerValue' || id === 'multiplier') eq(e.cost(id, l), upgradeCost(id, l));
    }
  }
  eq(e.cost('protection', 0), 300);
  eq(e.cost('businessIncome', 0), upgradeCostV2('businessIncome', 0));
});

test('first purchases affordable with $280 (careless L1 run)', () => {
  const s = new Save(new MemStore());
  const e = new Economy(s);
  s.data.money = 280;
  ok(e.canBuy('startIngredients'));
  ok(e.buy('startIngredients'));
  ok(e.buy('burgerValue'));
  eq(s.data.money, 10);
  eq(e.startIngredients(), 1);
  near(e.valueMultiplier(), 1.15, 1e-12);
  ok(!e.buy('multiplier'), 'cannot afford third');
});

test('unlock conditions: protection L3, businessIncome with N big businesses', () => {
  const s = new Save(new MemStore());
  const e = new Economy(s);
  s.data.money = 1e6;
  ok(!e.isUnlocked('protection'));
  ok(!e.buy('protection'));
  s.data.maxLevelReached = 3;
  ok(e.buy('protection'));
  ok(!e.isUnlocked('businessIncome'));
  const need = (BI.unlock as { bigOwned?: number }).bigOwned ?? 3;
  // minis never count
  for (const b of BUSINESSES) if (b.kind === 'mini') s.data.businesses[b.id] = 1;
  ok(!e.isUnlocked('businessIncome'), 'minis do not count');
  const bigs = BUSINESSES.filter((b) => b.kind === 'big' && b.id !== 'stand');
  for (let i = 0; i < need - 2; i++) s.data.businesses[bigs[i].id] = 1;
  ok(!e.isUnlocked('businessIncome'), `${need - 1} big owned`);
  s.data.businesses[bigs[need - 2].id] = 1;
  ok(e.isUnlocked('businessIncome'));
  ok(e.buy('businessIncome'));
  near(e.businessIncomeMultiplier(), 1 + BI.perLevel, 1e-12);
  const info = e.infos();
  eq(info.length, 5);
  eq(info[3].id, 'protection');
});

test('buy stops at max', () => {
  const s = new Save(new MemStore());
  const e = new Economy(s);
  s.data.money = 1e12;
  let n = 0;
  while (e.buy('multiplier')) n++;
  eq(n, UPGRADES_V2.multiplier.max);
  eq(e.nextCost('multiplier'), null);
  near(e.doubleChance(), 1, 1e-12);
});

test('protectedLoss: rounding, always >= 1, never > n', () => {
  eq(protectedLoss(0, 8), 0);
  eq(protectedLoss(5, 0), 5);
  eq(protectedLoss(1, 8), 1);
  eq(protectedLoss(2, 8), 1);   // 1.2
  eq(protectedLoss(3, 8), 2);   // 1.8
  eq(protectedLoss(4, 8), 2);   // 2.4
  eq(protectedLoss(5, 8), 3);   // 3.0
  eq(protectedLoss(10, 1), 10); // 9.5 rounds half up
  eq(protectedLoss(20, 1), 19);
  eq(protectedLoss(5, 2), 5);   // 4.5 -> 5
  eq(protectedLoss(4, 3), 3);   // 3.4
  for (let lv = 0; lv <= UPGRADES_V2.protection.max; lv++) {
    for (let n = 1; n <= 60; n++) {
      const l = protectedLoss(n, lv);
      ok(l >= 1 && l <= n, `lv${lv} n${n} -> ${l}`);
    }
  }
  const s = new Save(new MemStore());
  s.data.upgrades.protection = 8;
  eq(new Economy(s).protectedLoss(5), 3);
  near(new Economy(s).protectionFraction(), 0.4, 1e-12);
});

test('payoutMultiplier: L1-5 exactly 1, kitchens, milestones, endless', () => {
  for (let i = 0; i < 5; i++) eq(payoutMultiplier(i), 1, `L${i + 1}`);
  const ms = PAYOUT.milestoneMultFromLevel <= 10 ? PAYOUT.milestoneMult : 1;
  eq(payoutMultiplier(8), 1);              // L9
  eq(payoutMultiplier(9), ms);             // L10 milestone
  eq(payoutMultiplier(10), 1);             // L11
  eq(payoutMultiplier(20), KM.diner);      // L21 diner
  eq(payoutMultiplier(40), KM.premium);    // L41 premium
  eq(payoutMultiplier(60), KM.factory);    // L61 factory
  eq(payoutMultiplier(80), KM.future);     // L81 future
  const E = PAYOUT.endless;
  eq(payoutMultiplier(100), E.baseMenuMult); // L101 endless
  near(payoutMultiplier(110), E.baseMenuMult * (1 + E.growthPer10Levels), 1e-9); // L111
  eq(payoutMultiplier(100000), E.baseMenuMult * E.maxExtraMult); // capped
  eq(applyPayoutMultiplier(475, 0), 475);
  eq(applyPayoutMultiplier(1000, 20), Math.round(1000 * KM.diner));
});

// ---------------------------------------------------------------- Empire

function makeEmpire(): { s: Save; e: Economy; em: Empire } {
  const s = new Save(new MemStore());
  const e = new Economy(s);
  return { s, e, em: new Empire(s, e) };
}

test('empire: start state, unlock by maxLevelReached, buy', () => {
  const { s, em } = makeEmpire();
  eq(em.ownedCount(), 1);
  const st = biz('stand').stages, tr = biz('truck').stages;
  eq(em.incomePerMin(), st[0].incomePerMin);
  eq(em.nextCost('stand'), st[1].cost);
  ok(!em.isUnlocked('truck'));
  s.data.money = 1e6;
  eq(em.buy('truck'), 0, 'locked');
  s.data.maxLevelReached = 8;
  ok(em.isUnlocked('truck'));
  ok(!em.isUnlocked('fastFood'));
  eq(em.buy('truck'), 1);
  eq(s.data.money, 1e6 - tr[0].cost);
  eq(em.incomePerMin(), st[0].incomePerMin + tr[0].incomePerMin);
  eq(em.info('truck').nextCost, tr[1].cost);
  eq(em.info('truck').nextIncomePerMin, tr[1].incomePerMin);
  eq(em.infos().length, BUSINESSES.length);
});

test('empire: stand upgrades to max = kiosk tier 4; income with Business Income', () => {
  const { s, e, em } = makeEmpire();
  s.data.maxLevelReached = 5; // Burger Town (Old Town) opens at L5
  const st = biz('stand').stages;
  s.data.money = st.slice(1).reduce((a, x) => a + x.cost, 0);
  for (let st = 2; st <= 5; st++) eq(em.buy('stand'), st);
  eq(s.data.money, 0);
  ok(em.isMaxed('stand'));
  eq(em.nextCost('stand'), null);
  eq(s.kioskTier, 4);
  eq(em.standTier, 4);
  const top = st[st.length - 1].incomePerMin;
  eq(em.incomePerMin(), top);
  s.data.upgrades.businessIncome = 10;
  near(em.incomePerMin(), top * (1 + 10 * BI.perLevel), 1e-9);
  near(e.businessIncomeMultiplier(), 1 + 10 * BI.perLevel, 1e-12);
});

test('empire: insufficient money', () => {
  const { s, em } = makeEmpire();
  s.data.money = 399;
  ok(!em.canBuy('stand'));
  eq(em.buy('stand'), 0);
  eq(s.data.money, 399);
});

test('nextGoal: unlock vs purchase vs kitchen', () => {
  const { s, em } = makeEmpire();
  let g = em.nextGoal(0)!;
  eq(g.kind, 'unlock');
  eq(g.level, 2);
  eq(g.levelsAway, 1);
  ok(g.items!.includes('Knife'));
  s.data.money = 400;
  g = em.nextGoal(100)!;
  eq(g.kind, 'unlock', 'no purchase goal before the town opens (L5)');
  s.data.level = 4; s.data.maxLevelReached = 5;
  g = em.nextGoal(100)!;
  eq(g.kind, 'business', 'the $200 Soda Vending (mini, L5) is the cheapest goal');
  eq(g.runs, 0);
  s.data.businesses.soda = biz('soda').stages.length;
  g = em.nextGoal(100)!;
  eq(g.kind, 'stage');
  eq(g.label, 'Burger Stand stage 2');
  s.data.money = 0;
  g = em.nextGoal(100)!;  // 4 runs vs next level unlock (L5 Mega Burger)
  eq(g.kind, 'unlock');
  s.data.level = 19;      // next level L20 boss, L21 Diner
  g = em.nextGoal(0)!;
  eq(g.kind, 'unlock');
  eq(g.label, 'Classic Finale');
  s.data.level = 20;
  g = em.nextGoal(0)!;
  eq(g.kind, 'kitchen');
  eq(g.label, 'American Diner');
  ok(g.items!.includes('Fast Food Restaurant'));
  eq(g.levelsAway, 0);
  s.data.level = 150;    // endless: purchases only
  g = em.nextGoal(1000)!;
  ok(g.kind === 'business' || g.kind === 'stage');
});

// ---------------------------------------------------------------- Save v3 + Burger Town deposits

test('v2 -> v3 migration is lossless; open districts seeded as seen; v2 key untouched', () => {
  const st = new MemStore();
  const v2 = { ...defaultSave(), version: 2 } as Record<string, unknown>;
  delete v2.town;
  Object.assign(v2, {
    level: 44, maxLevelReached: 45, money: 123456, totalEarned: 999999,
    upgrades: { startIngredients: 5, burgerValue: 9, multiplier: 3, protection: 2, businessIncome: 4 },
    businesses: { stand: 5, truck: 4, fastFood: 2, driveThru: 1, premiumHouse: 1, factory: 0, franchise: 0 },
    sound: false, music: true, settings: { sfxVolume: 0.5, musicVolume: 0.25 },
    passive: { lastSeenWallMs: T0, highWaterWallMs: T0 + 5, pending: { seq: 3, amount: 777, awayMs: HOUR }, lastClaimedSeq: 2, seq: 3, remainder: 12.5 },
    seenUnlocks: ['k:diner', '_seeded'], tips: ['grill'], stats: { runs: 50, bestTower: 120, bestPayout: 9000, recent: [{ payout: 5000, sec: 40 }] },
  });
  const raw = JSON.stringify(v2);
  st.setItem(SAVE_KEYS.v2, raw);
  const s = new Save(st);
  eq(s.loadedFrom, 'v2');
  eq(s.data.version, 4);
  const d = s.data as unknown as Record<string, unknown>;
  for (const k of ['level', 'maxLevelReached', 'money', 'totalEarned', 'sound', 'music']) eq(d[k], v2[k], k);
  for (const k of ['upgrades', 'settings', 'passive', 'tips', 'stats']) eq(JSON.stringify(d[k]), JSON.stringify(v2[k]), k);
  for (const [k, v] of Object.entries(v2.businesses as Record<string, number>)) eq(s.data.businesses[k as 'stand'], v, k);
  for (const u of v2.seenUnlocks as string[]) ok(s.data.seenUnlocks.includes(u), u);
  eq(Object.keys(s.data.town.deposits).length, BUSINESSES.length);
  ok(Object.values(s.data.town.deposits).every((v) => v === 0), 'all deposits 0');
  eq(s.data.town.districtsSeen, 0b111, 'oldtown, diner, riverside open at L45');
  eq(s.data.town.pos, null);
  eq(st.getItem(SAVE_KEYS.v2), raw, 'v2 key untouched');
  ok(JSON.parse(st.getItem(SAVE_KEYS.main)!).version === 4, 'v4 written');
  // next load reads v3, not v2 again
  s.data.town.deposits.truck = 0; s.data.money = 5; s.write();
  eq(new Save(st).loadedFrom, 'main');
});

test('v3 -> v4 migration: lossless, new businesses at 0, zone bit 5 clear, pos reset, v3 key untouched', () => {
  const st = new MemStore();
  const v3 = { ...defaultSave(), version: 3 } as Record<string, unknown>;
  const old = { stand: 5, truck: 3, fastFood: 4, driveThru: 2, premiumHouse: 1, factory: 1, franchise: 0 };
  const deps = { stand: 0, truck: 500, fastFood: 0, driveThru: 1234, premiumHouse: 0, factory: 77, franchise: 0 };
  Object.assign(v3, {
    level: 70, maxLevelReached: 71, money: 987654, totalEarned: 5e6,
    businesses: old, town: { deposits: deps, districtsSeen: 0b1111, firstVisitDone: true, pos: [12.5, -40] },
    seenUnlocks: ['k:factory', '_seeded'],
  });
  const raw = JSON.stringify(v3);
  st.setItem(SAVE_KEYS.v3, raw);
  const s = new Save(st);
  eq(s.loadedFrom, 'v3');
  eq(s.data.version, 4);
  eq(s.data.money, 987654); eq(s.data.maxLevelReached, 71); eq(s.data.level, 70);
  for (const [k, v] of Object.entries(old)) eq(s.data.businesses[k as 'stand'], v, `stage ${k}`);
  for (const [k, v] of Object.entries(deps)) eq(s.data.town.deposits[k as 'stand'], v, `deposit ${k}`);
  for (const b of BUSINESSES) if (!(b.id in old)) { eq(s.data.businesses[b.id], 0, b.id); eq(s.data.town.deposits[b.id], 0, b.id); }
  eq(s.data.town.districtsSeen, 0b1111, 'zones 1-4 seen, bit 5 (Grand Pier) clear');
  eq(s.data.town.firstVisitDone, true);
  eq(s.data.town.pos, null, 'old map position reset');
  ok(s.data.seenUnlocks.includes('b:soda'), 'already passed mini unlocks are not announced');
  ok(!s.data.seenUnlocks.includes('b:waffle'), 'future unlocks still announced');
  eq(st.getItem(SAVE_KEYS.v3), raw, 'v3 key untouched');
  eq(new Save(st).loadedFrom, 'main');
});

test('v2 backup used when the v2 main is corrupt (no v3 yet)', () => {
  const st = new MemStore();
  const good = { ...defaultSave(), version: 2, money: 4242 } as Record<string, unknown>;
  delete good.town;
  st.setItem(SAVE_KEYS.v2, '{"version":2,"money":-5}');
  st.setItem(SAVE_KEYS.v2backup, JSON.stringify(good));
  const s = new Save(st);
  eq(s.loadedFrom, 'v2');
  eq(s.data.money, 4242);
});

test('v3 town validation: deposits clamped to [0, cost-1], bad values -> corrupt/backup, pos checked', () => {
  const st = new MemStore();
  const d = defaultSave();
  (d.town.deposits as Record<string, number>).stand = 99999; // stand stage 1 -> next cost 400
  (d.town.deposits as Record<string, number>).truck = 10;   // truck stage 0 -> cost 3000: fine
  d.town.districtsSeen = 999;
  d.town.pos = [3.5, -2];
  st.setItem(SAVE_KEYS.main, JSON.stringify(d));
  let s = new Save(st);
  eq(s.loadedFrom, 'main');
  eq(s.data.town.deposits.stand, biz('stand').stages[1].cost - 1);
  eq(s.data.town.deposits.truck, 10);
  eq(s.data.town.districtsSeen, 63, 'clamped to the 6 zone bits');
  eq(JSON.stringify(s.data.town.pos), '[3.5,-2]');
  // maxed business keeps no deposit
  const m = defaultSave(); m.businesses.stand = 5; (m.town.deposits as Record<string, number>).stand = 50;
  st.setItem(SAVE_KEYS.main, JSON.stringify(m));
  eq(new Save(st).data.town.deposits.stand, 0);
  // negative / non-finite deposit = corrupt -> backup
  const bak = defaultSave(); bak.money = 31;
  st.setItem(SAVE_KEYS.backup, JSON.stringify(bak));
  st.setItem(SAVE_KEYS.main, '{"version":3,"money":10,"town":{"deposits":{"stand":-4}}}');
  s = new Save(st);
  eq(s.loadedFrom, 'backup');
  eq(s.data.money, 31);
  st.setItem(SAVE_KEYS.main, '{"version":3,"money":10,"town":{"pos":["a",2]}}');
  eq(new Save(st).loadedFrom, 'backup');
});

test('town: partial deposit is kept and saved; remaining + nextGoal use it; completion buys once', () => {
  const st = new MemStore();
  const s = new Save(st);
  const em = new Empire(s, new Economy(s));
  s.data.maxLevelReached = 5; s.data.level = 4;
  const cost = biz('stand').stages[1].cost;
  s.data.money = 150;
  let r = em.deposit('stand', 1e9, true);
  eq(r.paid, 150); eq(r.stage, 0);
  eq(s.data.money, 0);
  eq(em.deposited('stand'), 150);
  eq(em.remaining('stand'), cost - 150);
  eq(JSON.parse(st.getItem(SAVE_KEYS.main)!).town.deposits.stand, 150, 'deposit saved');
  eq(em.info('stand').remaining, cost - 150);
  // reload keeps it (never refunded, never lost)
  const s2 = new Save(st);
  eq(s2.data.town.deposits.stand, 150);
  eq(s2.data.money, 0);
  // nextGoal counts the remaining part
  s.data.money = cost - 150;
  s.data.businesses.soda = biz('soda').stages.length; // the cheaper L5 mini would be the goal otherwise
  let g = em.nextGoal(100)!;
  eq(g.kind, 'stage'); eq(g.remaining, cost - 150); eq(g.runs, 0);
  // drain in small steps: exactly one purchase, deposit resets, total spent = cost
  s.data.money = 10_000;
  let stages = 0, paid = 0;
  for (let i = 0; i < 1000 && stages === 0; i++) { r = em.deposit('stand', 7.9); paid += r.paid; if (r.stage) stages++; }
  eq(stages, 1); eq(em.stage('stand'), 2);
  eq(paid, cost - 150);
  eq(s.data.money, 10_000 - (cost - 150));
  eq(em.deposited('stand'), 0);
  eq(JSON.parse(st.getItem(SAVE_KEYS.main)!).businesses.stand, 2, 'purchase written');
  // locked business never drains
  s.data.money = 1e6;
  eq(em.deposit('fastFood', 1000).paid, 0);
  eq(s.data.money, 1e6);
  // maxed business never drains
  s.data.businesses.stand = 5;
  eq(em.deposit('stand', 1000).paid, 0);
  g = em.nextGoal(1e9)!;
  ok(g.businessId !== 'stand');
});

test('town: money + deposits + bought stage costs is conserved over any drain pattern', () => {
  const s = new Save(new MemStore());
  const em = new Empire(s, new Economy(s));
  s.data.maxLevelReached = 100;
  const start = 2_000_000;
  s.data.money = start;
  let spent = 0;
  const ids = BUSINESSES.map((b) => b.id);
  for (let i = 0; i < 20000; i++) {
    const id = ids[i % ids.length];
    const before = em.nextCost(id);
    const r = em.deposit(id, (i * 37) % 900 + 0.5);
    if (r.stage) spent += before!;
  }
  let dep = 0;
  for (const id of ids) dep += s.data.town.deposits[id];
  eq(s.data.money + dep + spent, start);
});

test('districts gate businesses: town (Old Town) opens at L5', () => {
  const s = new Save(new MemStore());
  const em = new Empire(s, new Economy(s));
  s.data.money = 1e6;
  ok(!em.isUnlocked('stand'));
  eq(em.buy('stand'), 0);
  s.data.maxLevelReached = 5;
  ok(em.isUnlocked('stand'));
  eq(em.unlockLevel('premiumHouse'), 41);
  eq(em.unlockLevel('stand'), 5);
  eq(em.buy('stand'), 2);
});

// ---------------------------------------------------------------- Passive

interface Rig { st: MemStore; save: Save; p: Passive; credits: number[]; clock: { mono: number; wall: number } }
function rig(st = new MemStore(), clock = { mono: 0, wall: T0 }, rate = 60, tabId = 'A'): Rig {
  const save = new Save(st);
  const credits: number[] = [];
  const p = new Passive({ save, incomePerMin: () => rate, monoNow: () => clock.mono, wallNow: () => clock.wall, storage: st, tabId, onCredit: (a) => credits.push(a) });
  return { st, save, p, credits, clock };
}
function advance(r: Rig, ms: number, frame = 100): void {
  for (let t = 0; t < ms; t += frame) { r.clock.mono += frame; r.clock.wall += frame; r.p.update(); }
}

test('passive: first session pays no offline; online accrual credits every 5 s', () => {
  const r = rig();
  eq(r.p.start(true).kind, 'none');
  ok(r.p.hasLock);
  advance(r, 4900);
  eq(r.save.data.money, 0, 'no credit before 5 s');
  advance(r, 200);
  eq(r.save.data.money, 5);
  eq(r.credits.join(','), '5');
  advance(r, 55000);
  near(r.save.data.money, 60, 1, '60 s at $60/min');
  const saved = JSON.parse(r.st.getItem(SAVE_KEYS.main)!);
  ok(saved.passive.lastSeenWallMs >= T0 + 50000, 'heartbeat saved lastSeen');
});

test('passive: each online step clamped to 2 s', () => {
  const r = rig();
  r.p.start(true);
  r.clock.mono += 60000; r.clock.wall += 60000;
  r.p.update();
  near(r.save.data.passive.remainder + r.save.data.money, 2, 1e-9);
});

test('passive: hidden tab accrues nothing online, releases lock', () => {
  const r = rig();
  r.p.start(true);
  advance(r, 1000);
  r.p.onHide();
  eq(JSON.parse(r.st.getItem(LOCK_KEY)!).id, '');
  const m = r.save.data.money + r.save.data.passive.remainder;
  for (let i = 0; i < 50; i++) { r.clock.mono += 2000; r.p.update(); }
  near(r.save.data.money + r.save.data.passive.remainder, m, 1e-9);
});

function leaveAndReturn(st: MemStore, clock: { mono: number; wall: number }, awayMs: number, rate = 60): { r: Rig; res: ReturnType<Passive['start']> } {
  clock.wall += awayMs;
  clock.mono = 0; // new page = new monotonic origin
  const r = rig(st, clock, rate);
  return { r, res: r.p.start(true) };
}

function session(rate = 60): Rig {
  const r = rig(new MemStore(), { mono: 0, wall: T0 }, rate);
  r.p.start(true);
  advance(r, 1000);
  r.p.onHide();
  return r;
}

test('offline: 20% of rate for 1 h, claim credits once', () => {
  const a = session();
  const money0 = a.save.data.money;
  const { r, res } = leaveAndReturn(a.st, a.clock, HOUR);
  eq(res.kind, 'claim');
  eq(res.amount, 720);   // 60 $/min * 0.2 * 60 min
  eq(res.awayMs, HOUR);
  eq(r.save.data.money, money0, 'not credited before claim');
  eq(r.p.claim(res.seq!), 720);
  eq(r.save.data.money, money0 + 720);
  eq(r.p.claim(res.seq!), 0, 'double claim');
  eq(r.save.data.money, money0 + 720);
  const again = new Save(r.st);
  eq(again.data.passive.pending, null);
  eq(again.data.money, money0 + 720);
});

test('offline: capped at 4 h', () => {
  const a = session();
  const { res } = leaveAndReturn(a.st, a.clock, 10 * HOUR);
  eq(res.amount, 60 * 0.2 * 240);
  eq(res.awayMs, 4 * HOUR);
});

test('offline: < 30 s pays nothing; 30 s-2 min credits silently', () => {
  const a = session();
  const { r, res } = leaveAndReturn(a.st, a.clock, 20_000);
  eq(res.kind, 'tooShort');
  eq(res.amount, 0);
  r.p.onHide();
  const m = r.save.data.money;
  const b = leaveAndReturn(r.st, r.clock, 90_000);
  eq(b.res.kind, 'silent');
  eq(b.res.amount, 18); // 60 * 0.2 * 1.5
  eq(b.r.save.data.money, m + 18);
  eq(b.r.save.data.passive.pending, null);
  eq(b.r.credits.join(','), '18');
});

test('offline: clock rollback pays 0, highWater never decreases', () => {
  const a = session();
  const hw = a.save.data.passive.highWaterWallMs;
  const { r, res } = leaveAndReturn(a.st, a.clock, -HOUR);
  eq(res.kind, 'rollback');
  eq(res.amount, 0);
  eq(r.save.data.passive.highWaterWallMs, hw);
  r.p.onHide();
  // 30 min of real time later the clock is still behind highWater: still nothing.
  const b = leaveAndReturn(r.st, r.clock, 30 * MIN);
  eq(b.res.amount, 0);
  eq(b.r.save.data.passive.highWaterWallMs, hw);
});

test('offline: set clock forward, claim, set back -> nothing extra', () => {
  const a = session();
  const f = leaveAndReturn(a.st, a.clock, 10 * HOUR);           // forward 10 h
  eq(f.r.p.claim(f.res.seq!), 2880);
  f.r.p.onHide();
  const moneyAfter = f.r.save.data.money;
  const back = leaveAndReturn(f.r.st, f.r.clock, -10 * HOUR + 5 * MIN); // back to real time (+5 min real)
  eq(back.res.amount, 0);
  ok(back.res.kind === 'rollback' || back.res.kind === 'none');
  back.r.p.onHide();
  const later = leaveAndReturn(back.r.st, back.r.clock, 2 * HOUR); // still before old highWater
  eq(later.res.amount, 0);
  eq(later.r.save.data.money, moneyAfter);
  later.r.p.onHide();
  // Once real time passes the forward-set mark, only time beyond it counts.
  const past = leaveAndReturn(later.r.st, later.r.clock, 9 * HOUR);
  eq(past.res.kind, 'claim');
  ok(past.res.awayMs <= 1 * HOUR + 10 * MIN, `away ${past.res.awayMs}`);
});

test('offline: reload with pending claim keeps it (same seq, same amount)', () => {
  const a = session();
  const first = leaveAndReturn(a.st, a.clock, 2 * HOUR);
  eq(first.res.kind, 'claim');
  // tab closed before pressing Claim; reopened 10 s later
  const second = leaveAndReturn(first.r.st, first.r.clock, 10_000);
  eq(second.res.kind, 'claim');
  eq(second.res.seq, first.res.seq);
  eq(second.res.amount, first.res.amount);
  eq(second.r.p.claim(first.res.seq!), 1440);
  eq(second.r.p.claim(first.res.seq!), 0);
});

test('offline: unclaimed tokens merge, total stays within 4 h; old seq invalid', () => {
  const a = session();
  const first = leaveAndReturn(a.st, a.clock, 3 * HOUR);
  first.r.p.onHide();
  const second = leaveAndReturn(first.r.st, first.r.clock, 3 * HOUR);
  eq(second.res.kind, 'claim');
  eq(second.res.awayMs, 4 * HOUR);
  eq(second.res.amount, 2880);
  ok(second.res.seq! > first.res.seq!);
  eq(second.r.p.claim(first.res.seq!), 0, 'stale seq');
  eq(second.r.p.claim(second.res.seq!), 2880);
});

test('offline: rate uses current businesses (Empire wiring)', () => {
  const st = new MemStore();
  const clock = { mono: 0, wall: T0 };
  const save = new Save(st);
  const em = new Empire(save, new Economy(save));
  const p = new Passive({ save, incomePerMin: () => em.incomePerMin(), monoNow: () => clock.mono, wallNow: () => clock.wall, storage: st, tabId: 'A' });
  p.start(true); p.onHide();
  clock.wall += HOUR;
  const save2 = new Save(st);
  const em2 = new Empire(save2, new Economy(save2));
  const p2 = new Passive({ save: save2, incomePerMin: () => em2.incomePerMin(), monoNow: () => clock.mono, wallNow: () => clock.wall, storage: st, tabId: 'A' });
  const res = p2.start(true);
  eq(res.amount, 15 * 0.2 * 60);
  eq(p2.ratePerMin(), 15, 'safety cap off by default');
  eq(p2.offlineCapAmount(), 720);
});

test('two tabs: only the lock holder accrues; takeover on hide and when stale', () => {
  const st = new MemStore();
  const clock = { mono: 0, wall: T0 };
  const A = rig(st, clock, 60, 'A');
  A.p.start(true);
  const B = rig(st, clock, 60, 'B');
  eq(B.p.start(true).kind, 'locked');
  ok(!B.p.hasLock);
  for (let i = 0; i < 300; i++) { clock.mono += 100; clock.wall += 100; A.p.update(); B.p.update(); } // 30 s
  near(A.save.data.money, 30, 1);
  eq(B.save.data.money, 0, 'B accrued nothing');
  eq(B.save.data.passive.remainder, 0);
  // A hidden -> B takes over on its next lock refresh and reloads A's progress
  A.p.onHide();
  for (let i = 0; i < 60; i++) { clock.mono += 100; clock.wall += 100; B.p.update(); }
  ok(B.p.hasLock);
  eq(B.save.data.money, A.save.data.money, 'B reloaded A progress;');
  ok(B.save.data.money >= 29);
  // A comes back while B is active -> locked
  eq(A.p.onShow().kind, 'locked');
  // B crashes (no hide, no updates): after 20 s the lock is stale and A takes it
  for (let i = 0; i < 250; i++) { clock.mono += 100; clock.wall += 100; A.p.update(); }
  ok(A.p.hasLock, 'stale lock taken over');
});

// ---------------------------------------------------------------- Unlocks

test('unlock list: level-gated only, sorted, ids by kind', () => {
  const all = allUnlocks();
  ok(all.length > 30, 'has content');
  ok(all.every((u) => u.level > 1), 'nothing at level 1');
  for (let i = 1; i < all.length; i++) ok(all[i - 1].level <= all[i].level, 'sorted by level');
  const by = (id: string) => all.find((u) => u.id === id);
  eq(by('k:diner')?.level, 21);
  eq(by('b:truck')?.level, 8);
  eq(by('i:onion')?.level, 7);
  eq(by('h:knife')?.level, 2);
  eq(by('u:protection')?.level, 3);
  ok(!by('b:stand') && !by('k:classic'), 'start content is not announced');
  eq(all.filter((u) => u.level === 21)[0].kind, 'kitchen', 'kitchen first at its level');
});

test('unlocks: fresh save announces by level reached, once', () => {
  const s = new Save(new MemStore());
  ok(seedSeenUnlocks(s));
  ok(!seedSeenUnlocks(s), 'seeds once');
  eq(pendingUnlocks(s).length, 0);
  s.data.level = 2;
  s.write(); // maxLevelReached -> 3
  const p = pendingUnlocks(s).map((u) => u.id);
  ok(p.includes('h:knife') && p.includes('h:hotplate') && p.includes('u:protection'), p.join(','));
  ok(!p.includes('i:bacon'), 'level 4 not reached yet');
  markUnlocksSeen(s, pendingUnlocks(s));
  eq(pendingUnlocks(s).length, 0);
});

test('unlocks: an existing save is not flooded (older unlocks seeded as seen)', () => {
  const st = new MemStore();
  const s0 = new Save(st);
  s0.data.level = 20; // finished L20 -> reached L21 (Diner)
  s0.write();
  const s = new Save(st);
  seedSeenUnlocks(s);
  const p = pendingUnlocks(s);
  ok(p.length > 0 && p.every((u) => u.level === 21), p.map((u) => u.id).join(','));
  ok(p.some((u) => u.id === 'k:diner'));
});

// ---------------------------------------------------------------- report

if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exitCode = 1;
} else {
  console.log(`${passed} passed, 0 failed`);
}
