// Dev: contact sheet of every 3D UI icon (src/render/UiIcons.ts) -> screenshots/<name>.png
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const name = process.argv[2] ?? 'icons_sheet';
const bg = process.argv[3] ?? '#7cc7f2';
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
await page.goto('http://localhost:5173/');
await page.waitForFunction(() => window.__game, null, { timeout: 90000 });
await page.evaluate(async (bg) => {
  const g = window.__game;
  const names = g.uiIcons.constructor.names();
  const d = document.createElement('div');
  d.style.cssText = `position:fixed;inset:0;z-index:999;background:${bg};display:flex;flex-wrap:wrap;gap:6px;padding:8px;align-content:flex-start;font:700 11px sans-serif`;
  const t0 = performance.now();
  for (const n of names) {
    const c = document.createElement('div');
    c.style.cssText = 'width:110px;text-align:center';
    c.innerHTML = `<img src="${g.uiIcons.get(n)}" style="width:96px;height:96px"><div>${n}</div>`;
    d.append(c);
  }
  const t = performance.now() - t0;
  const c = document.createElement('div'); c.textContent = `${names.length} icons in ${t.toFixed(0)} ms (swiftshader)`; d.append(c);
  document.body.append(d);
}, bg);
await page.waitForTimeout(500);
await page.screenshot({ path: path.resolve('screenshots', `${name}.png`) });
console.log(errs.length ? errs.join('\n') : 'ok');
await browser.close();
