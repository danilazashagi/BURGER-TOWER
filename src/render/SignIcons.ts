// Icon-first station / gate signs (2026-12-05): big pictures + big numerals instead of words, so a sign reads at a
// glance from the chase camera even when the drawn tower hides part of the board. Food pictures are our own food
// models (the boot icon renders from render/Icons.ts, passed in once by Game); flames, stars, coins, the ketchup
// bottle, heat waves and arrows are drawn here as stickers (white outline, dark ink). No emoji, no text words.
// One canvas texture per sign kind (cached in propKit like every sign), so draw calls and materials are unchanged.

import { variantFor, type Kind } from '../config/ingredients';

/** A picture on a sign: a food variant (`f:pattyCooked`, `f:burger`) or a drawn sticker (`v:flame`). */
export interface SignPic { ref: string; x: number; y: number; s: number; rot?: number }
/** Sign layout: pictures in a unit box (x, y in -1..1 of the picture area, s = size in picture-area heights). */
export interface IconSignSpec { pics: SignPic[]; num?: string; bg: string; style: 'station' | 'gate' | 'warn' }

// ---------------------------------------------------------------- food pictures (from the boot icon render)
const food = new Map<string, HTMLImageElement>();
const waiting: Array<() => void> = [];
let foodReady = false;

/** Game passes the boot food icons (variant -> PNG data URL). Signs drawn before they decode are redrawn. */
export function setSignFood(icons: Record<string, string>): void {
  const keys = Object.keys(icons);
  let left = keys.length;
  const done = () => {
    if (--left > 0) return;
    foodReady = true;
    for (const f of waiting.splice(0)) f();
  };
  if (!left) return;
  for (const k of keys) {
    const im = new Image();
    im.onload = done;
    im.onerror = done;
    im.src = icons[k];
    food.set(k, im);
  }
}

/** Registers a redraw for a sign that used a food picture before the pictures were ready. */
export function onSignFood(redraw: () => void): void {
  if (!foodReady) waiting.push(redraw);
}

export function signFoodReady(): boolean { return foodReady; }

/** Food picture key for a dispenser kind (what the dispenser drops: raw for the patty family). */
export function kindPic(kind: string | undefined): string {
  const k = (kind ?? 'patty') as Kind;
  return `f:${variantFor(k, 0)}`;
}

// ---------------------------------------------------------------- stickers
const INK = '#2a1f1a';

function sticker(ctx: CanvasRenderingContext2D, s: number, path: () => void, fill: string | CanvasGradient): void {
  ctx.lineJoin = 'round';
  path(); ctx.lineWidth = s * 0.16; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  path(); ctx.lineWidth = s * 0.07; ctx.strokeStyle = INK; ctx.stroke();
  path(); ctx.fillStyle = fill; ctx.fill();
}

function flamePath(ctx: CanvasRenderingContext2D, s: number, k = 1): () => void {
  return () => {
    const w = s * 0.42 * k, h = s * 0.5 * k;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.bezierCurveTo(-w * 1.25, h * 0.9, -w * 1.1, -h * 0.1, -w * 0.35, -h * 0.55);
    ctx.bezierCurveTo(-w * 0.35, -h * 0.15, -w * 0.05, -h * 0.05, 0, -h * 0.2);
    ctx.bezierCurveTo(-w * 0.1, -h * 0.6, w * 0.15, -h * 0.85, w * 0.05, -h);
    ctx.bezierCurveTo(w * 0.75, -h * 0.55, w * 1.3, h * 0.2, w * 0.95, h * 0.62);
    ctx.bezierCurveTo(w * 0.7, h * 0.95, w * 0.3, h, 0, h);
    ctx.closePath();
  };
}

function drawFlame(ctx: CanvasRenderingContext2D, s: number, hot: boolean): void {
  const g = ctx.createLinearGradient(0, s * 0.5, 0, -s * 0.5);
  g.addColorStop(0, hot ? '#d4100a' : '#ff5a12'); g.addColorStop(0.6, hot ? '#ff4a12' : '#ff9a1a'); g.addColorStop(1, '#ffd23f');
  sticker(ctx, s, flamePath(ctx, s), g);
  ctx.save(); ctx.translate(0, s * 0.16);
  flamePath(ctx, s, 0.5)(); ctx.fillStyle = '#ffe680'; ctx.fill();
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, s: number): void {
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 ? 0.22 : 0.5) * s, a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r + s * 0.03);
    }
    ctx.closePath();
  };
  const g = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
  g.addColorStop(0, '#fff07a'); g.addColorStop(1, '#ffb800');
  sticker(ctx, s, path, g);
}

