// Per-kitchen environment art: textures (floor, wall, belt), decor prop builders (kit geometry,
// instanced by Environment) and a layout function per kitchen. Coordinates: belt half-width 3.6,
// belt top y = 0, counter top y = COUNTER_Y, kitchen floor y = FLOOR_Y, walls at x = ±WALL_X.
// Modules ('conv', 'ctr*', 'wall') are built in right-side absolute coordinates and mirrored to the
// left by a 180° turn; free props are built at the origin facing +z and turned toward the belt.

import * as THREE from 'three';
import type { KitchenId } from '../config/content';
import { F, Kit, T, hazardStripes, type Col, type ColFn } from './kit';
import { canvasTexture } from './geo';

export const COUNTER_Y = -0.87;
export const FLOOR_Y = -7;
export const WALL_X = 30;
export const CONV_M = 6;
export const CTR_M = 8;
const PI = Math.PI;

// ---------------------------------------------------------------- textures
function rtex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const t = canvasTexture(w, h, draw);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Tiles with a soft per-tile bevel highlight. pick(x, y) chooses the tile colour. */
function tiles(n: number, m: number, grout: string, pick: (x: number, y: number) => string, size = 512, gw = 5, offsetRows = false): THREE.CanvasTexture {
  return rtex(size, size, (ctx) => {
    ctx.fillStyle = grout; ctx.fillRect(0, 0, size, size);
    const sw = size / n, sh = size / m;
    for (let y = 0; y < m; y++) for (let x = -1; x < n; x++) {
      const ox = offsetRows && y % 2 ? sw / 2 : 0;
      const px = x * sw + ox + gw / 2, py = y * sh + gw / 2, w = sw - gw, h = sh - gw;
      if (px + w < 0) continue;
      ctx.fillStyle = pick(((x % n) + n) % n, y);
      ctx.fillRect(px, py, w, h);
      const g = ctx.createLinearGradient(px, py, px + w * 0.3, py + h);
      g.addColorStop(0, 'rgba(255,255,255,0.28)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.10)');
      ctx.fillStyle = g; ctx.fillRect(px, py, w, h);
    }
  });
}

interface BeltStyle { base: string; slat: string; groove: string; edge: string; edge2?: string; dots?: string; chevron?: string }
/** Modular belt: two slats per tile (one tile = 2.4 units), edge guide lines, optional centre chevrons. */
function beltTex(s: BeltStyle): THREE.CanvasTexture {
  return rtex(512, 512, (ctx) => {
    ctx.fillStyle = s.base; ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) {
      const y = i * 128;
      const g = ctx.createLinearGradient(0, y, 0, y + 128);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.12, s.base); g.addColorStop(0.8, s.slat); g.addColorStop(1, s.groove);
      ctx.fillStyle = g; ctx.fillRect(0, y, 512, 128);
      ctx.fillStyle = s.groove; ctx.fillRect(0, y + 122, 512, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(0, y + 128 - 1, 512, 2);
      if (s.dots) { ctx.fillStyle = s.dots; for (let x = 52; x < 470; x += 68) { ctx.beginPath(); ctx.arc(x, y + 62, 4, 0, 7); ctx.fill(); } }
    }
    if (s.chevron) {
      ctx.strokeStyle = s.chevron; ctx.lineWidth = 10; ctx.lineCap = 'round';
      for (let i = 0; i < 2; i++) { const y = 70 + i * 256; ctx.beginPath(); ctx.moveTo(226, y + 26); ctx.lineTo(256, y); ctx.lineTo(286, y + 26); ctx.stroke(); }
    }
    ctx.fillStyle = s.edge; ctx.fillRect(0, 0, 18, 512); ctx.fillRect(494, 0, 18, 512);
    if (s.edge2) { ctx.fillStyle = s.edge2; ctx.fillRect(22, 0, 6, 512); ctx.fillRect(484, 0, 6, 512); }
  });
}

// ---------------------------------------------------------------- signs (atlas cells)
export const SIGN_FONT = '"Nunito UI", "Arial Black", "Segoe UI", sans-serif';
function fit(ctx: CanvasRenderingContext2D, text: string, px: number, max: number): number {
  ctx.font = `900 ${px}px ${SIGN_FONT}`;
  const w = ctx.measureText(text).width;
  if (w > max) { px = Math.floor(px * max / w); ctx.font = `900 ${px}px ${SIGN_FONT}`; }
  return px;
}
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
}
/** Neon tube lettering (coloured glow + white-hot core), optional dark backing board. */
function neon(text: string, color: string, board?: string, sub?: string): SignDef['draw'] {
  return (ctx, w, h) => {
    if (board) { rr(ctx, 4, 4, w - 8, h - 8, h * 0.18); ctx.fillStyle = board; ctx.fill(); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lines = sub ? [[text, 0.42, 0.4], [sub, 0.2, 0.8]] as const : [[text, 0.6, 0.54]] as const;
    for (const [t, sz, yy] of lines) {
      fit(ctx, t, h * sz, w * 0.84);
      ctx.lineJoin = 'round';
      ctx.shadowColor = color; ctx.shadowBlur = h * 0.1;
      ctx.strokeStyle = color; ctx.lineWidth = h * 0.05;
      ctx.strokeText(t, w / 2, h * yy); ctx.strokeText(t, w / 2, h * yy);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = h * 0.016;
      ctx.strokeText(t, w / 2, h * yy);
    }
    if (board) { rr(ctx, 10, 10, w - 20, h - 20, h * 0.15); ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.stroke(); ctx.shadowBlur = 0; }
  };
}
/** Printed/enamel sign: rounded panel, border, big bold label (+ optional small line). */
function printed(text: string, bg: string, fg: string, border: string, sub?: string, stripes = false): SignDef['draw'] {
  return (ctx, w, h) => {
    rr(ctx, 3, 3, w - 6, h - 6, h * 0.16); ctx.fillStyle = border; ctx.fill();
    rr(ctx, h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14, h * 0.12); ctx.fillStyle = bg; ctx.fill();
    if (stripes) {
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#24262b';
      for (let x = -h; x < w + h; x += h * 0.4) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h * 0.2, h); ctx.lineTo(x + h * 0.2 + h * 0.25, h * 0.78); ctx.lineTo(x + h * 0.25, h * 0.78); ctx.fill(); }
      ctx.restore();
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.12)');
    rr(ctx, h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14, h * 0.12); ctx.fillStyle = g; ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const ty = sub ? 0.42 : 0.53;
    fit(ctx, text, h * (sub ? 0.42 : 0.52), w * 0.84);
    ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = h * 0.05; ctx.strokeText(text, w / 2, h * ty + h * 0.02);
    ctx.fillStyle = fg; ctx.fillText(text, w / 2, h * ty);
    if (sub) { fit(ctx, sub, h * 0.18, w * 0.8); ctx.fillStyle = fg; ctx.globalAlpha = 0.85; ctx.fillText(sub, w / 2, h * 0.76); ctx.globalAlpha = 1; }
  };
}
/** Menu board: dark slate with burger rows and prices. */
function menuBoard(title: string, items: string[], accent: string): SignDef['draw'] {
  return (ctx, w, h) => {
    rr(ctx, 3, 3, w - 6, h - 6, 18); ctx.fillStyle = '#1f232b'; ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = accent; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fit(ctx, title, h * 0.2, w * 0.8); ctx.fillStyle = accent; ctx.fillText(title, w / 2, h * 0.16);
    items.forEach((t, i) => {
      const y = h * (0.38 + i * 0.19);
      ctx.textAlign = 'left'; fit(ctx, t, h * 0.12, w * 0.6); ctx.fillStyle = '#ffffff'; ctx.fillText(t, w * 0.1, y);
      ctx.textAlign = 'right'; ctx.fillStyle = '#ffd54a'; ctx.fillText(`$${3 + i * 2}.99`, w * 0.9, y);
    });
  };
}

// ---------------------------------------------------------------- definitions
export interface Placer {
  z0: number; z1: number;
  /** Where the belt ends (finish counter): conveyor modules stop here. */
  zBelt: number;
  /** Front edge of the finish pickup deck: the side work counters stop under it (their tops are below the deck). */
  zDeck: number;
  rnd: () => number;
  put(name: string, x: number, y: number, z: number, ry?: number, s?: number): void;
  /** Soft contact shadow on a surface at height y. */
  blob(x: number, y: number, z: number, sx: number, sz: number, a?: number): void;
}

export interface SignDef { id: string; w: number; h: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void }

export interface KitchenArt {
  sky: string;
  /** Hemisphere/sun tint for this kitchen (omitted = the approved v0.1 lighting). */
  light?: { sky: string; ground: string; hemi: number; sun: string; sunI: number };
  floor: () => THREE.MeshStandardMaterial;
  /** World units per floor texture tile. */
  floorTile: number;
  wall: () => THREE.MeshStandardMaterial;
  wallTile: number;
  belt: () => THREE.CanvasTexture;
  /** Optional textured counter-top strip (marble, formica, plate...) and its tile size. */
  counterTop?: () => THREE.MeshStandardMaterial;
  topTile: number;
  props: Record<string, (k: Kit) => void>;
  /** Props drawn with the additive holo material instead of glow. */
  holo?: Record<string, (k: Kit) => void>;
  signs?: SignDef[];
  /** LOD: far instances of a set are drawn with the named lite set instead. */
  lod?: Record<string, string>;
  layout: (p: Placer) => void;
}

// ---------------------------------------------------------------- shared modules
interface ConvPal { hubGlow?: boolean; rail: Col; railF?: { r: number; m: number }; cap: Col | ColFn; capGlow?: boolean; capF?: { r: number; m: number }; panel: Col; panelF?: { r: number; m: number }; slot: Col; hub: Col; bolt: Col; leg: Col }

/** Conveyor side frames (both sides), CONV_M long, centred on z = 0. */
function conveyor(k: Kit, p: ConvPal, lite = false): void {
  const M = CONV_M;
  for (const s of [-1, 1]) {
    k.rbox(0.4, 0.66, M, 0.1, s * 3.8, -0.24, 0, { c: p.rail, ...(p.railF ?? F.steel) });
    k.box(0.44, 0.07, M, s * 3.8, 0.4, 0, { c: p.cap, glow: p.capGlow, ...(p.capF ?? F.paint), ao: 0 });
    k.box(0.86, 1.1, M, s * 4.1, -1.36, 0, { c: p.panel, ...(p.panelF ?? F.paint), ao: 0.2 });
    if (lite) continue;
    // recessed slot with roller hubs, bolts at the module ends
    k.box(0.05, 0.42, M - 0.5, s * 4.54, -0.95, 0, { c: p.slot, r: 0.8, ao: 0 });
    for (let z = -M / 2 + 0.75; z < M / 2; z += 1.5) k.bar(0.15, 0.1, s * 4.56, -0.74, z, { c: p.hub, ...F.steel, ao: 0, glow: p.hubGlow }, 'x', 8);
    for (const z of [-M / 2 + 0.25, M / 2 - 0.25]) for (const y of [-0.42, -1.12]) k.bolt(s * 4.53, y, z, 0.07, { c: p.bolt, ...F.steel }, 0, 0, -s * PI / 2);
    k.box(0.34, 5.6, 0.34, s * 3.2, FLOOR_Y + 0.1, 0, { c: p.leg, ...F.steel, ao: 0.5 });
    k.rbox(0.8, 0.14, 0.8, 0.05, s * 3.2, FLOOR_Y, 0, { c: p.leg, ...F.steel });
  }
  if (lite) return;
  k.box(6.4, 0.3, 0.3, 0, -1.9, 0, { c: p.leg, ...F.steel });
  k.box(7.4, 0.6, M, 0, -0.62, 0, { c: p.slot, r: 0.8, ao: 0 }); // belt body (seen only through the gaps)
}

interface CtrPal { body: Col | ColFn; bodyF?: { r: number; m: number }; top: Col | ColFn; topF?: { r: number; m: number }; nose: Col; noseF?: { r: number; m: number }; noseGlow?: boolean; door: Col | ColFn; doorF?: { r: number; m: number }; handle: Col; kick: Col | ColFn; back: Col }

