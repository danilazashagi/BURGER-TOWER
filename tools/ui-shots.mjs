// UI review shots: every screen at several viewports in one browser session (dev server must run).
// Usage: node tools/ui-shots.mjs [prefix] [--only name1,name2] [--vp desktop,mobile,land,hd]
// Saves screenshots/<prefix>_<screen>_<vp>.png. Headless SwiftShader: visuals only, FPS not valid.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const { chromium } = pw;
const args = process.argv.slice(2);
const prefix = args[0] && !args[0].startsWith('--') ? args[0] : 'ui';
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const only = opt('--only', '') ? opt('--only').split(',') : null;
const VPS = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  hd: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  land: { viewport: { width: 812, height: 375 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const vps = opt('--vp', 'desktop,mobile').split(',');

// each screen: setup JS run in page (fresh save per screen)
const SCREENS = {
  ready: `g.debugMoney(1240); g.debugStep(1.2);`,
  run: `g.debugMoney(3400); g.loadLevel(3); g.autoplay = true; g.debugStart(); g.debugStep(9);`,
  results: `g.debugMoney(900); g.loadLevel(2); g.autoplay = true; g.debugStart(); g.debugStep(70); await sleep(2600); for (let i = 0; i < 12; i++) { const b = document.querySelector('.unlock:not(.closing) .btn'); if (b) b.click(); await sleep(350); } g.debugStep(0.1); await sleep(1500);`,
  town: `g.save.data.maxLevelReached = 9; g.save.data.level = 8; g.loadLevel(8); g.debugMoney(5200); g.debugTown('home'); g.debugStep(2.2); await sleep(200); g.debugStep(0.3);`,
  townpad: `g.save.data.maxLevelReached = 9; g.save.data.level = 8; g.loadLevel(8); g.debugMoney(250); g.debugTown('truck'); g.debugStep(0.5); g.debugTownMove(0, -1); g.debugStep(0.5); g.debugTownMove(null); g.debugStep(1.2);`,
  unlock: `g.debugUnlocks(7); await sleep(700);`,
  kitchen: `g.debugUnlocks(21); await sleep(800);`,
  levels: `g.save.data.maxLevelReached = 27; g.save.data.level = 26; g.ui.onMenu('levels'); await sleep(500);`,
  settings: `g.ui.onMenu('settings'); await sleep(500);`,
  offline: `g.empire.buy && g.debugMoney(0); g.debugOffline(185); await sleep(600);`,
  pause: `g.debugStart(); g.debugStep(2); g.pause(); await sleep(500);`,
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const dir = path.resolve('screenshots');
fs.mkdirSync(dir, { recursive: true });
for (const vp of vps) {
  for (const [name, js] of Object.entries(SCREENS)) {
    if (only && !only.includes(name)) continue;
    // retry: the dev server may full-reload the page when other work touches watched files
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
      const ctx = await browser.newContext(VPS[vp]);
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => { if ((m.type() === 'error') && !m.text().includes('GL Driver')) errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
      await page.goto('http://localhost:5173/');
      await page.waitForFunction(() => window.__game, null, { timeout: 90000 });
      await page.waitForTimeout(400);
      try {
        await page.evaluate(`(async () => { const g = window.__game; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); ${js} })()`);
      } catch (e) { errors.push(`[setup] ${e.message}`); }
      await page.evaluate(() => window.__game.debugStep(0));
      await page.waitForTimeout(250);
      const file = path.join(dir, `${prefix}_${name}_${vp}.png`);
      await page.screenshot({ path: file });
      console.log(`${prefix}_${name}_${vp}.png`, errors.length ? errors.join(' | ') : 'ok');
      await ctx.close();
        break;
      } catch (e) { console.log(`${name}_${vp}: retry (${e.message.split('\n')[0]})`); }
    }
  }
}
await browser.close();