function drawCoin(ctx: CanvasRenderingContext2D, s: number): void {
  const r = s * 0.42;
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#ffe45c'); g.addColorStop(1, '#f2a100');
  sticker(ctx, s, () => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); }, g);
  ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2); ctx.lineWidth = s * 0.04; ctx.strokeStyle = '#c97c00'; ctx.stroke();
  ctx.fillStyle = '#b86a00'; ctx.font = `900 ${Math.round(r * 1.15)}px "Nunito UI", "Arial Black", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, r * 0.06);
}

function drawBottle(ctx: CanvasRenderingContext2D, s: number, body = '#e0261a', cap = '#ffffff'): void {
  const w = s * 0.24, h = s * 0.5;
  const bodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(-w, -h * 0.25);
    ctx.quadraticCurveTo(-w, -h * 0.55, -w * 0.45, -h * 0.6);
    ctx.lineTo(w * 0.45, -h * 0.6);
    ctx.quadraticCurveTo(w, -h * 0.55, w, -h * 0.25);
    ctx.lineTo(w, h * 0.82); ctx.quadraticCurveTo(w, h, w * 0.75, h);
    ctx.lineTo(-w * 0.75, h); ctx.quadraticCurveTo(-w, h, -w, h * 0.82);
    ctx.closePath();
  };
  const capPath = () => {
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.58); ctx.lineTo(-w * 0.32, -h * 0.85); ctx.lineTo(-w * 0.1, -h * 0.98);
    ctx.lineTo(w * 0.1, -h * 0.98); ctx.lineTo(w * 0.32, -h * 0.85); ctx.lineTo(w * 0.5, -h * 0.58); ctx.closePath();
  };
  sticker(ctx, s, capPath, cap);
  const g = ctx.createLinearGradient(-w, 0, w, 0);
  g.addColorStop(0, body); g.addColorStop(0.35, '#ff5a48'); g.addColorStop(1, body);
  sticker(ctx, s, bodyPath, g);
  // label + tomato dot + gloss
  ctx.fillStyle = '#fff4e0'; ctx.beginPath(); ctx.roundRect(-w * 0.78, -h * 0.05, w * 1.56, h * 0.5, w * 0.2); ctx.fill();
  ctx.fillStyle = body; ctx.beginPath(); ctx.arc(0, h * 0.2, w * 0.32, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3aa335'; ctx.beginPath(); ctx.ellipse(0, h * 0.2 - w * 0.33, w * 0.16, w * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.roundRect(-w * 0.72, -h * 0.4, w * 0.25, h * 0.3, w * 0.12); ctx.fill();
}

function drawWaves(ctx: CanvasRenderingContext2D, s: number, color = '#ff7a2a'): void {
  for (let i = -1; i <= 1; i++) {
    const path = () => {
      ctx.beginPath();
      const x = i * s * 0.26;
      ctx.moveTo(x, s * 0.45);
      ctx.bezierCurveTo(x - s * 0.16, s * 0.2, x + s * 0.16, s * 0.05, x, -s * 0.15);
      ctx.bezierCurveTo(x - s * 0.16, -s * 0.3, x + s * 0.1, -s * 0.4, x, -s * 0.48);
    };
    path(); ctx.lineCap = 'round'; ctx.lineWidth = s * 0.17; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    path(); ctx.lineWidth = s * 0.09; ctx.strokeStyle = color; ctx.stroke();
  }
}

function drawWarn(ctx: CanvasRenderingContext2D, s: number): void {
  const path = () => { ctx.beginPath(); ctx.moveTo(0, -s * 0.45); ctx.lineTo(s * 0.5, s * 0.4); ctx.lineTo(-s * 0.5, s * 0.4); ctx.closePath(); };
  sticker(ctx, s, path, '#ffcc1a');
  ctx.fillStyle = INK; ctx.font = `900 ${Math.round(s * 0.55)}px "Nunito UI", "Arial Black", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', 0, s * 0.12);
}