/** Work counter beside the belt (right side, x 5.1 .. 10.9), CTR_M long, top at COUNTER_Y. */
function counter(k: Kit, p: CtrPal, lite = false): void {
  const M = CTR_M, x0 = 5.1, x1 = 10.9, cx = (x0 + x1) / 2, w = x1 - x0;
  const yb = COUNTER_Y - 2.3;
  k.box(w, 2.1, M, cx, yb, 0, { c: p.body, ...(p.bodyF ?? F.paint), ao: 0.35 });
  k.box(w + 0.1, 0.3, M, cx, yb, 0, { c: p.kick, ...F.paint, ao: 0 });
  // doors on the belt-facing side
  for (let i = 0; i < (lite ? 0 : 2); i++) {
    const z = -M / 2 + (i + 0.5) * (M / 2);
    k.rbox(0.08, 1.45, M / 2 - 0.25, 0.03, x0 - 0.02, yb + 0.45, z, { c: p.door, ...(p.doorF ?? F.paint), ao: 0.15 });
    k.bar(0.05, M / 2 - 1.2, x0 - 0.12, yb + 1.7, z, { c: p.handle, ...F.chrome, ao: 0 }, 'z', 8);
  }
  k.box(w + 0.2, 0.2, M, cx, COUNTER_Y - 0.2, 0, { c: p.top, ...(p.topF ?? F.steel), ao: 0.1 });
  k.bar(0.12, M, x0 - 0.04, COUNTER_Y - 0.11, 0, { c: p.nose, glow: p.noseGlow, ...(p.noseF ?? F.paint), ao: 0 }, 'z', 10);
  k.box(0.2, 0.5, M, x1 + 0.05, COUNTER_Y - 0.05, 0, { c: p.back, ...F.paint, ao: 0.2 });
}

/** Places sub-props at a local offset inside a module. */
function at(k: Kit, x: number, y: number, z: number, ry: number, fn: () => void, s = 1): void {
  const prev = k.base;
  const m = T(x, y, z, 0, ry, 0, s, s, s);
  k.base = prev ? prev.clone().multiply(m) : m;
  fn();
  k.base = prev;
}

// ---------------------------------------------------------------- small props (origin at base centre)
function squeezeBottle(k: Kit, body: Col, cap: Col, label = '#ffffff'): void {
  k.lathe([[0, 0], [0.3, 0], [0.34, 0.08], [0.36, 0.9], [0.32, 1.15], [0.16, 1.32], [0, 1.34]], 0, 0, 0, { c: body, ...F.gloss }, 10);
  k.cyl(0.365, 0.365, 0.34, 0, 0.32, 0, { c: label, ...F.paint, ao: 0 }, 10, 0, 0, 0, true);
  k.cone(0.12, 0.42, 0, 1.3, 0, { c: cap, ...F.paint, ao: 0 }, 8);
}
function pot(k: Kit, body: Col, lid: Col, r = 0.75, h = 0.9): void {
  k.lathe([[0, 0], [r * 0.95, 0], [r, 0.06], [r, h], [r * 1.06, h + 0.04], [r * 0.98, h + 0.06], [0, h]], 0, 0, 0, { c: body, ...F.steel }, 14);
  k.lathe([[0, h + 0.04], [r * 1.02, h + 0.04], [r * 0.9, h + 0.16], [r * 0.3, h + 0.24], [0, h + 0.25]], 0, 0, 0, { c: lid, ...F.steel }, 14);
  k.sphere(0.1, 0, h + 0.3, 0, { c: '#2a2d33', ...F.paint });
  for (const s of [-1, 1]) k.torus(0.13, 0.04, s * (r + 0.08), h * 0.8, 0, { c: '#2a2d33', ...F.paint }, 0, 0, PI / 2, 10, 6);
}
function bunTray(k: Kit, tray: Col, n = 3): void {
  k.rbox(1.6, 0.1, 1.1, 0.04, 0, 0, 0, { c: tray, ...F.paint });
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.5;
    k.dome(0.24, x, 0.1, 0.15 * (i % 2 ? 1 : -1), { c: '#f2a24a', ...F.gloss }, 0.75, 12);
    for (let j = 0; j < 4; j++) k.sphere(0.03, x + Math.cos(j * 1.7) * 0.11, 0.27, 0.15 * (i % 2 ? 1 : -1) + Math.sin(j * 1.7) * 0.1, { c: '#fff6dc', ao: 0 }, 1, 0.6, 1.4, 5, 3);
  }
}
function board(k: Kit): void {
  k.rbox(2.0, 0.14, 1.2, 0.05, 0, 0, 0, { c: '#c98a4b', ...F.wood });
  k.sphere(0.32, -0.45, 0.42, 0, { c: '#e8302a', ...F.gloss }, 1, 0.85, 1);
  k.cone(0.12, 0.12, -0.45, 0.66, 0, { c: '#3d9b35', ao: 0 }, 5);
  k.sphere(0.3, 0.3, 0.38, -0.2, { c: '#6cc83a', ...F.matte }, 1.1, 0.8, 1);
  k.box(0.9, 0.03, 0.18, 0.45, 0.15, 0.32, { c: '#e8eef5', ...F.chrome, ao: 0 });
  k.rbox(0.42, 0.1, 0.14, 0.03, 1.05, 0.14, 0.32, { c: '#2a2a2a', ...F.paint });
}
function cup(k: Kit, c: Col, stripe: Col, h = 0.8): void {
  k.lathe([[0, 0], [0.24, 0], [0.32, h], [0, h]], 0, 0, 0, { c: (_x, y) => (y > h * 0.35 && y < h * 0.6 ? stripe : c), ...F.paint }, 14);
  k.cyl(0.34, 0.34, 0.06, 0, h, 0, { c: '#ffffff', ...F.paint, ao: 0 }, 14);
  k.cyl(0.035, 0.035, 0.5, 0.08, h, 0, { c: stripe, ...F.paint, ao: 0 }, 6, 0, 0, -0.2);
}
function fryer(k: Kit): void {
  k.rbox(1.8, 0.9, 1.4, 0.08, 0, 0, 0, { c: '#d9e1ea', ...F.steel });
  k.box(1.5, 0.05, 1.1, 0, 0.9, 0, { c: '#c58a1a', r: 0.15, ao: 0 });
  for (const x of [-0.42, 0.42]) {
    k.box(0.66, 0.45, 0.9, x, 0.85, 0, { c: '#8d96a3', ...F.steel, ao: 0.1 });
    for (let i = 0; i < 7; i++) k.box(0.07, 0.4, 0.07, x - 0.22 + (i % 4) * 0.15, 1.1 + (i % 3) * 0.05, -0.25 + Math.floor(i / 2) * 0.17, { c: '#ffcf3a', r: 0.5, ao: 0.1 }, 0.2 * ((i % 3) - 1), 0, 0.15 * ((i % 2) - 0.5));
    k.bar(0.04, 0.9, x, 1.25, 0.65, { c: '#d32f2f', ...F.paint, ao: 0 }, 'z', 6);
  }
}

// ---------------------------------------------------------------- CLASSIC
const CLASSIC_CONV: ConvPal = { rail: '#d6dde6', cap: '#ff8f1f', panel: '#e9eef3', panelF: F.steel, slot: '#3a414c', hub: '#c9d3de', bolt: '#9aa6b4', leg: '#8a95a3' };
const CLASSIC_CTR: CtrPal = { body: '#e3e9ef', bodyF: F.steel, top: '#f1f5f9', nose: '#e8302a', door: '#e8302a', doorF: F.gloss, handle: '#f2f5f8', kick: '#3b414b', back: '#d7dee6' };

function fridge(k: Kit): void {
  k.rbox(3.4, 7.2, 2.6, 0.18, 0, 0, 0, { c: '#e6ecf2', ...F.steel }, 0, 0, 0, 2);
  for (const x of [-0.84, 0.84]) {
    k.rbox(1.6, 4.4, 0.12, 0.05, x, 2.5, 1.3, { c: '#f4f7fa', ...F.steel, ao: 0.1 });
    k.rbox(1.6, 2.2, 0.12, 0.05, x, 0.2, 1.3, { c: '#f4f7fa', ...F.steel, ao: 0.1 });
    k.bar(0.07, 2.6, x * 0.2 + (x > 0 ? 0.2 : -0.2) * 0, 4.6, 1.45, { c: '#e8302a', ...F.gloss, ao: 0 }, 'y', 8);
  }
  k.box(3.42, 0.5, 2.62, 0, 6.5, 0, { c: '#e8302a', ...F.gloss, ao: 0 });
  k.box(1.0, 0.35, 0.05, -1.0, 6.6, 1.32, { c: '#7fd6ff', glow: true });
  k.box(3.0, 0.1, 2.2, 0, 7.2, 0, { c: '#b8c3cf', ...F.steel });
}
function range(k: Kit, lite = false): void {
  k.rbox(4.2, 3.6, 2.8, 0.14, 0, 0, 0, { c: '#e3e9ef', ...F.steel }, 0, 0, 0, lite ? 1 : 2);
  k.box(4.0, 0.12, 2.6, 0, 3.6, 0, { c: '#2c3038', ...F.paint, ao: 0 });
  k.rbox(3.0, 1.6, 0.1, 0.06, 0, 0.6, 1.4, { c: '#2b3440', ...F.glass, ao: 0 });
  k.box(2.6, 1.2, 0.04, 0, 0.8, 1.46, { c: '#ff9a3c', glow: true });
  k.bar(0.07, 3.0, 0, 2.5, 1.55, { c: '#e8302a', ...F.gloss, ao: 0 }, 'x', 8);
  if (lite) {
    // distant LOD: hob plates only
    for (const [x, z] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) k.cyl(0.5, 0.5, 0.06, x, 3.66, z, { c: '#555c66', ...F.steel, ao: 0 }, 8);
    return;
  }
  for (let i = 0; i < 5; i++) k.cyl(0.14, 0.14, 0.15, -1.6 + i * 0.8, 3.05, 1.36, { c: '#e8302a', ...F.gloss, ao: 0 }, 10, PI / 2);
  for (const [x, z] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) k.torus(0.45, 0.06, x, 3.72, z, { c: '#555c66', ...F.steel, ao: 0 }, PI / 2, 0, 0, 16, 6);
  at(k, -1, 3.72, -0.6, 0.4, () => pot(k, '#d7dee6', '#c4ccd6', 0.55, 0.7));
  // frying pan with a sizzling patty
  k.cyl(0.62, 0.55, 0.16, 1, 3.72, 0.6, { c: '#2c2f35', ...F.steel }, 18);
  k.bar(0.06, 1.1, 1.9, 3.85, 0.9, { c: '#2c2f35', ...F.paint, ao: 0 }, 'x', 6);
  k.cyl(0.4, 0.42, 0.14, 1, 3.86, 0.6, { c: '#7a3d1e', ...F.matte }, 14);
}
function shelf(k: Kit, lite = false): void {
  const W = 3.6, D = 1.4;
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) k.box(0.12, 7.4, 0.12, x, 0, z, { c: '#b9c4d0', ...F.steel, ao: 0.1 });
  const items: Array<[Col, number, number]> = [['#ffcc2e', 0.9, 0.7], ['#e8302a', 0.7, 0.9], ['#3fa34d', 0.8, 0.6], ['#ff8f1f', 0.7, 0.8], ['#ffffff', 0.9, 0.55]];
  for (let i = 0; i < 4; i++) {
    const y = 0.6 + i * 1.8;
    k.box(W + 0.2, 0.1, D + 0.1, 0, y, 0, { c: '#d7dee6', ...F.steel, ao: 0 });
    let x = -W / 2 + 0.25;
    for (let j = 0; x < W / 2 - 0.4; j++) {
      const [c, w, h] = items[(i * 2 + j) % items.length];
      if ((i + j) % 3 === 0) k.cyl(w * 0.4, w * 0.4, h * 1.1, x + w * 0.4, y + 0.1, 0.05, { c, ...F.paint }, lite ? 6 : 12);
      else if (lite) k.box(w, h, 0.9, x + w / 2, y + 0.1, 0, { c, ...F.paint });
      else k.rbox(w, h, 0.9, 0.06, x + w / 2, y + 0.1, 0, { c, ...F.paint });
      x += w + 0.12;
    }
  }
}
function pendantLamp(k: Kit, shade: Col, inner: Col, bulb: Col, r = 1.25, cord: Col = '#2b2f36'): void {
  k.lathe([[0.25, 0.9], [0.32, 0.7], [r * 0.9, 0.1], [r, 0]], 0, 0, 0, { c: shade, ...F.gloss, ao: 0.15 }, 20);
  k.lathe([[r * 0.98, 0.0], [r * 0.88, 0.1], [0.3, 0.68]], 0, 0, 0, { c: inner, glow: true }, 20);
  k.sphere(0.32, 0, 0.12, 0, { c: bulb, glow: true }, 1, 0.8, 1, 12, 6);
  k.cyl(0.18, 0.18, 0.25, 0, 0.85, 0, { c: cord, ...F.paint }, 10);
  k.cyl(0.035, 0.035, 6, 0, 1.05, 0, { c: cord, ...F.paint, ao: 0 }, 5);
}
function classicWall(k: Kit): void {
  const M = 16, x = WALL_X - 0.2;
  // red + mustard bands and a steel chair rail along the wall
  k.box(0.3, 1.2, M, x, FLOOR_Y + 3.2, 0, { c: '#e8302a', ...F.gloss, ao: 0 });
  k.box(0.3, 0.45, M, x - 0.02, FLOOR_Y + 4.6, 0, { c: '#ffc21c', ...F.gloss, ao: 0 });
  k.box(0.5, 0.5, M, x, FLOOR_Y, 0, { c: '#5a6270', ...F.paint, ao: 0 });
  // shelf with pots and a menu light box
  k.box(1.0, 0.14, 6, x - 0.5, FLOOR_Y + 8.4, -3, { c: '#c9d3de', ...F.steel, ao: 0 });
  for (let i = 0; i < 5; i++) k.rbox(0.8, 0.9 + (i % 2) * 0.4, 0.8, 0.12, x - 0.55, FLOOR_Y + 8.54, -5.2 + i * 1.1, { c: ['#e8302a', '#ffc21c', '#ffffff', '#ff8f1f', '#3fa34d'][i], ...F.gloss });
  k.rbox(0.3, 3.6, 6.8, 0.12, x - 0.1, FLOOR_Y + 10.3, 4, { c: '#e8302a', ...F.gloss, ao: 0 });
}

