// Headless balance/validation sweep for Burger Tower (dev server must be running: npm run dev).
// Usage: node tools/sim.mjs [--from N] [--to N] [--modes bot,idle] [--json out.json] [--url URL]
//   1. __game.debugLevelLengths(): lengths + validator warnings for levels 1..110 (100 + 10 endless).
//   2. __game.debugSim(i, mode) for every level in [from, to] (default 1..110) and mode, 0 upgrades.
//   3. Prints the L1-5 bot payout reference check and a per-kitchen table.
// Deterministic: the sim runs at a fixed dt with seeded levels; rendering is not involved.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const { chromium } = pw;

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const from = Number(opt('--from', '1'));
const to = Number(opt('--to', '110'));
const modes = opt('--modes', 'bot,idle').split(',');
const url = opt('--url', 'http://localhost:5173/');
// L1-5 bot reference run values (= payout: kitchen x1 there). 2026-12-05 v0.3 layouts (L1 = 14.5 s tutorial, L2-5
// trimmed); was 451/702/601/662/1353 on the v0.2 layouts. v0.3 runs make products (debugSim .products), not money.
const REF = [267, 558, 424, 488, 741];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
const errors = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.__game, null, { timeout: 60000 });

const lengths = await page.evaluate((n) => window.__game.debugLevelLengths(n), Math.max(to, 110));
// v0.3 run length 25-45 s (L1 = the tutorial, >= 12 s): LevelCheck.RUN_SEC / TUTORIAL_MIN_SEC
const bad = lengths.filter((l) => l.warnings.length || l.seconds < (l.level === 1 ? 12 : 25) || l.seconds > 45);
console.log(`lengths: ${lengths.length} levels, ${bad.length} with warnings or outside 25-45 s (L1 >= 12 s)`);
for (const l of bad) console.log(`  L${l.level} ${l.kitchen}/${l.archetype} ${l.seconds}s`, l.warnings.join(' | '));

const sims = [];
for (let lv = from; lv <= to; lv++) {
  for (const mode of modes) {
    try {
      sims.push(await page.evaluate(({ i, mode }) => window.__game.debugSim(i, mode), { i: lv - 1, mode }));
    } catch (e) {
      sims.push({ level: lv, mode, error: String(e.message ?? e) });
      console.log(`  L${lv} ${mode}: EXCEPTION ${e.message ?? e}`);
    }
  }
}

const bot = (lv) => sims.find((s) => s.level === lv && s.mode === 'bot');
if (from <= 1 && to >= 5 && modes.includes('bot')) {
  const got = REF.map((_, i) => bot(i + 1)?.payout);
  const ok = got.every((p, i) => p === REF[i]);
  console.log(`reference L1-5 bot: ${got.join('/')} (expected ${REF.join('/')}) ${ok ? 'OK' : 'MISMATCH'}`);
}

const kitchens = [...new Set(lengths.slice(from - 1, to).map((l) => (l.level > 100 ? 'endless' : l.kitchen)))];
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const r0 = (x) => Math.round(x);
console.log('\nkitchen  | levels | sec min/avg/max | bot $ min/avg/max | idle $ avg | bot layers avg/max | cap-hit | hits avg | warn');
for (const k of kitchens) {
  const lv = lengths.slice(from - 1, to).filter((l) => (l.level > 100 ? 'endless' : l.kitchen) === k);
  const ids = new Set(lv.map((l) => l.level));
  const b = sims.filter((s) => ids.has(s.level) && s.mode === 'bot' && !s.error);
  const id = sims.filter((s) => ids.has(s.level) && s.mode === 'idle' && !s.error);
  const sec = lv.map((l) => l.seconds);
  const pay = b.map((s) => s.payout);
  console.log([
    k.padEnd(8), String(lv.length).padStart(6),
    `${Math.min(...sec)}/${avg(sec).toFixed(1)}/${Math.max(...sec)}`.padStart(15),
    `${Math.min(...pay)}/${r0(avg(pay))}/${Math.max(...pay)}`.padStart(17),
    String(r0(avg(id.map((s) => s.payout)))).padStart(10),
    `${r0(avg(b.map((s) => s.layers)))}/${Math.max(...b.map((s) => Math.max(s.layers, s.maxLayers)))}`.padStart(18),
    `${((b.filter((s) => s.capHit).length / Math.max(1, b.length)) * 100).toFixed(0)}%`.padStart(7),
    avg(b.map((s) => s.hazardHits)).toFixed(1).padStart(8),
    String(lv.filter((l) => l.warnings.length).length).padStart(4),
  ].join(' | '));
}
const exc = sims.filter((s) => s.error).length;
const stuck = sims.filter((s) => !s.error && s.payout === 0).length;
console.log(`\nsims: ${sims.length}, exceptions: ${exc}, runs without results: ${stuck}`);
console.log(errors.length ? errors.slice(0, 20).join('\n') : 'no console errors');
const out = opt('--json');
if (out) fs.writeFileSync(out, JSON.stringify({ lengths, sims }, null, 1));
await browser.close();