function drawKnife(ctx: CanvasRenderingContext2D, s: number): void {
  const blade = () => {
    ctx.beginPath(); ctx.moveTo(-s * 0.5, s * 0.08); ctx.lineTo(s * 0.12, s * 0.08); ctx.lineTo(s * 0.12, -s * 0.12);
    ctx.quadraticCurveTo(-s * 0.3, -s * 0.12, -s * 0.5, s * 0.08); ctx.closePath();
  };
  const g = ctx.createLinearGradient(0, -s * 0.12, 0, s * 0.08);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b8c4d0');
  sticker(ctx, s, blade, g);
  sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(s * 0.1, -s * 0.12, s * 0.4, s * 0.2, s * 0.06); }, '#2fa84a');
}

/** Sticker pictures (refs `v:<name>`). */
const STICKERS: Record<string, (ctx: CanvasRenderingContext2D, s: number) => void> = {
  flame: (c, s) => drawFlame(c, s, false),
  flameHot: (c, s) => drawFlame(c, s, true),
  star: drawStar,
  coin: drawCoin,
  bottle: (c, s) => drawBottle(c, s),
  waves: (c, s) => drawWaves(c, s),
  warn: drawWarn,
  knife: drawKnife,
};

// ---------------------------------------------------------------- picture drawing
let tmp: HTMLCanvasElement | null = null;

/** Food picture with a white sticker outline (silhouette stamped around it). */
function drawFood(ctx: CanvasRenderingContext2D, key: string, s: number): boolean {
  const im = food.get(key);
  if (!im || !im.complete || !im.naturalWidth) return false;
  const n = Math.ceil(s * 1.12);
  tmp ??= document.createElement('canvas');
  if (tmp.width < n * 2) { tmp.width = n * 2; tmp.height = n * 2; }
  const t = tmp.getContext('2d')!;
  t.clearRect(0, 0, tmp.width, tmp.height);
  t.globalCompositeOperation = 'source-over';
  t.drawImage(im, 0, 0, n, n);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = '#ffffff'; t.fillRect(0, 0, n, n);
  t.globalCompositeOperation = 'source-over';
  const o = s * 0.035;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.drawImage(tmp, 0, 0, n, n, -n / 2 + Math.cos(a) * o, -n / 2 + Math.sin(a) * o, n, n);
  }
  ctx.drawImage(im, -n / 2, -n / 2, n, n);
  return true;
}

function drawPic(ctx: CanvasRenderingContext2D, p: SignPic, cx: number, cy: number, unit: number): void {
  ctx.save();
  ctx.translate(cx + p.x * unit * 0.5, cy + p.y * unit * 0.5);
  if (p.rot) ctx.rotate(p.rot);
  const s = p.s * unit;
  const [kind, name] = p.ref.split(':');
  if (kind === 'v') STICKERS[name]?.(ctx, s);
  else if (!drawFood(ctx, name, s)) {
    // pictures not decoded yet: a plain disc in the plate colour family (redrawn once they arrive)
    ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
  }
  ctx.restore();
}

/** True if the spec uses a food picture (so the sign needs a redraw once they are ready). */
export function usesFood(spec: IconSignSpec): boolean {
  return spec.pics.some((p) => p.ref.startsWith('f:'));
}