const CLASSIC: KitchenArt = {
  sky: '#bfe6fb',
  floor: () => new THREE.MeshStandardMaterial({ map: tiles(4, 4, '#e3caa0', (x, y) => ((x + y) % 2 ? '#fff6e6' : ((x * 3 + y) % 5 === 0 ? '#ff6b4f' : '#ffe6c2'))), roughness: 0.45 }),
  floorTile: 6,
  wall: () => new THREE.MeshStandardMaterial({ map: tiles(4, 8, '#cfdbe5', () => '#ffffff', 512, 6, true), roughness: 0.35 }),
  wallTile: 4,
  topTile: 3,
  belt: () => beltTex({ base: '#fbfcfd', slat: '#e8edf2', groove: '#b9c4cf', edge: '#ff9b21', edge2: '#ffd35a' }),
  props: {
    conv: (k) => conveyor(k, CLASSIC_CONV),
    ctrA: (k) => {
      counter(k, CLASSIC_CTR);
      at(k, 6.3, COUNTER_Y, -2.6, 0, () => squeezeBottle(k, '#e8302a', '#ffffff'));
      at(k, 6.9, COUNTER_Y, -2.2, 0, () => squeezeBottle(k, '#ffc21c', '#e8302a'));
      at(k, 6.5, COUNTER_Y, -1.6, 0, () => squeezeBottle(k, '#e8302a', '#ffffff'), 0.85);
      at(k, 8.6, COUNTER_Y, 1.6, 0.3, () => bunTray(k, '#e8302a'));
      at(k, 9.6, COUNTER_Y, -1.8, 0, () => cup(k, '#e8302a', '#ffffff'));
      at(k, 10.1, COUNTER_Y, -1.2, 0, () => cup(k, '#ffc21c', '#e8302a', 0.7));
    },
    ctrB: (k) => {
      counter(k, CLASSIC_CTR);
      at(k, 7.6, COUNTER_Y, -1.6, 0.2, () => pot(k, '#dde4ec', '#c4ccd6'));
      at(k, 7.2, COUNTER_Y, 2.0, -0.35, () => board(k));
      at(k, 9.8, COUNTER_Y, 0.2, 0, () => squeezeBottle(k, '#ffc21c', '#e8302a'));
    },
    ctrC: (k) => {
      counter(k, CLASSIC_CTR);
      at(k, 7.6, COUNTER_Y, 0.4, 0, () => fryer(k));
      at(k, 9.9, COUNTER_Y, -2.4, 0, () => cup(k, '#e8302a', '#ffffff'));
      at(k, 9.5, COUNTER_Y, 2.6, 0, () => bunTray(k, '#ffc21c', 2), 0.9);
    },
    fridge, range: (k) => range(k), shelf: (k) => shelf(k),
    rangeLite: (k) => range(k, true), shelfLite: (k) => shelf(k, true),
    lamp: (k) => pendantLamp(k, '#ff7a1f', '#fff1cf', '#fff7d6'),
    wall: classicWall,
    convLite: (k) => conveyor(k, CLASSIC_CONV, true),
    ctrLite: (k) => counter(k, CLASSIC_CTR, true),
  },
  signs: [
    { id: 'menu', w: 6.4, h: 3.4, draw: menuBoard('BURGERS', ['CLASSIC', 'CHEESE', 'BACON'], '#ffc21c') },
    { id: 'menu2', w: 6.4, h: 3.4, draw: menuBoard('COMBOS', ['FRIES + DRINK', 'DOUBLE', 'TOWER'], '#ff8f1f') },
    { id: 'kitchen', w: 8, h: 2.4, draw: printed('BURGER KITCHEN', '#e8302a', '#ffffff', '#ffc21c') },
  ],
  lod: { conv: 'convLite', ctrA: 'ctrLite', ctrB: 'ctrLite', ctrC: 'ctrLite', range: 'rangeLite', shelf: 'shelfLite' },
  layout: (p) => {
    standardLayout(p, ['ctrA', 'ctrB', 'ctrC']);
    let i = 0;
    for (let z = p.z0 - 8; z > p.z1; z -= 11, i++) {
      for (const s of [-1, 1]) {
        const pick = (i + (s > 0 ? 1 : 0)) % 3;
        const x = s * (14.5 + p.rnd() * 3);
        const ry = s > 0 ? -PI / 2 : PI / 2;
        if (pick === 0) { p.put('fridge', x, FLOOR_Y, z, ry); p.blob(x, FLOOR_Y, z, 4.2, 3.4); }
        else if (pick === 1) { p.put('range', x, FLOOR_Y, z, ry); p.blob(x, FLOOR_Y, z, 4.8, 3.6); }
        else { p.put('shelf', x + s * 2, FLOOR_Y, z, ry); p.blob(x + s * 2, FLOOR_Y, z, 4.2, 2.2); }
      }
    }
    for (let z = p.z0 - 4, j = 0; z > p.z1; z -= 12, j++) p.put('lamp', (j % 2 ? 1 : -1) * 12.5, 8.8, z);
    // menu boards sit in the red frames of the wall modules (module centre z + 4)
    let j = 0;
    for (let z = p.z0; z > p.z1 - 16; z -= 16, j++) {
      p.put(j % 2 ? 'sign:menu2' : 'sign:menu', WALL_X - 0.5, FLOOR_Y + 12.1, z + 4, -PI / 2);
      p.put(j % 2 ? 'sign:menu' : 'sign:menu2', -WALL_X + 0.5, FLOOR_Y + 12.1, z - 4, PI / 2);
      if (j % 3 === 1) p.put('sign:kitchen', WALL_X - 0.5, FLOOR_Y + 16.5, z - 3, -PI / 2);
    }
  },
};

/** Conveyor modules, counters on both sides and wall modules (shared by every kitchen). */
function standardLayout(p: Placer, ctr: string[], wall = 'wall'): void {
  // every other module is turned 180° so the gear motor of the Blender module alternates sides (symmetric otherwise)
  for (let z = p.z0, k = 0; z - CONV_M / 2 > p.zBelt - 0.01; z -= CONV_M, k++) p.put('conv', 0, 0, z, k % 2 ? PI : 0);
  let n = 0;
  for (let z = p.z0; z > p.z1 - CTR_M && z + CTR_M / 2 > p.zDeck; z -= CTR_M, n++) {
    p.put(ctr[n % ctr.length], 0, 0, z);
    p.put(ctr[(n + 1) % ctr.length], 0, 0, z, PI);
  }
  for (let z = p.z0; z > p.z1 - 16; z -= 16) { p.put(wall, 0, 0, z); p.put(wall, 0, 0, z, PI); }
}


// ---------------------------------------------------------------- DINER
const DINER_CONV: ConvPal = { rail: '#eef2f6', railF: F.chrome, cap: '#ff1744', capF: F.gloss, panel: '#14b8a6', panelF: F.gloss, slot: '#1d2328', hub: '#f2f5f8', bolt: '#f2f5f8', leg: '#c9d3de' };
const DINER_CTR: CtrPal = { body: '#e21e3c', bodyF: F.gloss, top: '#f6fffd', topF: F.gloss, nose: '#f0f4f8', noseF: F.chrome, door: '#ff4560', doorF: F.gloss, handle: '#f2f5f8', kick: '#1d1d22', back: '#14b8a6' };

