// Headless CPU-side performance probe for Burger Tower (dev server must be running: npm run dev).
// Usage: node tools/perf.mjs [--scenarios l5,l86,l100,endless,tall,finish,town,leak,load] [--json out.json] [--url URL]
// Measures per frame (dt 1/60, bot steering): update ms, instance prep ms, renderer.render ms (CPU submit),
// renderer.info calls/tris/geometries/textures/programs, JS heap after GC (CDP), and level-load ms.
// Headless Chromium renders with SwiftShader (CPU): wall-clock FPS is NOT valid; GPU raster cost is excluded
// as far as possible by a small 640x360 viewport. Compare numbers only against runs of this same tool.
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
const url = opt('--url', 'http://localhost:5173/');
const scen = opt('--scenarios', 'l5,l86,l100,endless,tall,finish,town,load,leak').split(',');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
const cdp = await page.context().newCDPSession(page);
const warnings = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) warnings.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => warnings.push(`[pageerror] ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.__game, null, { timeout: 90000 });
await page.waitForTimeout(3500); // let the background GLB loads + idle icon warmup finish
// CPU mode (default): a tiny drawing buffer and a small shadow map so SwiftShader rasterization (GPU work
// on a real device) doesn't back-pressure the command buffer; draw calls, state changes and uploads are
// unchanged, so render() ms ~ CPU submission cost. --full keeps the real 640x360 / 2048 shadow setup.
if (!args.includes('--full')) {
  await page.evaluate(() => {
    const g = window.__game;
    g.renderer.setPixelRatio(1); g.renderer.setSize(64, 36, false);
    g.sun.shadow.mapSize.set(128, 128); g.sun.shadow.map?.dispose(); g.sun.shadow.map = null;
    window.addEventListener('resize', (e) => e.stopImmediatePropagation(), true);
  });
}

// in-page helpers
await page.evaluate(() => {
  const g = window.__game;
  g.timeScale = 1;
  // attribution: count on-demand 3D UI icon renders (render + GPU readback) that land inside measured frames
  let iconRenders = 0; const ir = g.uiIcons.render.bind(g.uiIcons); g.uiIcons.render = (...a) => { iconRenders++; return ir(...a); };
  const stats = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.reduce((x, y) => x + y, 0) / (s.length || 1); return { mean: +m.toFixed(3), p95: +s[Math.floor(s.length * 0.95)]?.toFixed(3), max: +s[s.length - 1]?.toFixed(3) }; };
  window.__perf = {
    stats,
    /** Dismisses unlock/offline popups (they block the run start). */
    closeModals() { for (let i = 0; i < 20 && g.ui.modalOpen; i++) { const m = g.ui.modal; g.ui.modalPrimary(); if (g.ui.modal === m) g.ui.modal?.remove(), (g.ui.modal = null); } },
    /** Runs `frames` frames of update+draw, splitting the timing. */
    frames(frames, until) {
      const up = [], prep = [], ren = [], tot = [];
      let calls = 0, tris = 0, maxCalls = 0, maxTris = 0, maxLayers = 0, n = 0, maxInst = 0;
      const info = g.renderer.info; const icons0 = iconRenders;
      const gl = g.renderer.getContext(); const px = new Uint8Array(4);
      for (let i = 0; i < frames; i++) {
        if (until && until()) break;
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // drain the GPU process (untimed) so render() measures CPU submission, not SwiftShader backlog
        const t0 = performance.now();
        g.update(1 / 60);
        const t1 = performance.now();
        g.ing.begin(); g.world.render(g.ing, g.d); if (!g.stackHidden) g.stack.render(g.ing); g.ing.end(); g.plate.visible = !g.stackHidden;
        const t2 = performance.now();
        g.renderer.render(g.scene, g.camera);
        const t3 = performance.now();
        g.ui.updateFloats(1 / 60);
        up.push(t1 - t0); prep.push(t2 - t1); ren.push(t3 - t2); tot.push(performance.now() - t0);
        calls += info.render.calls; tris += info.render.triangles; n++;
        maxCalls = Math.max(maxCalls, info.render.calls); maxTris = Math.max(maxTris, info.render.triangles);
        maxLayers = Math.max(maxLayers, g.stack.layers.length);
        for (const v of g.ing.variants) maxInst = Math.max(maxInst, g.ing.meshes[v].count);
      }
      return { frames: n, update: stats(up), prep: stats(prep), render: stats(ren), total: stats(tot), callsAvg: Math.round(calls / n), callsMax: maxCalls, trisAvg: Math.round(tris / n), trisMax: maxTris, maxLayers, maxInstancesPerVariant: maxInst, iconRenders: iconRenders - icons0, mem: { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length } };
    },
  };
});

async function heapMB() {
  await cdp.send('HeapProfiler.collectGarbage');
  const h = await cdp.send('Runtime.getHeapUsage');
  return +(h.usedSize / 1048576).toFixed(1);
}

async function runLevel(levelIdx, { upgrades = {}, frames = 3600, finish = false } = {}) {
  return page.evaluate(({ levelIdx, upgrades, frames, finish }) => {
    const g = window.__game; const d = g.save.data;
    const keep = { ...d.upgrades };
    Object.assign(d.upgrades, upgrades);
    const t0 = performance.now();
    window.__perf.closeModals();
    g.loadLevel(levelIdx);
    const loadMs = performance.now() - t0;
    g.autoplay = true; g.debugStart();
    const run = window.__perf.frames(frames, () => g.state !== 'running');
    let fin = null;
    if (finish) fin = window.__perf.frames(900, () => g.state === 'results');
    Object.assign(d.upgrades, keep);
    g.autoplay = false;
    return { level: levelIdx + 1, loadMs: +loadMs.toFixed(1), run, finish: fin, state: g.state };
  }, { levelIdx, upgrades, frames, finish });
}

// allocation sampling during a run (bytes allocated per frame by site)
async function sampleAlloc(fn) {
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 512, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const r = await fn();
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const bySite = new Map();
  let total = 0;
  const walk = (n, stack) => {
    const self = n.selfSize;
    const f = n.callFrame;
    const name = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber + 1}`;
    if (self > 0) { total += self; bySite.set(name, (bySite.get(name) ?? 0) + self); }
    for (const c of n.children) walk(c, stack);
  };
  walk(profile.head, []);
  const top = [...bySite.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${(v / 1024).toFixed(0)} KB  ${k}`);
  return { r, totalKB: Math.round(total / 1024), top };
}

const out = {};
const MAXUP = { startIngredients: 12, burgerValue: 25, multiplier: 10, protection: 8 };
for (const s of scen) {
  if (s === 'l5') out.l5 = await runLevel(4, { finish: true });
  if (s === 'l86') out.l86 = await runLevel(85, { finish: true });
  if (s === 'l100') out.l100 = await runLevel(99, { finish: true });
  if (s === 'endless') out.endless = await runLevel(104, { finish: true });
  if (s === 'tall') {
    // max upgrades: tall tower; then force the 220-layer cap with extra fly-ins
    out.tall = await page.evaluate((MAXUP) => {
      const g = window.__game; const d = g.save.data; const keep = { ...d.upgrades };
      Object.assign(d.upgrades, MAXUP);
      window.__perf.closeModals();
      g.loadLevel(99); g.autoplay = true; g.debugStart();
      const a = window.__perf.frames(1200, () => g.state !== 'running');
      const v = new (g.camera.position.constructor)();
      for (let i = 0; i < 400 && g.stack.canAdd; i++) g.stack.fly('patty', 1, v.set(0, 5, -g.d), i * 0.01);
      const b = window.__perf.frames(1500, () => g.state !== 'running');
      const fin = window.__perf.frames(900, () => g.state === 'results');
      Object.assign(d.upgrades, keep); g.autoplay = false;
      return { natural: a, capped: b, finish: fin };
    }, MAXUP);
  }
  if (s === 'alloc') {
    // steady-state garbage per frame: load + 60 frames first (load-time allocations excluded), then sample
    await page.evaluate(() => { const g = window.__game; window.__perf.closeModals(); g.loadLevel(99); g.autoplay = true; g.debugStart(); window.__perf.frames(60); });
    const res = await sampleAlloc(() => page.evaluate(() => window.__perf.frames(1200, () => window.__game.state !== 'running')));
    await page.evaluate(() => { window.__game.autoplay = false; });
    out.alloc = { frames: res.r.frames, totalKB: res.totalKB, perFrameB: Math.round(res.totalKB * 1024 / res.r.frames), top: res.top };
  }
  if (s === 'town') {
    // Burger Town: every district open, every business at its max stage (worst case), first prepare (results idle
    // work) and open times, then a scripted walk over the whole map at desktop 16:9 and portrait 375x812 aspect.
    out.town = await page.evaluate(async () => {
      const g = window.__game; const d = g.save.data;
      const keepB = { ...d.businesses }; const keepM = d.maxLevelReached; const keepT = JSON.parse(JSON.stringify(d.town));
      const { BUSINESSES } = await import('/src/config/economy.ts');
      for (const b of BUSINESSES) d.businesses[b.id] = b.stages.length;
      d.maxLevelReached = 200; d.town.districtsSeen = 31;
      window.__perf.closeModals();
      g.loadLevel(g.levelIndex);
      const t = g.ensureTown();
      t.loadModels(); await new Promise((r) => setTimeout(r, 1500)); // lazy GLBs (empire/people/town/player)
      const p0 = performance.now(); t.prepare(); const prepareMs = performance.now() - p0;
      const info = g.renderer.info; const prog0 = info.programs?.length;
      const o0 = performance.now(); g.openTown('home'); g.debugStep(0); t.update(1 / 60); t.render(); const openMs = performance.now() - o0;
      const route = [[0, -1], [1, 0], [0, -1], [-1, 0], [-1, 0], [0, 1], [-1, 0], [1, 1], [1, 0], [1, -1], [0, -1], [0, -1], [1, 0], [0, 1]];
      const walk = (w, h) => {
        t.resize(w, h); t.debugTeleport(0, 9);
        const up = [], ren = []; let calls = 0, tris = 0, sumC = 0, sumT = 0;
        const gl = g.renderer.getContext(); const px = new Uint8Array(4);
        for (let i = 0; i < 840; i++) {
          const r = route[Math.floor(i / 60) % route.length]; t.moveOverride = { x: r[0], z: r[1] };
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const a = performance.now(); t.update(1 / 60); g.townUI.update(1 / 60); const b = performance.now(); t.render(); const c = performance.now();
          up.push(b - a); ren.push(c - b); calls = Math.max(calls, info.render.calls); tris = Math.max(tris, info.render.triangles); sumC += info.render.calls; sumT += info.render.triangles;
        }
        t.moveOverride = null;
        return { update: window.__perf.stats(up), render: window.__perf.stats(ren), callsAvg: Math.round(sumC / 840), callsMax: calls, trisAvg: Math.round(sumT / 840), trisMax: tris };
      };
      const desktop = walk(1280, 720);
      const portrait = walk(375, 812);
      const progAfter = info.programs?.length;
      g.leaveTown();
      const o1 = performance.now(); g.openTown('home'); t.update(1 / 60); t.render(); const reopenMs = performance.now() - o1;
      g.leaveTown();
      t.resize(innerWidth, innerHeight);
      Object.assign(d.businesses, keepB); d.maxLevelReached = keepM; d.town = keepT; t.syncState();
      return { prepareMs: +prepareMs.toFixed(1), openMs: +openMs.toFixed(1), reopenMs: +reopenMs.toFixed(1), programsBeforeOpen: prog0, programsAfterWalk: progAfter, desktop, portrait, glb: t.debugInfo().glb, player: t.debugInfo().player, geometries: info.memory.geometries, textures: info.memory.textures };
    });
  }
  if (s === 'load') {
    out.load = await page.evaluate(() => {
      const g = window.__game; const r = [];
      for (const i of [0, 20, 40, 60, 80, 99, 104, 0, 99]) {
        const t0 = performance.now(); g.loadLevel(i); const t1 = performance.now();
        g.debugStep(0); const t2 = performance.now();
        r.push({ level: i + 1, kitchen: g.kitchen, loadMs: +(t1 - t0).toFixed(1), firstDrawMs: +(t2 - t1).toFixed(1), programs: g.renderer.info.programs?.length });
      }
      return r;
    });
  }
  if (s === 'leak') {
    const pts = [];
    pts.push({ step: 0, heapMB: await heapMB(), ...(await page.evaluate(() => { const i = window.__game.renderer.info; return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length }; })) });
    for (let round = 0; round < 4; round++) {
      await page.evaluate((round) => {
        const g = window.__game;
        for (let k = 0; k < 10; k++) { g.loadLevel((round * 10 + k) * 2 + 1); g.debugStep(0.2); }
        for (let k = 0; k < (round < 2 ? 5 : 0); k++) { window.__perf.closeModals(); if (g.openTown('home')) { g.town.update(1 / 60); g.town.render(); g.leaveTown(); } g.debugStep(0); }
      }, round);
      pts.push({ step: (round + 1) * 10, heapMB: await heapMB(), ...(await page.evaluate(() => { const i = window.__game.renderer.info; return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length }; })) });
    }
    out.leak = pts;
  }
}
out.heapMB = await heapMB();
out.warnings = [...new Set(warnings)].slice(0, 20);
const json = opt('--json');
if (json) fs.writeFileSync(json, JSON.stringify(out, null, 2));
const fmt = (r) => r && `upd ${r.update.mean}/${r.update.p95}/${r.update.max}  prep ${r.prep.mean}/${r.prep.max}  render ${r.render.mean}/${r.render.p95}/${r.render.max}  total ${r.total.mean}/${r.total.p95}/${r.total.max} ms | calls ${r.callsAvg}/${r.callsMax} tris ${r.trisAvg}/${r.trisMax} | layers ${r.maxLayers} inst ${r.maxInstancesPerVariant} icons ${r.iconRenders} | geo ${r.mem.geometries} tex ${r.mem.textures} prog ${r.mem.programs} (${r.frames}f)`;
for (const [k, v] of Object.entries(out)) {
  if (v && v.run) { console.log(`${k} L${v.level} load ${v.loadMs} ms\n  run:    ${fmt(v.run)}\n  finish: ${fmt(v.finish)}`); continue; }
  if (k === 'tall') { console.log(`tall\n  natural: ${fmt(v.natural)}\n  capped:  ${fmt(v.capped)}\n  finish:  ${fmt(v.finish)}`); continue; }
  console.log(k, JSON.stringify(v, null, 1));
}
await browser.close();
