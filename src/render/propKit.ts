// Shared art helpers for stations, gates and hazards: cached kit geometry, the telescopic station
// arch (header + sign rise on chrome poles that slide out of fixed sleeves, so lifting needs no
// stretched meshes), and the sign textures (bold rounded font, icon badge, outlined label).

import * as THREE from 'three';
import { F, Kit, type KitGeo } from './kit';
import { canvasTexture } from './geo';
import type { Materials } from './Materials';
import type { PropHandles } from './Props';
import { type IconSignSpec, drawIconContent, onSignFood, usesFood } from './SignIcons';

export const SIGN_FONT = '"Nunito UI", "Arial Black", "Segoe UI", sans-serif';
const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
/** Telescopic pole length below the header (covers the tallest tower lift). */
const POLE = 70;

// ---------------------------------------------------------------- geometry cache
const kitCache = new Map<string, KitGeo>();
/** Builds (once per key) and returns merged kit geometry. */
export function kitGeo(key: string, build: (k: Kit) => void): KitGeo {
  let g = kitCache.get(key);
  if (!g) { const k = new Kit(); build(k); g = k.build(); kitCache.set(key, g); }
  return g;
}

/** Adds the lit (+ glow) meshes of a cached kit to a parent. */
export function addKit(parent: THREE.Object3D, mats: Materials, g: KitGeo, shadow = true): THREE.Mesh | null {
  let lit: THREE.Mesh | null = null;
  if (g.lit) { lit = new THREE.Mesh(g.lit, mats.kit); lit.castShadow = shadow; lit.receiveShadow = true; parent.add(lit); }
  if (g.glow) parent.add(new THREE.Mesh(g.glow, mats.kitGlow));
  return lit;
}

// ---------------------------------------------------------------- colours
export function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  if (k >= 0) c.lerp(new THREE.Color('#ffffff'), k); else c.multiplyScalar(1 + k);
  return `#${c.getHexString()}`;
}

// ---------------------------------------------------------------- signs
type SignStyle = 'station' | 'warn' | 'gate';
interface SignOpt { w?: number; h?: number; style?: SignStyle; fg?: string; sub?: string }

const signCache = new Map<string, THREE.CanvasTexture>();
const signMats = new Map<THREE.Texture, THREE.MeshBasicMaterial>();
let fontPending: Array<() => void> | null = null;

function whenFont(redraw: () => void): void {
  if (typeof document === 'undefined' || !document.fonts) return;
  if (document.fonts.check(`900 40px ${SIGN_FONT.split(',')[0]}`)) return;
  if (!fontPending) {
    fontPending = [];
    void document.fonts.load(`900 40px ${SIGN_FONT.split(',')[0]}`).then(() => {
      const list = fontPending ?? [];
      fontPending = null;
      list.forEach((f) => f());
    }).catch(() => { fontPending = null; });
  }
  fontPending.push(redraw);
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, px: number, max: number): number {
  ctx.font = `900 ${px}px ${SIGN_FONT}`;
  const w = ctx.measureText(text).width;
  if (w > max) { px = Math.floor((px * max) / w); ctx.font = `900 ${px}px ${SIGN_FONT}`; }
  return px;
}