function shake(k: Kit, c: Col): void {
  k.lathe([[0, 0], [0.26, 0], [0.08, 0.08], [0.07, 0.3], [0.2, 0.42], [0.34, 1.05], [0.3, 1.1], [0, 1.1]], 0, 0, 0, { c: (_x, y) => (y < 0.35 ? '#dff4ff' : c), ...F.gloss }, 12);
  k.sphere(0.32, 0, 1.12, 0, { c: '#ffffff', ...F.matte, ao: 0.1 }, 1, 0.7, 1, 10, 6);
  k.sphere(0.11, 0.04, 1.42, 0, { c: '#e0102c', ...F.gloss, ao: 0 }, 1, 1, 1, 8, 6);
  k.cyl(0.04, 0.04, 0.9, -0.12, 1.0, 0, { c: (_x, y) => (Math.floor(y * 8) % 2 ? '#ff1744' : '#ffffff'), ...F.paint, ao: 0 }, 6, 0, 0, 0.3);
}
function shakeMachine(k: Kit): void {
  k.rbox(1.5, 0.3, 1.1, 0.08, 0, 0, 0, { c: '#e9eef3', ...F.chrome });
  k.rbox(0.5, 2.0, 0.6, 0.12, 0, 0.3, -0.3, { c: '#6fe3d0', ...F.gloss }, 0, 0, 0, 2);
  k.rbox(1.6, 0.5, 0.8, 0.18, 0, 2.2, -0.15, { c: '#6fe3d0', ...F.gloss }, 0, 0, 0, 2);
  for (const x of [-0.5, 0, 0.5]) {
    k.cyl(0.04, 0.04, 0.5, x, 1.7, 0.1, { c: '#f2f5f8', ...F.chrome, ao: 0 }, 6);
    k.lathe([[0, 0], [0.16, 0], [0.22, 0.7], [0, 0.7]], x, 0.95, 0.1, { c: '#dfe6ee', ...F.chrome, ao: 0.1 }, 10);
  }
}
function napkins(k: Kit): void {
  k.rbox(0.7, 0.7, 0.5, 0.08, 0, 0, 0, { c: '#eef2f6', ...F.chrome });
  k.box(0.5, 0.12, 0.4, 0, 0.66, 0, { c: '#ffffff', ...F.matte, ao: 0 });
}
function pie(k: Kit): void {
  k.lathe([[0, 0], [0.6, 0], [0.7, 0.35], [0.76, 0.4], [0, 0.4]], 0, 0, 0, { c: '#f2f5f8', ...F.chrome }, 14);
  k.lathe([[0, 0.4], [0.6, 0.4], [0.64, 0.62], [0.5, 0.7], [0, 0.72]], 0, 0, 0, { c: (_x, y, z, _a, ny) => (ny > 0.8 && y > 0.66 ? (Math.floor(z * 6) % 2 ? '#d98a3a' : '#f0b860') : '#e8a04c'), ...F.matte }, 14);
  k.box(0.04, 0.05, 0.9, 0.2, 0.72, 0, { c: '#7a1f2b', ao: 0 }, 0, 0.6);
}
function coffee(k: Kit): void {
  k.rbox(1.1, 1.8, 0.9, 0.1, 0, 0, 0, { c: '#2a2d33', ...F.gloss });
  k.box(0.9, 0.1, 0.5, 0, 1.0, 0.3, { c: '#d7dee6', ...F.chrome, ao: 0 });
  k.lathe([[0, 0], [0.3, 0], [0.36, 0.3], [0.3, 0.6], [0.12, 0.7], [0, 0.7]], 0, 0.1, 0.3, { c: (_x, y) => (y < 0.4 ? '#5a2c14' : '#d9eef7'), ...F.glass }, 12);
  k.box(0.08, 0.1, 0.08, 0, 1.7, 0.35, { c: '#43d35a', glow: true });
  for (const [x, z] of [[0.9, -0.2], [1.2, 0.3]]) {
    k.cyl(0.18, 0.16, 0.34, x, 0, z, { c: (_x, y) => (y > 0.18 && y < 0.24 ? '#ff1744' : '#ffffff'), ...F.gloss }, 10);
    k.torus(0.1, 0.03, x + 0.2, 0.17, z, { c: '#ffffff', ...F.gloss, ao: 0 }, 0, 0, 0, 8, 4);
  }
}
function booth(k: Kit, lite = false): void {
  const red = '#e0213d', white = '#fff5f0';
  const seg = lite ? 1 : 2;
  for (const s of [-1, 1]) {
    const z = s * 2.1;
    k.rbox(4.2, 2.6, 1.6, 0.2, 0, 0, z, { c: '#b81731', ...F.gloss }, 0, 0, 0, seg);
    k.rbox(4.0, 0.5, 1.5, 0.22, 0, 2.6, z - s * 0.05, { c: red, ...F.gloss }, 0, 0, 0, seg);
    k.rbox(4.0, 3.4, 0.7, 0.3, 0, 2.6, z + s * 0.6, { c: red, ...F.gloss }, 0, 0, 0, seg);
    for (let i = 0; i < 3; i++) k.box(0.08, 2.9, 0.72, -1.3 + i * 1.3, 2.95, z + s * 0.6, { c: white, ...F.gloss, ao: 0 });
    if (!lite) k.bar(0.12, 4.0, 0, 6.0, z + s * 0.6, { c: white, ...F.gloss, ao: 0 }, 'x', 8);
  }
  k.cyl(0.22, 0.6, 4.6, 0, 0, 0, { c: '#e9eef3', ...F.chrome }, lite ? 6 : 12);
  k.rbox(3.6, 0.25, 2.4, 0.1, 0, 4.6, 0, { c: '#f4fffc', ...F.gloss });
  k.box(3.64, 0.12, 2.44, 0, 4.62, 0, { c: '#e9eef3', ...F.chrome, ao: 0 });
  if (lite) return;
  at(k, -0.8, 4.85, 0.3, 0, () => shake(k, '#ff8fb1'));
  at(k, 0.9, 4.85, -0.4, 0, () => napkins(k));
}
function jukebox(k: Kit): void {
  k.rbox(3.4, 5.0, 2.0, 0.25, 0, 0, 0, { c: '#7d1730', ...F.gloss }, 0, 0, 0, 2);
  k.bar(1.7, 2.0, 0, 5.0, 0, { c: '#7d1730', ...F.gloss }, 'z', 20);
  // glowing tubes along the arch and the sides
  k.torus(1.55, 0.14, 0, 5.0, 1.02, { c: '#ff8a1f', glow: true }, 0, 0, 0, 20, 6, PI);
  k.torus(1.25, 0.12, 0, 5.0, 1.04, { c: '#ff3fd2', glow: true }, 0, 0, 0, 20, 6, PI);
  for (const s of [-1, 1]) k.box(0.22, 4.4, 0.22, s * 1.55, 0.4, 1.0, { c: s > 0 ? '#2ff3ff' : '#ffd23f', glow: true });
  k.rbox(2.2, 1.3, 0.12, 0.15, 0, 3.6, 1.0, { c: '#2a1430', ...F.glass, ao: 0 });
  k.box(1.9, 1.0, 0.05, 0, 3.75, 1.07, { c: '#ffd9a0', glow: true });
  for (let i = 0; i < 7; i++) k.box(2.4, 0.1, 0.12, 0, 0.8 + i * 0.32, 1.02, { c: '#eef2f6', ...F.chrome, ao: 0 });
  k.sphere(0.5, 0, 6.6, 0.6, { c: '#ffd23f', glow: true }, 1, 0.5, 0.4, 10, 6);
}
function stools(k: Kit, lite = false): void {
  for (let i = 0; i < 3; i++) {
    const z = (i - 1) * 2.6;
    k.cyl(0.7, 0.8, 0.15, 0, 0, z, { c: '#d7dee6', ...F.chrome }, lite ? 8 : 14);
    k.cyl(0.12, 0.12, 4.4, 0, 0.15, z, { c: '#eef2f6', ...F.chrome }, lite ? 5 : 8);
    if (!lite) k.torus(0.45, 0.05, 0, 2.2, z, { c: '#eef2f6', ...F.chrome, ao: 0 }, PI / 2, 0, 0, 14, 4);
    k.lathe([[0, 0], [0.85, 0], [0.92, 0.25], [0.8, 0.45], [0, 0.5]], 0, 4.5, z, { c: '#e0213d', ...F.gloss, ao: 0.15 }, lite ? 9 : 16);
    k.cyl(0.92, 0.92, 0.12, 0, 4.45, z, { c: '#eef2f6', ...F.chrome, ao: 0 }, lite ? 9 : 16);
  }
}
function dinerWall(k: Kit): void {
  const M = 16, x = WALL_X - 0.2;
  k.box(0.3, 4.2, M, x, FLOOR_Y, 0, { c: '#14b8a6', ...F.gloss, ao: 0.2 });
  k.box(0.36, 0.35, M, x - 0.03, FLOOR_Y + 4.2, 0, { c: '#eef2f6', ...F.chrome, ao: 0 });
  for (let i = 0; i < 16; i++) k.box(0.32, 0.5, 0.5, x - 0.01, FLOOR_Y + 4.55, -M / 2 + 0.25 + i, { c: '#1d1d22', ...F.gloss, ao: 0 });
  for (let i = 0; i < 16; i++) k.box(0.32, 0.5, 0.5, x - 0.01, FLOOR_Y + 5.05, -M / 2 + 0.75 + i, { c: '#1d1d22', ...F.gloss, ao: 0 });
  k.box(0.36, 0.25, M, x - 0.03, FLOOR_Y + 5.55, 0, { c: '#ff1744', ...F.gloss, ao: 0 });
  // window with a view (glowing sky)
  k.rbox(0.3, 5.2, 6.4, 0.2, x, FLOOR_Y + 8, 4, { c: '#eef2f6', ...F.chrome });
  k.box(0.1, 4.6, 5.8, x - 0.16, FLOOR_Y + 8.3, 4, { c: (_x, y) => (y > FLOOR_Y + 10.5 ? '#ffd6a8' : '#ffb3c8'), glow: true });
  k.box(0.2, 0.12, 5.8, x - 0.2, FLOOR_Y + 10.5, 4, { c: '#eef2f6', ...F.chrome, ao: 0 });
}
function globeLamp(k: Kit): void {
  k.lathe([[0.2, 0.9], [0.3, 0.75], [1.05, 0.2], [1.1, 0]], 0, 0, 0, { c: '#e0213d', ...F.gloss, ao: 0.1 }, 18);
  k.lathe([[1.08, 0], [0.98, 0.15], [0.28, 0.72]], 0, 0, 0, { c: '#fff4e0', glow: true }, 18);
  k.sphere(0.36, 0, 0.1, 0, { c: '#fffbe8', glow: true }, 1, 0.8, 1, 10, 6);
  k.cyl(0.2, 0.2, 0.25, 0, 0.85, 0, { c: '#eef2f6', ...F.chrome }, 10);
  k.cyl(0.035, 0.035, 6, 0, 1.05, 0, { c: '#eef2f6', ...F.chrome, ao: 0 }, 5);
}

const DINER: KitchenArt = {
  sky: '#ffd9e6',
  light: { sky: '#fff0f4', ground: '#7fd8c8', hemi: 0.95, sun: '#fff0dc', sunI: 2.6 },
  floor: () => new THREE.MeshStandardMaterial({ map: tiles(4, 4, '#9a9a9a', (x, y) => ((x + y) % 2 ? '#f7f7f2' : '#202024'), 512, 3), roughness: 0.22 }),
  floorTile: 6,
  wall: () => new THREE.MeshStandardMaterial({ map: tiles(6, 6, '#7fcfc2', (x, y) => ((x + y) % 2 ? '#bff1e8' : '#a7eadf')), roughness: 0.3 }),
  wallTile: 4,
  counterTop: () => new THREE.MeshStandardMaterial({
    map: rtex(256, 256, (ctx) => {
      ctx.fillStyle = '#f2fbf9'; ctx.fillRect(0, 0, 256, 256);
      // atomic-age boomerang formica
      const cols = ['#ff8a9c', '#5fd3c7', '#b8c2cc', '#ffd76a'];
      for (let i = 0; i < 12; i++) {
        const x = (i * 97) % 256, y = (i * 53 + (i % 3) * 31) % 256, a = i * 1.3;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.strokeStyle = cols[i % 4]; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-12, 6); ctx.quadraticCurveTo(0, -10, 12, 6); ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = '#d3dae2'; for (let i = 0; i < 30; i++) ctx.fillRect((i * 71) % 256, (i * 37) % 256, 3, 3);
    }), roughness: 0.25,
  }),
  topTile: 5,
  belt: () => beltTex({ base: '#fdfdfd', slat: '#eef1f4', groove: '#bcc6cf', edge: '#ff1744', edge2: '#14b8a6' }),
  props: {
    conv: (k) => conveyor(k, DINER_CONV),
    convLite: (k) => conveyor(k, DINER_CONV, true),
    ctrLite: (k) => counter(k, DINER_CTR, true),
    ctrA: (k) => {
      counter(k, DINER_CTR);
      at(k, 7.2, COUNTER_Y, -1.6, -PI / 2, () => shakeMachine(k));
      at(k, 6.3, COUNTER_Y, 1.0, 0, () => shake(k, '#ff8fb1'));
      at(k, 6.9, COUNTER_Y, 1.8, 0, () => shake(k, '#8a4b2a'));
      at(k, 9.6, COUNTER_Y, 2.2, 0, () => napkins(k));
    },
    ctrB: (k) => {
      counter(k, DINER_CTR);
      at(k, 7.0, COUNTER_Y, -2.0, 0, () => pie(k));
      at(k, 6.4, COUNTER_Y, 1.4, 0, () => squeezeBottle(k, '#e8302a', '#ffffff'));
      at(k, 6.9, COUNTER_Y, 1.9, 0, () => squeezeBottle(k, '#ffc21c', '#e8302a'));
      at(k, 9.2, COUNTER_Y, 0.4, 0, () => shake(k, '#fff0c8'));
    },
    ctrC: (k) => {
      counter(k, DINER_CTR);
      at(k, 8.2, COUNTER_Y, -1.2, -PI / 2, () => coffee(k));
      at(k, 6.5, COUNTER_Y, 2.0, 0, () => napkins(k));
      at(k, 9.4, COUNTER_Y, 2.4, 0, () => pie(k));
    },
    booth: (k) => booth(k), jukebox, stools: (k) => stools(k),
    boothLite: (k) => booth(k, true), stoolsLite: (k) => stools(k, true),
    lamp: globeLamp,
    wall: dinerWall,
  },
  lod: { conv: 'convLite', ctrA: 'ctrLite', ctrB: 'ctrLite', ctrC: 'ctrLite', booth: 'boothLite', stools: 'stoolsLite' },
  signs: [
    { id: 'diner', w: 9, h: 3, draw: neon('DINER', '#ff2d6f', '#2a1630') },
    { id: 'open', w: 5, h: 2.2, draw: neon('OPEN', '#2ff3ff', '#1a1f33', '24 / 7') },
    { id: 'shakes', w: 7, h: 2.6, draw: neon('SHAKES', '#ffd23f', '#2a1630') },
    { id: 'burgers', w: 8, h: 2.6, draw: neon('BURGERS', '#ff8a1f', '#1a1f33') },
  ],
  layout: (p) => {
    standardLayout(p, ['ctrA', 'ctrB', 'ctrC']);
    let i = 0;
    for (let z = p.z0 - 6; z > p.z1; z -= 12, i++) {
      for (const s of [-1, 1]) {
        const ry = s > 0 ? -PI / 2 : PI / 2;
        p.put('stools', s * 12.2, FLOOR_Y, z, 0); p.blob(s * 12.2, FLOOR_Y, z, 2.2, 7.5);
        const pick = (i + (s > 0 ? 1 : 0)) % 3;
        const x = s * (17 + p.rnd() * 2);
        if (pick === 2) { p.put('jukebox', x + s * 2, FLOOR_Y, z - 5, ry); p.blob(x + s * 2, FLOOR_Y, z - 5, 4, 3.6); }
        else { p.put('booth', x, FLOOR_Y, z - 5, 0); p.blob(x, FLOOR_Y, z - 5, 5, 6); }
      }
    }
    const signs = ['diner', 'shakes', 'open', 'burgers'];
    for (let z = p.z0 - 12, j = 0; z > p.z1; z -= 24, j++) {
      p.put(`sign:${signs[j % 4]}`, WALL_X - 0.5, FLOOR_Y + 13, z, -PI / 2);
      p.put(`sign:${signs[(j + 2) % 4]}`, -WALL_X + 0.5, FLOOR_Y + 13, z - 8, PI / 2);
    }
    for (let z = p.z0 - 4, j = 0; z > p.z1; z -= 12, j++) p.put('lamp', (j % 2 ? 1 : -1) * 12, 8.6, z);
  },
};

// ---------------------------------------------------------------- PREMIUM
const WALNUT = '#6b3f26', WALNUT_D = '#4a2a19', BRASS = '#d8ab45';
const PREM_CONV: ConvPal = { rail: '#2b2522', railF: F.gloss, cap: BRASS, capF: F.brass, panel: WALNUT_D, panelF: F.wood, slot: '#1a1412', hub: BRASS, bolt: BRASS, leg: '#2b2522' };
const PREM_CTR: CtrPal = { body: WALNUT_D, bodyF: F.wood, top: '#1e1c1d', topF: F.gloss, nose: BRASS, noseF: F.brass, door: WALNUT, doorF: F.wood, handle: BRASS, kick: '#141012', back: '#2b2522' };

