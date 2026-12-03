// Headless browser check for Burger Tower (dev server must be running: npm run dev).
// Usage: node tools/shot.mjs <name> [--mobile] [--level N] [--run SEC] [--auto] [--eval "js"] [--url URL]
//   Loads the game, optionally loads a level, simulates SEC seconds via __game.debugStep
//   (autoplay bot with --auto), runs extra JS, saves screenshots/<name>.png and prints
//   debugInfo() + console errors. Desktop = 1280x720, --mobile = 375x812 @dpr2 touch.
// Note: headless Chromium renders WebGL with SwiftShader (CPU). FPS here is NOT valid.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Playwright is pre-installed globally in the cloud container (do not npm-install another version).
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const { chromium } = pw;

const args = process.argv.slice(2);
const name = args[0] ?? 'shot';
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const has = (k) => args.includes(k);
const mobile = has('--mobile');
const url = opt('--url', 'http://localhost:5173/');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext(mobile
  ? { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
  : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GL Driver Message')) errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
const level = opt('--level');
if (level) await page.evaluate((l) => window.__game.loadLevel(Number(l) - 1), level);
const run = Number(opt('--run', '0'));
if (run > 0) {
  await page.evaluate(({ run, auto }) => {
    const g = window.__game; g.autoplay = auto; g.debugStart();
    g.debugStep(run);
  }, { run, auto: has('--auto') });
}
const ev = opt('--eval');
if (ev) console.log('eval:', JSON.stringify(await page.evaluate(ev)));
await page.evaluate(() => window.__game.debugStep(0));
await page.waitForTimeout(300);
const dir = path.resolve('screenshots');
fs.mkdirSync(dir, { recursive: true });
await page.screenshot({ path: path.join(dir, `${name}.png`) });
console.log('info:', JSON.stringify(await page.evaluate(() => window.__game.debugInfo())));
console.log(errors.length ? errors.join('\n') : 'no console errors');
await browser.close();