/** Rounded sign plate (outline, hazard border for 'warn', gradient body, white rim, gloss). Returns the inset. */
function drawPlate(ctx: CanvasRenderingContext2D, W: number, H: number, bg: string, o: SignOpt): number {
  ctx.clearRect(0, 0, W, H);
  const r = H * 0.24, pad = H * 0.05;
  const warn = o.style === 'warn';
  // outline + body
  ctx.beginPath(); ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, r);
  ctx.fillStyle = '#1c2030'; ctx.fill();
  const inset = pad + H * (warn ? 0.1 : 0.05);
  if (warn) {
    // yellow/black hazard border
    ctx.save(); ctx.beginPath(); ctx.roundRect(pad + 4, pad + 4, W - pad * 2 - 8, H - pad * 2 - 8, r - 4); ctx.clip();
    ctx.fillStyle = '#ffcc1a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#24262b';
    for (let x = -H; x < W + H; x += H * 0.32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H * 0.16, 0); ctx.lineTo(x + H * 0.16 + H, H); ctx.lineTo(x + H, H); ctx.fill(); }
    ctx.restore();
  }
  const g = ctx.createLinearGradient(0, inset, 0, H - inset);
  g.addColorStop(0, shade(bg, 0.25)); g.addColorStop(0.55, bg); g.addColorStop(1, shade(bg, -0.18));
  ctx.beginPath(); ctx.roundRect(inset, inset, W - inset * 2, H - inset * 2, r * 0.8);
  ctx.fillStyle = g; ctx.fill();
  if (!warn) { ctx.lineWidth = H * 0.035; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke(); }
  // gloss
  ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.ellipse(W / 2, inset, W * 0.6, H * 0.32, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  return inset;
}

function drawSign(ctx: CanvasRenderingContext2D, W: number, H: number, label: string, icon: string, bg: string, o: SignOpt): void {
  const inset = drawPlate(ctx, W, H, bg, o);
  const warn = o.style === 'warn';

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let tx = W / 2, tw = W - inset * 2 - H * 0.16;
  if (icon) {
    const cr = H * 0.31, cx = inset + H * 0.1 + cr, cy = H / 2;
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fillStyle = warn ? '#ffcc1a' : '#ffffff'; ctx.fill();
    ctx.lineWidth = H * 0.025; ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.stroke();
    if (icon === '!') {
      ctx.fillStyle = '#e5322b';
      ctx.beginPath(); ctx.moveTo(cx, cy - cr * 0.7); ctx.lineTo(cx + cr * 0.72, cy + cr * 0.52); ctx.lineTo(cx - cr * 0.72, cy + cr * 0.52); ctx.closePath(); ctx.fill();
      fitFont(ctx, '!', cr * 1.0, cr); ctx.fillStyle = '#ffffff'; ctx.fillText('!', cx, cy + cr * 0.12);
    } else {
      ctx.font = `${Math.round(cr * 1.25)}px ${EMOJI_FONT}`;
      ctx.fillText(icon, cx, cy + cr * 0.06);
    }
    tx = (cx + cr + W - inset) / 2 + H * 0.02;
    tw = W - inset - (cx + cr) - H * 0.12;
  }
  const lines = o.sub ? 2 : 1;
  const px = fitFont(ctx, label, H * (lines === 2 ? 0.38 : 0.48), tw);
  const ly = lines === 2 ? H * 0.42 : H * 0.53;
  ctx.lineJoin = 'round';
  ctx.lineWidth = px * 0.2; ctx.strokeStyle = 'rgba(20,22,34,0.85)';
  ctx.strokeText(label, tx, ly + px * 0.06);
  ctx.fillStyle = o.fg ?? '#ffffff'; ctx.fillText(label, tx, ly);
  if (o.sub) {
    const sp = fitFont(ctx, o.sub, H * 0.16, tw);
    ctx.lineWidth = sp * 0.22; ctx.strokeText(o.sub, tx, H * 0.75);
    ctx.fillStyle = o.fg ?? '#ffffff'; ctx.fillText(o.sub, tx, H * 0.75);
  }
}

/** Bold sign texture: rounded coloured plate, icon badge (emoji, or '!' for a warning triangle), outlined label. */
export function signTex(label: string, icon: string, bg: string, o: SignOpt = {}): THREE.CanvasTexture {
  const W = o.w ?? 512, H = o.h ?? 256;
  const key = `${label}|${icon}|${bg}|${o.style ?? ''}|${o.fg ?? ''}|${o.sub ?? ''}|${W}x${H}`;
  let t = signCache.get(key);
  if (t) return t;
  const tex = canvasTexture(W, H, (ctx) => drawSign(ctx, W, H, label, icon, bg, o));
  tex.anisotropy = 8;
  whenFont(() => { drawSign((tex.image as HTMLCanvasElement).getContext('2d')!, W, H, label, icon, bg, o); tex.needsUpdate = true; });
  signCache.set(key, tex);
  t = tex;
  return t;
}