function wineBottle(k: Kit, glass: Col, foil: Col): void {
  k.lathe([[0, 0], [0.26, 0], [0.28, 0.05], [0.28, 1.15], [0.2, 1.4], [0.09, 1.55], [0.09, 2.0], [0, 2.0]], 0, 0, 0, { c: glass, ...F.glass }, 10);
  k.cyl(0.1, 0.1, 0.32, 0, 1.72, 0, { c: foil, ...F.brass, ao: 0 }, 8);
  k.cyl(0.285, 0.285, 0.5, 0, 0.45, 0, { c: '#f6ead2', ...F.matte, ao: 0 }, 10, 0, 0, 0, true);
}
function wineGlass(k: Kit): void {
  k.lathe([[0, 0], [0.24, 0], [0.04, 0.05], [0.03, 0.6], [0.12, 0.66], [0.24, 0.85], [0.25, 1.05], [0.22, 1.1]], 0, 0, 0, { c: '#e8f4ff', ...F.glass, ao: 0 }, 10);
  k.lathe([[0, 0.66], [0.12, 0.68], [0.22, 0.84], [0, 0.84]], 0, 0, 0, { c: '#8a1027', ...F.gloss, ao: 0 }, 10);
}
function candle(k: Kit): void {
  k.cyl(0.2, 0.22, 0.12, 0, 0, 0, { c: BRASS, ...F.brass }, 10);
  k.cyl(0.12, 0.12, 0.6, 0, 0.12, 0, { c: '#fff4dc', ...F.matte, ao: 0 }, 8);
  k.sphere(0.08, 0, 0.84, 0, { c: '#ffc861', glow: true }, 1, 1.8, 1, 6, 4);
}
function cloche(k: Kit): void {
  k.cyl(0.85, 0.75, 0.08, 0, 0, 0, { c: '#e6ebf0', ...F.chrome }, 16);
  k.dome(0.72, 0, 0.08, 0, { c: '#eef2f6', ...F.chrome }, 0.8, 16);
  k.sphere(0.1, 0, 0.7, 0, { c: BRASS, ...F.brass }, 1, 1, 1, 8, 6);
}
function mills(k: Kit): void {
  for (const [x, c] of [[-0.2, '#3a2418'], [0.2, '#b07a4a']] as const) k.lathe([[0, 0], [0.13, 0], [0.12, 0.3], [0.08, 0.45], [0.12, 0.7], [0.1, 0.82], [0, 0.88]], x, 0, 0, { c, ...F.gloss }, 10);
}
function charcuterie(k: Kit): void {
  k.rbox(1.8, 0.12, 1.0, 0.05, 0, 0, 0, { c: '#c48a50', ...F.wood });
  for (let i = 0; i < 3; i++) k.cyl(0.25, 0.25, 0.05, -0.5 + i * 0.22, 0.12 + i * 0.012, -0.15, { c: '#b8323a', ...F.matte, ao: 0 }, 10, 0.3, 0, 0);
  k.box(0.4, 0.22, 0.3, 0.25, 0.12, 0.15, { c: '#ffd166', ...F.matte }, 0, 0.5);
  for (let i = 0; i < 6; i++) k.sphere(0.08, 0.55 + (i % 3) * 0.12, 0.2 + Math.floor(i / 3) * 0.1, -0.2 + (i % 2) * 0.1, { c: '#5b2a6e', ...F.gloss, ao: 0 }, 1, 1, 1, 6, 4);
}
function copperPot(k: Kit): void {
  k.lathe([[0, 0], [0.55, 0], [0.6, 0.06], [0.6, 0.55], [0.64, 0.6], [0, 0.55]], 0, 0, 0, { c: '#c8743a', ...F.brass }, 14);
  k.bar(0.05, 0.9, 0.95, 0.5, 0, { c: BRASS, ...F.brass, ao: 0 }, 'x', 6);
}
function wineRack(k: Kit): void {
  const W = 4.6, H = 8.4, D = 1.6;
  k.rbox(W, H, D, 0.08, 0, 0, 0, { c: WALNUT_D, ...F.wood });
  k.box(W + 0.3, 0.3, D + 0.2, 0, H, 0, { c: WALNUT, ...F.wood });
  const cols = 5, rows = 8;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = (c - (cols - 1) / 2) * (W / cols), y = 0.6 + r * ((H - 0.8) / rows);
    k.box(W / cols - 0.1, 0.9, 0.05, x, y, D / 2 + 0.01, { c: '#1a0f0a', r: 0.9, ao: 0 });
    if ((r * 7 + c * 3) % 5 !== 0) {
      k.cyl(0.32, 0.32, 0.12, x, y + 0.45, D / 2 + 0.02, { c: (r + c) % 3 ? '#2e0d18' : '#1d3a24', ...F.glass, ao: 0 }, 8, PI / 2);
      k.cyl(0.12, 0.12, 0.08, x, y + 0.45, D / 2 + 0.14, { c: (r + c) % 2 ? BRASS : '#9b1b30', ...F.brass, ao: 0 }, 6, PI / 2);
    }
  }
}
function plant(k: Kit): void {
  k.lathe([[0, 0], [1.0, 0], [1.25, 1.8], [1.3, 2.0], [0, 2.0]], 0, 0, 0, { c: '#1c1a1b', ...F.gloss }, 14);
  k.cyl(1.32, 1.32, 0.15, 0, 1.9, 0, { c: BRASS, ...F.brass, ao: 0 }, 14);
  const greens = ['#2f8f46', '#3fae55', '#5cc46a', '#28743a'];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, rr2 = i === 0 ? 0 : 0.7 + (i % 3) * 0.25;
    k.sphere(0.9 - (i % 3) * 0.12, Math.cos(a) * rr2, 3.2 + (i % 4) * 0.6, Math.sin(a) * rr2, { c: greens[i % 4], ...F.matte, ao: 0.35 }, 1, 1.1, 1, 9, 6);
  }
}
function diningTable(k: Kit): void {
  k.lathe([[0, 0], [0.6, 0], [0.3, 0.3], [0.2, 4.3], [0, 4.3]], 0, 0, 0, { c: WALNUT_D, ...F.wood }, 12);
  k.lathe([[0, 4.3], [1.9, 4.3], [2.05, 4.2], [2.1, 3.3], [0, 4.4]], 0, 0, 0, { c: '#fffaf0', ...F.matte, ao: 0.2 }, 18);
  for (const s of [-1, 1]) {
    at(k, s * 0.9, 4.4, 0, 0, () => { k.cyl(0.45, 0.4, 0.05, 0, 0, 0, { c: '#ffffff', ...F.gloss }, 12); });
    at(k, s * 0.4, 4.4, 0.6 * s, 0, () => wineGlass(k));
    // chair
    const x = s * 3.0;
    k.rbox(1.6, 0.35, 1.6, 0.1, x, 2.8, 0, { c: '#7a1a2c', ...F.matte });
    k.rbox(0.3, 3.0, 1.6, 0.1, x + s * 0.7, 3.1, 0, { c: WALNUT, ...F.wood });
    for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) k.box(0.16, 2.8, 0.16, x + dx, 0, dz, { c: WALNUT_D, ...F.wood });
  }
  at(k, 0, 4.4, 0, 0, () => candle(k));
}
function floorLamp(k: Kit): void {
  k.cyl(0.6, 0.7, 0.2, 0, 0, 0, { c: BRASS, ...F.brass }, 14);
  k.cyl(0.08, 0.08, 7.2, 0, 0.2, 0, { c: BRASS, ...F.brass, ao: 0 }, 8);
  k.lathe([[0.9, 0], [0.7, 1.4]], 0, 7.0, 0, { c: '#fff0cc', glow: true }, 16);
  k.lathe([[0.92, -0.02], [0.72, 1.42], [0.7, 1.4], [0.9, 0]], 0, 7.0, 0, { c: '#f5dca0', ...F.matte, ao: 0 }, 16);
}
function premiumWall(k: Kit): void {
  const M = 16, x = WALL_X - 0.2;
  k.box(0.3, 4.6, M, x, FLOOR_Y, 0, { c: WALNUT, ...F.wood, ao: 0.2 });
  for (let i = 0; i < 4; i++) k.rbox(0.12, 3.4, 3.2, 0.05, x - 0.18, FLOOR_Y + 0.6, -6 + i * 4, { c: '#7d4a2c', ...F.wood, ao: 0.1 });
  k.box(0.36, 0.16, M, x - 0.03, FLOOR_Y + 4.6, 0, { c: BRASS, ...F.brass, ao: 0 });
  // gold-framed painting + sconces
  k.rbox(0.25, 4.0, 5.6, 0.1, x - 0.1, FLOOR_Y + 7.5, 3, { c: BRASS, ...F.brass });
  k.box(0.1, 3.4, 5.0, x - 0.2, FLOOR_Y + 7.8, 3, { c: (_x, y, z) => (y - FLOOR_Y - 7.8 > 1.7 - Math.sin(z * 1.3) * 0.6 ? '#e8b25a' : z > 3.6 ? '#9b1b30' : '#2f5d50'), ...F.matte, ao: 0 });
  for (const z of [-1.5, 7.5]) {
    k.box(0.2, 0.8, 0.3, x - 0.1, FLOOR_Y + 9, z, { c: BRASS, ...F.brass });
    k.lathe([[0.4, 0], [0.25, 0.7]], x - 0.5, FLOOR_Y + 9.6, z, { c: '#ffd9a0', glow: true }, 10);
  }
}
function brassPendant(k: Kit): void {
  k.lathe([[0.15, 1.0], [0.3, 0.9], [0.95, 0.35], [1.05, 0]], 0, 0, 0, { c: BRASS, ...F.brass, ao: 0 }, 18);
  k.lathe([[1.03, 0], [0.92, 0.32], [0.28, 0.85]], 0, 0, 0, { c: '#ffd08a', glow: true }, 18);
  k.sphere(0.3, 0, 0.12, 0, { c: '#fff1c8', glow: true }, 1, 0.8, 1, 10, 6);
  k.cyl(0.03, 0.03, 6, 0, 1.0, 0, { c: '#2b2522', ...F.paint, ao: 0 }, 5);
}