/** Draws pictures (+ an optional big numeral on the right) inside the plate's content box. */
export function drawIconContent(ctx: CanvasRenderingContext2D, spec: IconSignSpec, x0: number, y0: number, w: number, h: number, font: string): void {
  const num = spec.num;
  const picW = num ? w * 0.5 : w;
  const cx = x0 + picW / 2, cy = y0 + h / 2;
  for (const p of spec.pics) drawPic(ctx, p, cx, cy, h);
  if (!num) return;
  const tx = x0 + picW + (w - picW) / 2 - h * 0.04, ty = y0 + h * 0.54;
  let px = Math.round(h * 0.86);
  ctx.font = `900 ${px}px ${font}`;
  const mw = (w - picW) * 1.02;
  const tw = ctx.measureText(num).width;
  if (tw > mw) { px = Math.floor((px * mw) / tw); ctx.font = `900 ${px}px ${font}`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = px * 0.2; ctx.strokeStyle = 'rgba(20,22,34,0.9)';
  ctx.strokeText(num, tx, ty + px * 0.05);
  ctx.fillStyle = '#ffffff'; ctx.fillText(num, tx, ty);
}

// ---------------------------------------------------------------- sign catalogue
const P = (ref: string, x = 0, y = 0, s = 0.9, rot = 0): SignPic => ({ ref, x, y, s, rot });

/** Station sign spec (StationType). `kind`/`n`: dispensers. */
export function stationSign(type: string, kind?: string, n?: number): IconSignSpec {
  switch (type) {
    case 'grill': return { bg: '#ff8a1f', style: 'station', pics: [P('v:flame', -0.62, 0.22, 0.62), P('f:pattyCooked', 0.2, -0.05, 1.05), P('v:flame', 0.95, 0.25, 0.5)] };
    case 'hotgrill': return { bg: '#e8231a', style: 'warn', pics: [P('v:flameHot', -0.75, 0.05, 0.85), P('f:pattyBurnt', 0.35, 0.05, 1.0), P('v:flameHot', 1.25, 0.1, 0.7)] };
    case 'doubleGrill': return { bg: '#f08400', style: 'station', num: 'x2', pics: [P('f:pattyCooked', 0, -0.32, 0.92), P('f:pattyCooked', 0, 0.28, 0.92)] };
    case 'cheese': return { bg: '#f2a900', style: 'station', pics: [P('v:waves', -1.05, 0, 0.62), P('f:cheese', 0, 0.05, 1.12), P('v:waves', 1.05, 0, 0.62)] };
    case 'sauce': return { bg: '#e03222', style: 'station', pics: [P('v:bottle', -0.55, 0, 0.95, -0.25), P('f:pattyCooked', 0.55, 0.22, 0.85)] };
    case 'bbq': return { bg: '#7a3218', style: 'station', pics: [P('v:bottle', 0, 0, 0.95, -0.2)] };
    case 'dispenser': case 'megaDispenser':
      return { bg: type === 'megaDispenser' ? '#1f6fe0' : '#1fa34a', style: 'station', num: `x${n ?? (type === 'megaDispenser' ? 8 : 4)}`, pics: [P(kindPic(kind), 0, 0, 1.1)] };
    case 'toaster': return { bg: '#e21e3c', style: 'station', pics: [P('v:waves', 0, -0.55, 0.5), P('f:bunTop', 0, 0.22, 1.12)] };
    case 'slicer': return { bg: '#1f9a44', style: 'station', num: 'x2', pics: [P('f:tomato', -0.25, 0.18, 0.85), P('f:lettuce', 0.3, -0.2, 0.8), P('v:knife', 0.2, 0.55, 0.7, -0.35)] };
    case 'recipeDispenser': return { bg: '#00a5c4', style: 'station', pics: [P('f:burger', 0, 0.02, 1.15), P('v:star', 0.95, -0.55, 0.45), P('v:star', -0.95, -0.55, 0.35)] };
    default: return { bg: '#888888', style: 'station', pics: [P('f:burger', 0, 0, 1.1)] };
  }
}

/** Gate sign spec: the decision numbers stay as big numerals, the picture says what they apply to. */
export function gateSign(id: string, label: string, good: boolean): IconSignSpec {
  const bg = good ? '#1fb847' : '#e5322b';
  const style = good ? 'gate' : 'warn';
  switch (id) {
    case 'add5': return { bg, style, num: label, pics: [P('f:burger', 0, 0, 1.12)] };
    case 'x2patty': return { bg, style, num: 'x2', pics: [P('f:pattyCooked', 0, 0, 1.15)] };
    case 'x2cheese': return { bg, style, num: 'x2', pics: [P('f:cheese', 0, 0, 1.2)] };
    case 'quality': return { bg, style, pics: [P('v:star', -0.95, 0.1, 0.95), P('f:pattyCooked', 0.15, 0.1, 0.95), P('v:star', 1.15, -0.3, 0.6)] };
    case 'valueUp': return { bg, style, num: label.replace(/\s*\$$/, ''), pics: [P('v:coin', 0, 0, 1.0)] };
    case 'lose': return { bg, style, num: label, pics: [P('f:burger', 0, 0, 1.12)] };
    case 'valueDown': return { bg, style, num: label.replace(/\s*\$$/, ''), pics: [P('v:coin', 0, 0, 1.0)] };
    case 'burn': return { bg, style, pics: [P('v:flameHot', -0.85, 0.05, 0.85), P('f:pattyBurnt', 0.2, 0.08, 1.0), P('v:flameHot', 1.15, 0.12, 0.65)] };
    default: return { bg, style, num: label, pics: [] };
  }
}