/** Icon-first sign (SignIcons.ts): big pictures of our own food models / stickers + an optional big numeral, on
 *  the same plate as signTex. 2:1, cached per spec; redrawn once the UI font and the food pictures are ready. */
export function iconSignTex(spec: IconSignSpec, W = 512, H = 256): THREE.CanvasTexture {
  const key = `icon|${JSON.stringify(spec)}|${W}x${H}`;
  let t = signCache.get(key);
  if (t) return t;
  const o: SignOpt = { style: spec.style };
  const draw = (ctx: CanvasRenderingContext2D) => {
    const inset = drawPlate(ctx, W, H, spec.bg, o);
    const pad = H * 0.06;
    drawIconContent(ctx, spec, inset + pad, inset + pad * 0.6, W - 2 * (inset + pad), H - 2 * inset - pad * 1.2, SIGN_FONT);
  };
  const tex = canvasTexture(W, H, draw);
  tex.anisotropy = 8;
  const redraw = () => { draw((tex.image as HTMLCanvasElement).getContext('2d')!); tex.needsUpdate = true; };
  whenFont(redraw);
  if (usesFood(spec)) onSignFood(redraw);
  signCache.set(key, tex);
  t = tex;
  return t;
}

const planeCache = new Map<string, THREE.PlaneGeometry>();
/** Sign quad (unlit, cached material per texture). */
export function signMesh(tex: THREE.Texture, w: number, h: number): THREE.Mesh {
  let mat = signMats.get(tex);
  if (!mat) { mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, alphaTest: 0.05 }); signMats.set(tex, mat); }
  const key = `${w.toFixed(3)}x${h.toFixed(3)}`;
  let geo = planeCache.get(key);
  if (!geo) { geo = new THREE.PlaneGeometry(w, h); planeCache.set(key, geo); }
  return new THREE.Mesh(geo, mat);
}

// ---------------------------------------------------------------- arch
export interface ArchOpt {
  /** Header colour (station identity) and darker trim. */
  color: string;
  trim?: string;
  /** Header height (bottom of the header beam above the belt). */
  h?: number;
  /** Sign texture shown on a framed board above the header. */
  sign?: THREE.CanvasTexture;
  /** false = no sign board (the station carries its own sign). */
  board?: boolean;
  /** Warm light strip under the header (glow colour) or none. */
  light?: string | null;
  /** Sleeve colour (lower fixed part of the posts). */
  sleeve?: string;
  /** Extra parts for the fixed (belt) kit and the lifting kit. */
  base?: (k: Kit) => void;
  top?: (k: Kit) => void;
  /** Cache key suffix when base/top depend on more than w/len. */
  key?: string;
}

/**
 * Station arch for width w at local z: fixed sleeves + base parts in the group, header/sign/poles in
 * the lifting group (PropHandles lift contract: lift.position.y = extra; posts = [] as nothing stretches).
 */