const PREMIUM: KitchenArt = {
  sky: '#3a2a22',
  light: { sky: '#ffe6c4', ground: '#6a4632', hemi: 0.85, sun: '#ffe0b0', sunI: 2.7 },
  floor: () => new THREE.MeshStandardMaterial({
    map: rtex(512, 512, (ctx) => {
      // herringbone walnut planks
      const cols = ['#7a4a2c', '#8a5634', '#6a3e24', '#93603a'];
      ctx.fillStyle = '#3b2416'; ctx.fillRect(0, 0, 512, 512);
      const L = 128, Wd = 32;
      let n = 0;
      for (let y = -L; y < 512 + L; y += Wd * 2) for (let x = -L; x < 512 + L; x += L) {
        for (const [dx, dy, rot] of [[0, 0, 0], [L / 2, Wd, 1]] as const) {
          ctx.save(); ctx.translate(x + dx + (y / (Wd * 2)) % 2 * 0, y + dy); ctx.rotate(rot ? Math.PI / 4 : -Math.PI / 4);
          ctx.fillStyle = cols[n++ % 4]; ctx.fillRect(1, 1, L * 0.7 - 2, Wd - 2);
          ctx.fillStyle = 'rgba(255,220,180,0.10)'; ctx.fillRect(1, 1, L * 0.7 - 2, 6);
          ctx.restore();
        }
      }
    }), roughness: 0.4,
  }),
  floorTile: 8,
  wall: () => new THREE.MeshStandardMaterial({
    map: rtex(256, 256, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0, '#3a2218'); g.addColorStop(0.5, '#4d2e1f'); g.addColorStop(1, '#3a2218');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#c9a227'; ctx.fillRect(0, 0, 4, 256); ctx.fillRect(126, 0, 3, 256);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(4, 0, 6, 256);
    }), roughness: 0.5,
  }),
  wallTile: 5,
  counterTop: () => new THREE.MeshStandardMaterial({
    map: rtex(512, 512, (ctx) => {
      ctx.fillStyle = '#1b191a'; ctx.fillRect(0, 0, 512, 512);
      // black marble with gold and grey veins
      for (let v = 0; v < 9; v++) {
        ctx.strokeStyle = v % 3 === 0 ? 'rgba(232,190,90,0.85)' : 'rgba(170,170,175,0.35)';
        ctx.lineWidth = v % 3 === 0 ? 3 : 2;
        ctx.beginPath();
        let x = (v * 131) % 512, y = 0;
        ctx.moveTo(x, y);
        while (y < 512) { x += Math.sin(y * 0.03 + v) * 14 + (v % 2 ? 5 : -5); y += 16; ctx.lineTo(x, y); }
        ctx.stroke();
      }
    }), roughness: 0.15, metalness: 0.1,
  }),
  topTile: 6,
  belt: () => beltTex({ base: '#fffaf0', slat: '#f3eadb', groove: '#c9b89c', edge: '#d8ab45', edge2: '#8a5634' }),
  props: {
    conv: (k) => conveyor(k, PREM_CONV),
    convLite: (k) => conveyor(k, PREM_CONV, true),
    ctrLite: (k) => counter(k, PREM_CTR, true),
    ctrA: (k) => {
      counter(k, PREM_CTR);
      at(k, 6.4, COUNTER_Y, -2.4, 0, () => wineBottle(k, '#3a0d1a', BRASS));
      at(k, 6.9, COUNTER_Y, -1.9, 0, () => wineBottle(k, '#1d3a24', '#9b1b30'));
      at(k, 6.5, COUNTER_Y, -1.2, 0, () => wineGlass(k));
      at(k, 7.0, COUNTER_Y, -0.8, 0, () => wineGlass(k));
      at(k, 8.8, COUNTER_Y, 1.8, 0.4, () => charcuterie(k));
      at(k, 6.6, COUNTER_Y, 2.4, 0, () => candle(k));
    },
    ctrB: (k) => {
      counter(k, PREM_CTR);
      at(k, 7.4, COUNTER_Y, -1.2, 0, () => cloche(k));
      at(k, 6.4, COUNTER_Y, 1.6, 0, () => mills(k));
      at(k, 9.4, COUNTER_Y, 1.4, 0, () => copperPot(k));
      at(k, 9.8, COUNTER_Y, -2.4, 0, () => candle(k));
    },
    ctrC: (k) => {
      counter(k, PREM_CTR);
      at(k, 7.0, COUNTER_Y, 0, 0.2, () => charcuterie(k));
      at(k, 9.4, COUNTER_Y, -2.0, 0, () => wineBottle(k, '#3a0d1a', BRASS));
      at(k, 9.0, COUNTER_Y, 2.4, 0, () => wineGlass(k));
      at(k, 6.4, COUNTER_Y, 2.6, 0, () => candle(k));
    },
    wineRack, plant, diningTable, floorLamp,
    lamp: brassPendant,
    wall: premiumWall,
  },
  lod: { conv: 'convLite', ctrA: 'ctrLite', ctrB: 'ctrLite', ctrC: 'ctrLite' },
  signs: [
    { id: 'grand', w: 9, h: 2.4, draw: printed('LE GRAND BURGER', '#1b1714', '#e8c46a', '#c9a227', 'MAISON  ·  EST. 1987') },
    { id: 'chef', w: 6, h: 2, draw: printed("CHEF'S TABLE", '#1b1714', '#e8c46a', '#c9a227') },
  ],
  layout: (p) => {
    standardLayout(p, ['ctrA', 'ctrB', 'ctrC']);
    let i = 0;
    for (let z = p.z0 - 6; z > p.z1; z -= 10, i++) {
      for (const s of [-1, 1]) {
        const ry = s > 0 ? -PI / 2 : PI / 2;
        const pick = (i + (s > 0 ? 2 : 0)) % 4;
        const x = s * (14.5 + p.rnd() * 2.5);
        if (pick === 0) { p.put('wineRack', x + s * 3, FLOOR_Y, z, ry); p.blob(x + s * 3, FLOOR_Y, z, 3, 5.4); }
        else if (pick === 1) { p.put('diningTable', x + s * 2, FLOOR_Y, z, 0); p.blob(x + s * 2, FLOOR_Y, z, 7, 4.6); }
        else if (pick === 2) { p.put('plant', x, FLOOR_Y, z, p.rnd() * 6); p.blob(x, FLOOR_Y, z, 3.4, 3.4); }
        else { p.put('floorLamp', x - s * 1.5, FLOOR_Y, z); p.put('plant', x + s * 3, FLOOR_Y, z - 3, 1, 0.8); p.blob(x + s * 3, FLOOR_Y, z - 3, 2.8, 2.8); }
      }
    }
    for (let z = p.z0 - 12, j = 0; z > p.z1; z -= 32, j++) {
      p.put('sign:grand', WALL_X - 0.5, FLOOR_Y + 13, z, -PI / 2);
      p.put('sign:chef', -WALL_X + 0.5, FLOOR_Y + 12, z - 16, PI / 2);
    }
    for (let z = p.z0 - 4, j = 0; z > p.z1; z -= 9, j++) p.put('lamp', (j % 2 ? 1 : -1) * 12, 8.4, z);
  },
};

// ---------------------------------------------------------------- FACTORY
const SAFETY = '#ffcc1a', MBLUE = '#1f6fe0', ROBOT = '#ff6d00';
const FACT_CONV: ConvPal = { rail: '#3d4652', railF: F.steel, cap: hazardStripes(0.5), capF: F.paint, panel: MBLUE, panelF: F.paint, slot: '#15191f', hub: '#c9d3de', bolt: SAFETY, leg: '#3d4652' };
const FACT_CTR: CtrPal = { body: '#2d3540', bodyF: F.steel, top: '#9aa4ae', topF: F.steel, nose: SAFETY, door: MBLUE, doorF: F.paint, handle: '#d7dee6', kick: hazardStripes(0.5), back: SAFETY };

function controlPanel(k: Kit): void {
  k.rbox(2.6, 1.0, 1.4, 0.08, 0, 0, 0, { c: '#3a4350', ...F.steel });
  k.rbox(2.6, 0.2, 1.3, 0.06, 0, 1.0, 0.05, { c: '#2a3039', ...F.paint }, -0.45);
  const cols = ['#ff3b30', '#43d35a', SAFETY, '#2f8cff'];
  for (let i = 0; i < 4; i++) k.cyl(0.12, 0.12, 0.12, -0.9 + i * 0.36, 1.18 - 0.05, 0.3, { c: cols[i], glow: true }, 8, -0.45);
  for (const x of [0.55, 1.0]) {
    k.cyl(0.2, 0.2, 0.06, x, 1.14, 0.1, { c: '#ffffff', ...F.gloss, ao: 0 }, 12, -0.45 + PI / 2 - PI / 2);
    k.box(0.03, 0.03, 0.16, x + 0.03, 1.2, 0.1, { c: '#ff3b30', ao: 0 }, -0.45, 0.6);
  }
  k.box(0.9, 0.5, 0.05, -0.4, 1.2, -0.35, { c: '#3dff9a', glow: true }, -0.45);
}
function toolbox(k: Kit): void {
  k.rbox(1.6, 0.9, 0.8, 0.06, 0, 0, 0, { c: '#e53935', ...F.gloss });
  for (let i = 0; i < 3; i++) k.box(1.62, 0.04, 0.82, 0, 0.25 + i * 0.25, 0, { c: '#8e1b18', ao: 0 });
  k.bar(0.05, 1.0, 0, 1.15, 0, { c: '#2a3039', ...F.paint, ao: 0 }, 'x', 6);
  for (const s of [-1, 1]) k.box(0.06, 0.3, 0.06, s * 0.5, 0.9, 0, { c: '#2a3039', ao: 0 });
}
function bunCrate(k: Kit, c: Col): void {
  for (let lv = 0; lv < 2; lv++) {
    const y = lv * 0.75;
    k.box(1.8, 0.1, 1.3, 0, y, 0, { c, ...F.paint });
    for (const s of [-1, 1]) { k.box(1.8, 0.7, 0.08, 0, y, s * 0.62, { c, ...F.paint }); k.box(0.08, 0.7, 1.3, s * 0.86, y, 0, { c, ...F.paint }); }
    for (let i = 0; i < 6; i++) k.dome(0.26, -0.55 + (i % 3) * 0.55, y + 0.1, -0.3 + Math.floor(i / 3) * 0.6, { c: '#f2a24a', ...F.gloss }, 0.7, 10);
  }
}
function gaugePipe(k: Kit): void {
  k.cyl(0.25, 0.25, 2.6, 0, 0, 0, { c: '#c62828', ...F.gloss }, 10);
  k.cyl(0.35, 0.35, 0.15, 0, 1.2, 0, { c: '#9aa4ae', ...F.steel, ao: 0 }, 10);
  k.cyl(0.38, 0.38, 0.12, 0, 2.0, 0.32, { c: '#ffffff', ...F.gloss, ao: 0 }, 14, PI / 2);
  k.torus(0.38, 0.05, 0, 2.0, 0.38, { c: '#3a4350', ...F.steel, ao: 0 }, 0, 0, 0, 14, 4);
  k.box(0.04, 0.3, 0.03, 0.06, 1.95, 0.45, { c: '#ff3b30', ao: 0 }, 0, 0, -0.7);
  k.torus(0.4, 0.06, 0, 2.75, 0, { c: '#ff3b30', ...F.gloss, ao: 0 }, PI / 2, 0, 0, 14, 5);
  for (let i = 0; i < 4; i++) k.box(0.8, 0.05, 0.05, 0, 2.75, 0, { c: '#ff3b30', ao: 0 }, 0, (i * PI) / 4);
}
function robotArm(k: Kit): void {
  k.cyl(1.3, 1.5, 0.6, 0, 0, 0, { c: '#2d3540', ...F.steel }, 16);
  k.cyl(1.0, 1.1, 0.9, 0, 0.6, 0, { c: ROBOT, ...F.gloss }, 16);
  for (let i = 0; i < 8; i++) k.box(0.3, 0.05, 0.05, Math.cos(i * 0.785) * 1.0, 0.62, Math.sin(i * 0.785) * 1.0, { c: SAFETY, ao: 0 }, 0, -i * 0.785);
  k.sphere(0.6, 0, 1.7, 0, { c: '#2d3540', ...F.steel }, 1, 1, 1, 12, 8);
  k.rbox(0.8, 4.2, 0.8, 0.25, 0, 1.7, 0, { c: ROBOT, ...F.gloss }, 0, 0, -0.35, 2);
  const ex = Math.sin(0.35) * 4.2, ey = 1.7 + Math.cos(0.35) * 4.2;
  k.sphere(0.5, ex, ey, 0, { c: '#2d3540', ...F.steel }, 1, 1, 1, 12, 8);
  k.rbox(0.65, 3.4, 0.65, 0.2, ex, ey, 0, { c: ROBOT, ...F.gloss }, 0, 0, -2.0, 2);
  const hx = ex + Math.sin(2.0) * 3.4, hy = ey + Math.cos(2.0) * 3.4;
  k.cyl(0.4, 0.4, 0.5, hx, hy - 0.25, 0, { c: '#2d3540', ...F.steel }, 12);
  for (const s of [-1, 1]) k.rbox(0.18, 0.8, 0.4, 0.05, hx + s * 0.25, hy - 1.0, 0, { c: '#c9d3de', ...F.steel });
  k.box(0.4, 0.12, 0.85, 0, 2.6, 0, { c: '#2d3540', ao: 0 }, 0, 0, -0.35);
}
function crates(k: Kit): void {
  k.box(4.2, 0.5, 3.2, 0, 0, 0, { c: '#c9965a', ...F.wood });
  for (let i = 0; i < 4; i++) k.box(4.2, 0.08, 0.5, 0, 0.5, -1.35 + i * 0.9, { c: '#d9a86a', ...F.wood, ao: 0 });
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) => {
    k.rbox(w, h, d, 0.06, x, y, z, { c: '#d6a565', ...F.matte }, 0, ry);
    k.box(w + 0.02, 0.06, 0.3, x, y + h - 0.03, z, { c: '#b88a4f', ao: 0 }, 0, ry);
  };
  box(-1.0, 0.58, -0.7, 2.0, 1.6, 1.6, 0.05); box(1.1, 0.58, -0.6, 1.8, 1.4, 1.6, -0.08); box(-0.9, 0.58, 0.9, 1.9, 1.5, 1.3);
  box(-0.2, 2.18, -0.4, 2.0, 1.4, 1.8, 0.2);
  at(k, 1.2, 0.58, 0.9, 0.1, () => bunCrate(k, MBLUE), 0.8);
}
function tank(k: Kit): void {
  k.lathe([[0, 0], [2.2, 0], [2.2, 8], [1.8, 9.2], [0.8, 9.7], [0, 9.8]], 0, 0, 0, { c: (_x, y) => (y > 2.6 && y < 3.4 ? SAFETY : y > 3.4 && y < 3.7 ? '#24262b' : '#c9d3de'), ...F.steel }, 18);
  k.cyl(0.6, 0.6, 0.15, 0, 5, 2.15, { c: '#ffffff', ...F.gloss, ao: 0 }, 14, PI / 2);
  k.torus(0.6, 0.08, 0, 5, 2.25, { c: '#3a4350', ...F.steel, ao: 0 }, 0, 0, 0, 14, 4);
  k.box(0.06, 0.45, 0.04, 0.1, 5.05, 2.3, { c: '#ff3b30', ao: 0 }, 0, 0, -0.8);
  for (let i = 0; i < 12; i++) k.box(0.8, 0.07, 0.07, -1.6, 0.6 + i * 0.7, 1.55, { c: '#3a4350', ...F.steel, ao: 0 }, 0, 0.6);
  k.cyl(0.4, 0.4, 3, 1.7, 0, 1.0, { c: MBLUE, ...F.gloss }, 10);
  k.torus(0.5, 0.08, 1.7, 2.0, 1.0, { c: '#ff3b30', ...F.gloss, ao: 0 }, PI / 2, 0, 0, 12, 4);
}
function barrels(k: Kit): void {
  const b = (x: number, z: number, c: Col) => {
    k.lathe([[0, 0], [0.75, 0], [0.82, 0.3], [0.85, 1.15], [0.82, 2.0], [0.75, 2.3], [0, 2.3]], x, 0, z, { c, ...F.gloss }, 14);
    for (const y of [0.55, 1.75]) k.torus(0.85, 0.05, x, y, z, { c: '#24262b', ...F.paint, ao: 0 }, PI / 2, 0, 0, 14, 4);
  };
  b(-0.9, -0.5, MBLUE); b(0.9, -0.6, SAFETY); b(0, 0.9, '#e53935');
}
function factoryWall(k: Kit): void {
  const M = 16, x = WALL_X - 0.2;
  k.box(0.3, 2.0, M, x, FLOOR_Y, 0, { c: hazardStripes(0.9), ...F.paint, ao: 0 });
  for (const z of [-M / 2 + 0.3]) {
    k.box(0.8, 26, 0.6, x - 0.4, FLOOR_Y, z, { c: '#3d4652', ...F.steel, ao: 0.1 });
    k.box(1.2, 26, 0.15, x - 0.4, FLOOR_Y, z - 0.3, { c: '#4a5562', ...F.steel, ao: 0 });
    k.box(1.2, 26, 0.15, x - 0.4, FLOOR_Y, z + 0.3, { c: '#4a5562', ...F.steel, ao: 0 });
  }
  for (const [y, c] of [[FLOOR_Y + 11, '#e53935'], [FLOOR_Y + 12.4, SAFETY], [FLOOR_Y + 13.8, MBLUE]] as const) {
    k.bar(0.45, M, x - 1.0, y, 0, { c, ...F.gloss }, 'z', 12);
    k.bar(0.55, 0.3, x - 1.0, y, 2, { c: '#9aa4ae', ...F.steel, ao: 0 }, 'z', 12);
  }
}
function cageLamp(k: Kit): void {
  k.lathe([[0.2, 0.8], [0.35, 0.7], [1.1, 0.1], [1.15, 0]], 0, 0, 0, { c: '#2e5d3a', ...F.gloss, ao: 0 }, 16);
  k.lathe([[1.12, 0], [1.0, 0.1], [0.3, 0.66]], 0, 0, 0, { c: '#fff6d8', glow: true }, 16);
  k.sphere(0.34, 0, 0.0, 0, { c: '#fff4c8', glow: true }, 1, 1, 1, 10, 6);
  for (let i = 0; i < 4; i++) k.torus(0.42, 0.025, 0, -0.1, 0, { c: '#24262b', ao: 0 }, 0, (i * PI) / 4, 0, 12, 3, PI);
  k.cyl(0.04, 0.04, 6, 0, 0.8, 0, { c: '#24262b', ...F.paint, ao: 0 }, 5);
}

const FACTORY: KitchenArt = {
  sky: '#c9d4df',
  light: { sky: '#f2f7ff', ground: '#8a96a6', hemi: 1.0, sun: '#fff6ea', sunI: 2.6 },
  floor: () => new THREE.MeshStandardMaterial({
    map: rtex(256, 256, (ctx) => {
      ctx.fillStyle = '#9aa3ad'; ctx.fillRect(0, 0, 256, 256);
      // diamond plate lozenges
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const cx = x * 32 + (y % 2 ? 16 : 0) + 8, cy = y * 32 + 16;
        ctx.save(); ctx.translate(cx, cy); ctx.rotate((y % 2 ? 1 : -1) * 0.8);
        ctx.fillStyle = '#c3cad2'; ctx.fillRect(-11, -3, 22, 6);
        ctx.fillStyle = '#6f7882'; ctx.fillRect(-11, 2, 22, 2);
        ctx.restore();
      }
    }), roughness: 0.42, metalness: 0.45,
  }),
  floorTile: 4,
  wall: () => new THREE.MeshStandardMaterial({
    map: rtex(256, 256, (ctx) => {
      for (let x = 0; x < 256; x += 32) {
        const g = ctx.createLinearGradient(x, 0, x + 32, 0);
        g.addColorStop(0, '#5b7088'); g.addColorStop(0.5, '#8aa0b8'); g.addColorStop(1, '#5b7088');
        ctx.fillStyle = g; ctx.fillRect(x, 0, 32, 256);
      }
      ctx.fillStyle = '#3e4c5c'; for (let x = 16; x < 256; x += 64) for (let y = 20; y < 256; y += 116) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
    }), roughness: 0.4, metalness: 0.4,
  }),
  wallTile: 6,
  counterTop: () => new THREE.MeshStandardMaterial({
    map: rtex(256, 256, (ctx) => {
      ctx.fillStyle = '#aeb7c1'; ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        ctx.save(); ctx.translate(x * 32 + (y % 2 ? 16 : 0) + 8, y * 32 + 16); ctx.rotate((y % 2 ? 1 : -1) * 0.8);
        ctx.fillStyle = '#d5dbe2'; ctx.fillRect(-10, -3, 20, 5); ctx.fillStyle = '#7d8691'; ctx.fillRect(-10, 2, 20, 2); ctx.restore();
      }
      ctx.fillStyle = SAFETY; ctx.fillRect(0, 0, 20, 256);
    }), roughness: 0.38, metalness: 0.5,
  }),
  topTile: 3,
  belt: () => beltTex({ base: '#f4f6f8', slat: '#e3e8ed', groove: '#a9b3be', edge: SAFETY, edge2: '#24262b', dots: '#c3ccd6' }),
  props: {
    conv: (k) => conveyor(k, FACT_CONV),
    convLite: (k) => conveyor(k, FACT_CONV, true),
    ctrLite: (k) => counter(k, FACT_CTR, true),
    ctrA: (k) => {
      counter(k, FACT_CTR);
      at(k, 7.6, COUNTER_Y, -1.2, -PI / 2, () => controlPanel(k));
      at(k, 9.6, COUNTER_Y, 2.4, 0, () => gaugePipe(k));
    },
    ctrB: (k) => {
      counter(k, FACT_CTR);
      at(k, 7.4, COUNTER_Y, -1.6, 0.1, () => bunCrate(k, SAFETY));
      at(k, 8.6, COUNTER_Y, 2.0, -0.2, () => toolbox(k));
    },
    ctrC: (k) => {
      counter(k, FACT_CTR);
      at(k, 7.2, COUNTER_Y, 1.4, 0, () => bunCrate(k, MBLUE));
      at(k, 9.6, COUNTER_Y, -2.0, 0, () => gaugePipe(k));
    },
    robotArm, crates, tank, barrels,
    lamp: cageLamp,
    wall: factoryWall,
    pipes: (k) => {
      for (const [x, y, c, r] of [[14.5, 7.2, '#e53935', 0.42], [16.2, 8.2, SAFETY, 0.34]] as const) {
        k.bar(r, 16, x, y, 0, { c, ...F.gloss }, 'z', 12);
        for (const z of [-4, 4]) k.bar(r + 0.12, 0.35, x, y, z, { c: '#9aa4ae', ...F.steel, ao: 0 }, 'z', 12);
      }
      k.box(0.3, 1.6, 0.3, 15.3, 7.6, 0, { c: '#3d4652', ...F.steel });
    },
  },
  lod: { conv: 'convLite', ctrA: 'ctrLite', ctrB: 'ctrLite', ctrC: 'ctrLite' },
  signs: [
    { id: 'factory', w: 10, h: 2.6, draw: printed('BURGER FACTORY', MBLUE, '#ffffff', '#ffffff', 'LINE 4  ·  24/7 PRODUCTION') },
    { id: 'safety', w: 6, h: 2.4, draw: printed('SAFETY FIRST', SAFETY, '#24262b', '#24262b', undefined, true) },
    { id: 'zone', w: 4, h: 2.4, draw: printed('ZONE B', '#24262b', SAFETY, SAFETY) },
  ],
  layout: (p) => {
    standardLayout(p, ['ctrA', 'ctrB', 'ctrC']);
    let i = 0;
    for (let z = p.z0 - 6; z > p.z1; z -= 11, i++) {
      for (const s of [-1, 1]) {
        const ry = s > 0 ? -PI / 2 : PI / 2;
        const pick = (i + (s > 0 ? 1 : 0)) % 4;
        const x = s * (15 + p.rnd() * 2.5);
        if (pick === 0) { p.put('robotArm', x, FLOOR_Y, z, ry + (p.rnd() - 0.5) * 1.2); p.blob(x, FLOOR_Y, z, 3.6, 3.6); }
        else if (pick === 1) { p.put('crates', x, FLOOR_Y, z, ry); p.blob(x, FLOOR_Y, z, 5, 4); }
        else if (pick === 2) { p.put('tank', x + s * 3.5, FLOOR_Y, z, ry); p.blob(x + s * 3.5, FLOOR_Y, z, 5.4, 5.4); }
        else { p.put('barrels', x, FLOOR_Y, z, p.rnd() * 6); p.blob(x, FLOOR_Y, z, 3.6, 3.6); }
      }
    }
    for (let z = p.z0; z > p.z1 - 16; z -= 16) { p.put('pipes', 0, 0, z); p.put('pipes', 0, 0, z, PI); }
    const signs = ['factory', 'safety', 'zone'];
    for (let z = p.z0 - 12, j = 0; z > p.z1; z -= 24, j++) {
      p.put(`sign:${signs[j % 3]}`, WALL_X - 0.5, FLOOR_Y + 9, z, -PI / 2);
      p.put(`sign:${signs[(j + 1) % 3]}`, -WALL_X + 0.5, FLOOR_Y + 9, z - 12, PI / 2);
    }
    for (let z = p.z0 - 4, j = 0; z > p.z1; z -= 12, j++) p.put('lamp', (j % 2 ? 1 : -1) * 12, 9.6, z);
  },
};

// ---------------------------------------------------------------- FUTURE
const NAVY = '#16224a', CYAN = '#2ff3ff', MAGENTA = '#ff3fd2', LIME = '#a6ff3a';
const FUT_CONV: ConvPal = { rail: '#eef3fb', railF: F.gloss, cap: CYAN, capGlow: true, panel: NAVY, panelF: F.gloss, slot: '#0a1028', hub: MAGENTA, hubGlow: true, bolt: '#cfd9ea', leg: '#2a3766' };
const FUT_CTR: CtrPal = { body: '#eef3fb', bodyF: F.gloss, top: '#1b2a5c', topF: F.gloss, nose: CYAN, noseGlow: true, door: '#dfe7f5', doorF: F.gloss, handle: CYAN, kick: '#0a1028', back: '#eef3fb' };