export function arch(out: PropHandles, g: THREE.Group, mats: Materials, w: number, z: number, o: ArchOpt, len = 0): THREE.Group {
  const h = o.h ?? 4.3;
  const px = w / 2 + 0.24;
  const trim = o.trim ?? shade(o.color, -0.35);
  const sleeve = o.sleeve ?? '#3a404b';
  const key = `arch|${w}|${len}|${z}|${h}|${o.color}|${trim}|${o.light}|${sleeve}|${o.board}|${o.key ?? ''}`;
  const base = kitGeo(`${key}|base`, (k) => {
    for (const s of [-1, 1]) {
      const x = s * px;
      k.rbox(0.95, 0.16, 0.95, 0.05, x, 0, z, { c: '#2b2f37', ...F.steel });
      k.rbox(0.56, 2.3, 0.56, 0.1, x, 0.14, z, { c: sleeve, ...F.paint });
      k.rbox(0.62, 0.34, 0.62, 0.08, x, 1.5, z, { c: o.color, ...F.gloss, ao: 0 });
      k.rbox(0.62, 0.12, 0.62, 0.04, x, 2.38, z, { c: '#e9eef3', ...F.chrome, ao: 0 });
      for (const [bx, bz] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) k.bolt(x + bx, 0.16, z + bz, 0.06, { c: '#c9d3de', ...F.steel }, 0);
    }
    o.base?.(k);
  });
  addKit(g, mats, base);
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = []; out.baseH = h; out.liftNow = 0;
  const sw = Math.min(3.6, Math.max(2.2, w * 0.8)), sh = sw * 0.5;
  const top = kitGeo(`${key}|top`, (k) => {
    for (const s of [-1, 1]) k.cyl(0.15, 0.15, POLE + h, s * px, h - POLE, z, { c: '#e3e9f0', ...F.chrome, ao: 0 }, 12);
    // header beam with chrome trims, end caps and an under-light
    k.rbox(w + 1.1, 0.72, 0.86, 0.18, 0, h, z, { c: o.color, ...F.gloss, ao: 0.2 }, 0, 0, 0, 2);
    for (const y of [h + 0.06, h + 0.66]) k.bar(0.05, w + 0.9, 0, y, z + 0.44, { c: '#eef2f6', ...F.chrome, ao: 0 }, 'x', 8);
    for (const s of [-1, 1]) k.rbox(0.3, 0.84, 0.96, 0.1, s * (w / 2 + 0.55), h - 0.06, z, { c: trim, ...F.gloss, ao: 0 });
    if (o.light !== null) k.box(w - 0.2, 0.05, 0.4, 0, h - 0.04, z, { c: o.light ?? '#fff1cf', glow: true });
    if (o.board !== false) {
      k.rbox(sw + 0.3, sh + 0.3, 0.22, 0.12, 0, h + 0.72, z, { c: '#232836', ...F.paint, ao: 0 }, 0, 0, 0, 2);
      for (const s of [-1, 1]) k.box(0.16, 0.2, 0.16, s * sw * 0.3, h + 0.6, z, { c: '#232836', ...F.paint, ao: 0 });
    }
    o.top?.(k);
  });
  addKit(lift, mats, top);
  if (o.board !== false && o.sign) {
    const s = signMesh(o.sign, sw, sh);
    s.position.set(0, h + 0.87 + sh / 2, z + 0.115);
    lift.add(s);
  }
  return lift;
}

/** Warning sign on a short post (hazards). Returns the sign mesh; post goes into the kit. */
export function warnPost(k: Kit, x: number, z: number, h = 1.5): void {
  // bevelled foot plate with bolts, post with a base collar and a hazard band, sign bracket on top
  k.rbox(0.5, 0.1, 0.5, 0.04, x, 0, z, { c: '#2b2f37', ...F.steel });
  for (const [bx, bz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) k.bolt(x + bx, 0.1, z + bz, 0.035, { c: '#c9d3de', ...F.steel }, 0);
  k.cyl(0.1, 0.11, 0.12, x, 0.1, z - 0.04, { c: '#3a404b', ...F.steel }, 10);
  k.cyl(0.06, 0.06, h, x, 0.1, z - 0.04, { c: '#c9d3de', ...F.steel }, 8);
  for (let i = 0; i < 4; i++) k.cyl(0.068, 0.068, 0.09, x, 0.42 + i * 0.09, z - 0.04, { c: i & 1 ? '#24262b' : '#ffcc1a', ...F.paint, ao: 0 }, 8);
  k.rbox(0.34, 0.2, 0.05, 0.02, x, 0.1 + h - 0.22, z - 0.07, { c: '#3a404b', ...F.steel, ao: 0 });
}