function holoStand(k: Kit): void {
  k.rbox(1.0, 0.15, 0.7, 0.07, 0, 0, 0, { c: '#eef3fb', ...F.gloss });
  k.cyl(0.06, 0.06, 1.1, 0, 0.15, 0, { c: '#cfd9ea', ...F.chrome }, 8);
  k.box(1.8, 0.06, 0.06, 0, 1.25, 0, { c: CYAN, glow: true });
}
function holoPanel(k: Kit): void {
  k.quad(1.8, 1.1, 0, 1.85, 0, { c: (_x, y) => (y > 2.25 ? '#18d8ff' : '#1450ff'), glow: true });
  for (let i = 0; i < 3; i++) k.quad(1.2 - i * 0.3, 0.08, -0.2, 2.05 - i * 0.22, 0.01, { c: '#bff8ff', glow: true });
  k.quad(0.4, 0.4, 0.55, 1.75, 0.01, { c: MAGENTA, glow: true });
}
function printerPod(k: Kit): void {
  k.lathe([[0, 0], [0.7, 0], [0.8, 0.3], [0.8, 1.6], [0.6, 2.0], [0, 2.1]], 0, 0, 0, { c: '#f4f7fb', ...F.gloss }, 16);
  k.box(0.9, 0.8, 0.2, 0, 0.6, 0.66, { c: NAVY, ...F.glass, ao: 0 });
  k.torus(0.81, 0.05, 0, 1.6, 0, { c: CYAN, glow: true }, PI / 2, 0, 0, 18, 4);
  k.box(0.6, 0.06, 0.06, 0, 0.5, 0.78, { c: MAGENTA, glow: true });
}
function helperBot(k: Kit): void {
  k.lathe([[0, 0], [0.5, 0], [0.6, 0.5], [0.55, 1.0], [0.3, 1.2], [0, 1.2]], 0, 0, 0, { c: '#f4f7fb', ...F.gloss }, 14);
  k.sphere(0.48, 0, 1.6, 0, { c: '#f4f7fb', ...F.gloss }, 1, 0.85, 1, 14, 8);
  k.rbox(0.72, 0.32, 0.2, 0.1, 0, 1.5, 0.32, { c: NAVY, ...F.glass, ao: 0 });
  for (const s of [-1, 1]) k.sphere(0.07, s * 0.15, 1.66, 0.43, { c: CYAN, glow: true }, 1, 1, 1, 6, 4);
  k.cyl(0.03, 0.03, 0.4, 0, 1.95, 0, { c: '#cfd9ea', ...F.chrome, ao: 0 }, 5);
  k.sphere(0.08, 0, 2.38, 0, { c: MAGENTA, glow: true }, 1, 1, 1, 6, 4);
}
function serverTower(k: Kit): void {
  k.rbox(2.6, 9, 2.0, 0.3, 0, 0, 0, { c: NAVY, ...F.gloss }, 0, 0, 0, 2);
  k.rbox(2.7, 0.4, 2.1, 0.15, 0, 9, 0, { c: '#eef3fb', ...F.gloss });
  for (const s of [-1, 1]) k.box(0.12, 7.6, 0.1, s * 0.9, 0.7, 1.0, { c: s > 0 ? CYAN : MAGENTA, glow: true });
  for (let i = 0; i < 10; i++) k.box(1.2, 0.08, 0.06, 0, 1.2 + i * 0.7, 1.0, { c: i % 3 ? '#3b5bd9' : LIME, glow: true });
}
function drone(k: Kit): void {
  k.lathe([[0, -0.3], [0.7, -0.2], [0.9, 0.05], [0.6, 0.35], [0, 0.4]], 0, 0, 0, { c: '#f4f7fb', ...F.gloss }, 14);
  k.box(0.7, 0.1, 0.1, 0, -0.05, 0.75, { c: CYAN, glow: true });
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2, x = Math.cos(a) * 1.4, z = Math.sin(a) * 1.4;
    k.box(1.2, 0.1, 0.14, x / 2, 0.05, z / 2, { c: '#cfd9ea', ...F.gloss }, 0, -a);
    k.cyl(0.12, 0.12, 0.2, x, 0, z, { c: NAVY, ...F.gloss }, 8);
    k.torus(0.55, 0.04, x, 0.18, z, { c: CYAN, glow: true }, PI / 2, 0, 0, 16, 3);
  }
}
function holoPillar(k: Kit): void {
  k.lathe([[0, 0], [1.4, 0], [1.4, 0.6], [1.0, 1.0], [0, 1.0]], 0, 0, 0, { c: '#eef3fb', ...F.gloss }, 18);
  k.torus(1.2, 0.06, 0, 0.8, 0, { c: CYAN, glow: true }, PI / 2, 0, 0, 20, 4);
  k.cyl(1.0, 1.0, 0.1, 0, 1.0, 0, { c: '#3ff8ff', glow: true }, 18);
}
function holoBurger(k: Kit): void {
  const layers: Array<[number, number, Col]> = [[0.9, 0.35, '#ff9a1f'], [1.0, 0.3, '#c4126e'], [1.05, 0.12, '#5ccf1a'], [0.95, 0.6, '#ff9a1f']];
  let y = 2.0;
  for (const [r, h, c] of layers) { k.cyl(r, r * 0.95, h, 0, y, 0, { c, glow: true }, 14); y += h + 0.08; }
  k.cyl(0.08, 1.2, 1.0, 0, 1.0, 0, { c: '#1a7cff', glow: true }, 14, 0, 0, 0, true);
}
function futureWall(k: Kit): void {
  const M = 16, x = WALL_X - 0.2;
  k.box(0.3, 3.0, M, x, FLOOR_Y, 0, { c: NAVY, ...F.gloss, ao: 0.2 });
  k.box(0.32, 0.14, M, x - 0.03, FLOOR_Y + 3.0, 0, { c: CYAN, glow: true });
  k.box(0.32, 0.1, M, x - 0.03, FLOOR_Y + 9.5, 0, { c: MAGENTA, glow: true });
  k.box(0.32, 0.1, M, x - 0.03, FLOOR_Y + 16, 0, { c: CYAN, glow: true });
  for (const z of [-M / 2 + 0.2]) {
    k.rbox(1.0, 24, 0.9, 0.3, x - 0.4, FLOOR_Y, z, { c: '#eef3fb', ...F.gloss });
    k.box(0.1, 22, 0.14, x - 0.92, FLOOR_Y + 1, z, { c: CYAN, glow: true });
  }
}
function ringLamp(k: Kit): void {
  k.torus(1.1, 0.12, 0, 0, 0, { c: '#eaffff', glow: true }, PI / 2, 0, 0, 24, 6);
  k.torus(1.1, 0.16, 0, 0.12, 0, { c: '#eef3fb', ...F.gloss, ao: 0 }, PI / 2, 0, 0, 24, 6);
  for (let i = 0; i < 3; i++) k.cyl(0.02, 0.02, 6, Math.cos(i * 2.1) * 1.1, 0.1, Math.sin(i * 2.1) * 1.1, { c: '#cfd9ea', ao: 0 }, 4);
}

const FUTURE: KitchenArt = {
  sky: '#101c42',
  light: { sky: '#e3f6ff', ground: '#4a3a8a', hemi: 1.0, sun: '#f4f8ff', sunI: 2.6 },
  floor: () => {
    const t = rtex(256, 256, (ctx) => {
      ctx.fillStyle = '#0e1a3d'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#16275a'; ctx.fillRect(6, 6, 116, 116); ctx.fillRect(134, 134, 116, 116);
      ctx.fillStyle = '#132250'; ctx.fillRect(134, 6, 116, 116); ctx.fillRect(6, 134, 116, 116);
      ctx.fillStyle = '#2ff3ff'; ctx.fillRect(0, 0, 256, 3); ctx.fillRect(0, 0, 3, 256);
    });
    const e = rtex(256, 256, (ctx) => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 256); ctx.fillStyle = '#2ff3ff'; ctx.fillRect(0, 0, 256, 3); ctx.fillRect(0, 0, 3, 256); });
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: e, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.9, roughness: 0.18, metalness: 0.3 });
  },
  floorTile: 6,
  wall: () => new THREE.MeshStandardMaterial({
    map: rtex(256, 256, (ctx) => {
      ctx.fillStyle = '#eef3fb'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#c3d0e6'; ctx.fillRect(0, 0, 256, 4); ctx.fillRect(0, 0, 4, 256); ctx.fillRect(126, 0, 3, 128);
      ctx.fillStyle = '#9fb3d6'; for (let i = 0; i < 3; i++) ctx.fillRect(200, 40 + i * 12, 30, 4);
    }), roughness: 0.25,
  }),
  wallTile: 5,
  counterTop: () => {
    const t = rtex(256, 256, (ctx) => {
      ctx.fillStyle = '#1b2a5c'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#22356f'; ctx.fillRect(4, 4, 120, 120); ctx.fillRect(132, 132, 120, 120);
      ctx.fillStyle = '#2a4386'; ctx.fillRect(0, 126, 256, 3); ctx.fillRect(126, 0, 3, 256);
    });
    const e = rtex(256, 256, (ctx) => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 256, 256); ctx.fillStyle = '#1aa8c8'; ctx.fillRect(0, 126, 256, 3); ctx.fillRect(126, 0, 3, 256); });
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: e, emissive: new THREE.Color('#ffffff'), roughness: 0.12, metalness: 0.2 });
  },
  topTile: 3,
  belt: () => beltTex({ base: '#ffffff', slat: '#eef3fb', groove: '#b7c6e0', edge: CYAN, edge2: MAGENTA }),
  props: {
    conv: (k) => conveyor(k, FUT_CONV),
    convLite: (k) => conveyor(k, FUT_CONV, true),
    ctrLite: (k) => counter(k, FUT_CTR, true),
    ctrA: (k) => {
      counter(k, FUT_CTR);
      at(k, 7.4, COUNTER_Y, -1.4, -PI / 2 + 0.3, () => holoStand(k));
      at(k, 9.2, COUNTER_Y, 2.0, 0, () => printerPod(k));
    },
    ctrB: (k) => {
      counter(k, FUT_CTR);
      at(k, 7.0, COUNTER_Y, 1.2, -0.6, () => helperBot(k));
      at(k, 9.4, COUNTER_Y, -1.8, 0, () => printerPod(k), 0.8);
    },
    ctrC: (k) => {
      counter(k, FUT_CTR);
      at(k, 8.0, COUNTER_Y, 0.4, -PI / 2 - 0.3, () => holoStand(k));
      at(k, 6.6, COUNTER_Y, -2.4, 0.4, () => helperBot(k), 0.85);
    },
    serverTower, drone, holoPillar,
    lamp: ringLamp,
    wall: futureWall,
  },
  holo: {
    panelA: (k) => at(k, 7.4, COUNTER_Y, -1.4, -PI / 2 + 0.3, () => holoPanel(k)),
    panelC: (k) => at(k, 8.0, COUNTER_Y, 0.4, -PI / 2 - 0.3, () => holoPanel(k)),
    burger: holoBurger,
  },
  lod: { conv: 'convLite', ctrA: 'ctrLite', ctrB: 'ctrLite', ctrC: 'ctrLite' },
  signs: [
    { id: 'future', w: 10, h: 2.6, draw: neon('FUTURE KITCHEN', CYAN, '#0b1430') },
    { id: 'ai', w: 5, h: 2.4, draw: neon('AI CHEF', MAGENTA, '#0b1430', 'ONLINE') },
    { id: 'b3000', w: 8, h: 2.6, draw: neon('BURGER 3000', LIME, '#0b1430') },
  ],
  layout: (p) => {
    standardLayout(p, ['ctrA', 'ctrB', 'ctrC']);
    // holo panels follow their counter modules (same matrices)
    let n = 0;
    for (let z = p.z0; z > p.z1 - CTR_M && z + CTR_M / 2 > p.zDeck; z -= CTR_M, n++) {
      const a = ['ctrA', 'ctrB', 'ctrC'][n % 3], b = ['ctrA', 'ctrB', 'ctrC'][(n + 1) % 3];
      if (a === 'ctrA') p.put('holo:panelA', 0, 0, z); else if (a === 'ctrC') p.put('holo:panelC', 0, 0, z);
      if (b === 'ctrA') p.put('holo:panelA', 0, 0, z, PI); else if (b === 'ctrC') p.put('holo:panelC', 0, 0, z, PI);
    }
    let i = 0;
    for (let z = p.z0 - 6; z > p.z1; z -= 11, i++) {
      for (const s of [-1, 1]) {
        const ry = s > 0 ? -PI / 2 : PI / 2;
        const pick = (i + (s > 0 ? 1 : 0)) % 3;
        const x = s * (15 + p.rnd() * 3);
        if (pick === 0) { p.put('serverTower', x + s * 2, FLOOR_Y, z, ry); p.blob(x + s * 2, FLOOR_Y, z, 3.6, 3.2); }
        else if (pick === 1) { p.put('holoPillar', x, FLOOR_Y, z); p.put('holo:burger', x, FLOOR_Y, z, p.rnd() * 6); p.blob(x, FLOOR_Y, z, 3.4, 3.4); }
        else { p.put('serverTower', x + s * 2, FLOOR_Y, z - 2, ry); p.put('serverTower', x + s * 2, FLOOR_Y, z + 1.2, ry); }
        if ((i + (s > 0 ? 0 : 1)) % 2 === 0) p.put('drone', s * (13 + p.rnd() * 2), 2.5 + p.rnd() * 2.5, z - 5, p.rnd() * 6);
      }
    }
    const signs = ['future', 'ai', 'b3000'];
    for (let z = p.z0 - 12, j = 0; z > p.z1; z -= 24, j++) {
      p.put(`sign:${signs[j % 3]}`, WALL_X - 0.5, FLOOR_Y + 12.5, z, -PI / 2);
      p.put(`sign:${signs[(j + 1) % 3]}`, -WALL_X + 0.5, FLOOR_Y + 12.5, z - 12, PI / 2);
    }
    for (let z = p.z0 - 4, j = 0; z > p.z1; z -= 12, j++) p.put('lamp', (j % 2 ? 1 : -1) * 12, 9.0, z);
  },
};

export const KITCHEN_ART: Record<KitchenId, KitchenArt> = { classic: CLASSIC, diner: DINER, premium: PREMIUM, factory: FACTORY, future: FUTURE };
