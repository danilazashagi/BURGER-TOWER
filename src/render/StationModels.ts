// Blender-built stations, gates, telescopic arches, finish arch and lane dividers (public/models/stations.glb,
// art/blender/build_stations.py; node contract in docs/ART_DIRECTION.md "Stations, gates & arches").
// The GLB holds small parts; this module places, tints and 9-slices them per station size and merges them into
// one lit + one glow geometry per static group (cached per size, like kitGeo), so draw calls stay as before.
// The PropHandles contract (lift/posts/baseH, stream, panel, parts, fx) is identical to the procedural builders,
// which stay as the fallback while the GLB loads or if it fails.

import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance';
import type { StationType } from '../config/segments';
import { T } from './kit';
import type { PropHandles } from './Props';
import { shade, signMesh, signTex } from './propKit';
import { TALL } from '../config/towerMode';
import { openFinishArch, openGate, openStation } from './StationsOpen';

const PI = Math.PI;
/** Telescopic pole length below the header (same as propKit). */
const POLE = 70;

interface Part { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null; sx?: [number, number]; sz?: [number, number] }
const parts = new Map<string, Part>();
let litMat: THREE.MeshStandardMaterial | null = null;
let glowMat: THREE.MeshBasicMaterial | null = null;

export const StationModels = { ready: false };

// ---------------------------------------------------------------- loading
function bake(mesh: THREE.Mesh, root: THREE.Object3D): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  const f32 = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n: number) => {
    const out = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
    return new THREE.BufferAttribute(out, n);
  };
  g.setAttribute('position', f32(src.getAttribute('position') as THREE.BufferAttribute, 3));
  g.setAttribute('normal', f32(src.getAttribute('normal') as THREE.BufferAttribute, 3));
  const uv = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
  g.setAttribute('uv', uv ? f32(uv, 2) : new THREE.BufferAttribute(new Float32Array(src.getAttribute('position').count * 2), 2));
  const col = src.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (col) g.setAttribute('color', f32(col, 3));
  else g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(src.getAttribute('position').count * 3).fill(1), 3));
  g.setIndex(src.index ? Array.from(src.index.array) : null);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
  return g;
}

/** Starts loading stations.glb (boot, in parallel with food.glb). Never throws: failure keeps the procedural art. */
export function loadStationModels(loader: GLTFLoader): Promise<void> {
  // Dev A/B switch: ?nostations keeps the procedural stations/gates/arches (everything else stays GLB).
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('nostations')) return Promise.resolve();
  return loader.loadAsync(`${import.meta.env.BASE_URL}models/stations.glb`).then((gltf) => {
    for (const node of gltf.scene.children) {
      const p: Part = { lit: null, glow: null };
      const ud = node.userData as { sx?: [number, number]; sz?: [number, number] };
      if (ud.sx) p.sx = ud.sx;
      if (ud.sz) p.sz = ud.sz;
      const meshes: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      for (const m of meshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        const glow = mat.name === 'stations_glow';
        if (!glow && !litMat) {
          const orm = mat.roughnessMap ?? mat.metalnessMap;
          litMat = new THREE.MeshStandardMaterial({ map: mat.map, roughnessMap: orm, metalnessMap: orm, vertexColors: true, roughness: 1, metalness: 1 });
          litMat.name = 'stations';
          if (mat.map) mat.map.anisotropy = 4;
        }
        if (glow && !glowMat && (mat.emissiveMap ?? mat.map)) {
          glowMat = new THREE.MeshBasicMaterial({ map: mat.emissiveMap ?? mat.map, vertexColors: true, toneMapped: false });
          glowMat.name = 'stationsGlow';
        }
        const g = bake(m, node);
        p[glow ? 'glow' : 'lit'] = p[glow ? 'glow' : 'lit'] ? mergeGeometries([p[glow ? 'glow' : 'lit']!, g]) : g;
      }
      parts.set(node.name, p);
    }
    if (!litMat) throw new Error('stations.glb: no lit material');
    glowMat ??= new THREE.MeshBasicMaterial({ map: litMat.map, vertexColors: true, toneMapped: false });
    StationModels.ready = true;
  }).catch((e: unknown) => {
    console.info('stations.glb not available, stations use procedural art:', e instanceof Error ? e.message : e);
  });
}

// ---------------------------------------------------------------- assembly
/** Piecewise remap along one axis: the ends (margin) move rigidly, the middle stretches (9-slice). */
function slice(g: THREE.BufferGeometry, axis: 0 | 2, half: number, margin: number, newHalf: number): void {
  if (Math.abs(newHalf - half) < 1e-4) return;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const inner = half - margin, newInner = Math.max(0.01, newHalf - margin);
  const k = newInner / inner, d = newHalf - half;
  for (let i = 0; i < p.count; i++) {
    const c = p.getComponent(i, axis);
    p.setComponent(i, axis, Math.abs(c) <= inner ? c * k : c + Math.sign(c) * d);
  }
  p.needsUpdate = true;
}

interface PlaceOpt {
  /** Multiplies the lit vertex colours (parts authored white carry the station colour). */
  tint?: THREE.ColorRepresentation;
  /** Multiplies the glow vertex colours. */
  glow?: THREE.ColorRepresentation;
  /** New half extents for parts authored with sx / sz slicing. */
  sx?: number;
  sz?: number;
}

const tmpC = new THREE.Color();
export class Asm {
  private lit: THREE.BufferGeometry[] = [];
  private glw: THREE.BufferGeometry[] = [];

  add(name: string, m: THREE.Matrix4, o: PlaceOpt = {}): this {
    const p = parts.get(name);
    if (!p) return this;
    const flip = m.determinant() < 0;
    for (const [src, dst, tint] of [[p.lit, this.lit, o.tint], [p.glow, this.glw, o.glow]] as const) {
      if (!src) continue;
      const g = src.clone();
      if (p.sx && o.sx !== undefined) slice(g, 0, p.sx[0], p.sx[1], o.sx);
      if (p.sz && o.sz !== undefined) slice(g, 2, p.sz[0], p.sz[1], o.sz);
      if (tint !== undefined) {
        tmpC.set(tint);
        const c = g.getAttribute('color') as THREE.BufferAttribute;
        for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * tmpC.r, c.getY(i) * tmpC.g, c.getZ(i) * tmpC.b);
      }
      g.applyMatrix4(m);
      if (flip && g.index) {
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      }
      dst.push(g);
    }
    return this;
  }

  build(): { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null } {
    const one = (list: THREE.BufferGeometry[]) => {
      if (!list.length) return null;
      const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!g) throw new Error('stations merge failed');
      g.computeBoundingBox(); g.computeBoundingSphere();
      return g;
    };
    return { lit: one(this.lit), glow: one(this.glw) };
  }
}

export const cache = new Map<string, { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }>();
export function geo(key: string, fn: (a: Asm) => void): { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null } {
  let g = cache.get(key);
  if (!g) { const a = new Asm(); fn(a); g = a.build(); cache.set(key, g); }
  return g;
}
/** Adds the lit (+ glow) meshes of an assembled group to a parent. */
export function addGeo(parent: THREE.Object3D, g: { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }, shadow = true): void {
  if (g.lit) { const m = new THREE.Mesh(g.lit, litMat!); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); }
  if (g.glow) parent.add(new THREE.Mesh(g.glow, glowMat!));
}

// ---------------------------------------------------------------- arch
interface ArchO {
  color: string; trim?: string; h: number; sign?: THREE.CanvasTexture; board?: boolean; light?: string | null; sleeve?: string;
  key: string;
  base?: (a: Asm) => void;
  top?: (a: Asm) => void;
}

/** Telescopic station arch (fixed feet + sleeves; poles, header, sign board and lamps rise with `lift`). */
function arch(out: PropHandles, g: THREE.Group, w: number, z: number, o: ArchO): THREE.Group {
  const h = o.h;
  const px = w / 2 + 0.24;
  const trim = o.trim ?? shade(o.color, -0.35);
  const sleeve = o.sleeve ?? '#3a404b';
  const key = `garch|${w}|${z}|${h}|${o.color}|${trim}|${o.light}|${sleeve}|${o.board}|${o.key}`;
  addGeo(g, geo(`${key}|base`, (a) => {
    for (const s of [-1, 1]) {
      const x = s * px;
      a.add('arch_foot', T(x, 0, z, 0, s < 0 ? PI : 0)).add('arch_sleeve', T(x, 0, z), { tint: sleeve }).add('arch_collar', T(x, 0, z), { tint: o.color });
    }
    o.base?.(a);
  }));
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = []; out.baseH = h; out.liftNow = 0;
  const k = Math.min(3.6, Math.max(2.2, w * 0.8)) / 2.64;
  const sw = 2.64 * k, sh = sw * 0.5;
  addGeo(lift, geo(`${key}|top`, (a) => {
    for (const s of [-1, 1]) {
      a.add('arch_pole', T(s * px, h - POLE, z, 0, 0, 0, 1, POLE + 0.6, 1));
      a.add('arch_pole_top', T(s * px, h, z));
      a.add('arch_cap', T(s * (w / 2 + 0.55), h, z, 0, 0, 0, s, 1, 1), { tint: trim });
    }
    a.add('arch_beam', T(0, h, z), { tint: o.color, sx: (w + 1.1) / 2 });
    a.add('arch_trim', T(0, h, z, 0, 0, 0, w + 0.9, 1, 1));
    if (o.light !== null) {
      a.add('arch_light_housing', T(0, h, z, 0, 0, 0, w - 0.1, 1, 1));
      a.add('arch_light', T(0, h, z, 0, 0, 0, w - 0.2, 1, 1), { glow: o.light ?? '#fff1cf' });
    }
    if (o.board !== false) a.add('arch_board', T(0, h + 0.72, z, 0, 0, 0, k, k, 1));
    o.top?.(a);
  }));
  if (o.board !== false && o.sign) {
    const s = signMesh(o.sign, sw, sh);
    s.position.set(0, h + 0.72 + 0.15 * k + sh / 2, z + 0.115);
    lift.add(s);
  }
  return lift;
}

/** Hood louvre strip on the beam front (grill family). */
function hood(a: Asm, w: number, h: number, z: number, dark: string): void {
  a.add('vent', T(0, h + 0.15, z + 0.445, 0, 0, 0, w - 0.5, 0.95, 1), { tint: dark });
}

export function grillBed(a: Asm, w: number, len: number, accent: string, flames: number, hot: boolean): void {
  const z = -len / 2;
  a.add('grill_bed', T(0, 0, z), { sx: (w + 0.2) / 2, sz: (len + 0.3) / 2 });
  a.add('grill_accent', T(0, 0, z), { sx: (w + 0.2) / 2, sz: (len + 0.3) / 2, tint: accent });
  for (let zz = -0.22; zz > -len; zz -= 0.38) a.add('grill_bar', T(0, 0.19, zz, 0, 0, 0, w - 0.36, 1, 1));
  for (const x of [-w / 4, w / 4]) a.add('grill_support', T(x, 0.1, z, 0, 0, 0, 1, 1, len));
  for (const s of [-1, 1]) a.add('knob', T(s * (w / 2 - 0.02), 0.17, 0.15), { tint: accent });
  for (let i = 0; i < flames; i++) {
    const fx = ((i * 0.618) % 1 - 0.5) * (w - 0.8), fz = -(((i * 0.381) % 1) * (len - 0.6) + 0.3);
    const sc = hot ? 1.05 : 0.75;
    a.add('flame', T(fx, 0.1, fz, 0, i, 0, sc, sc, sc), { glow: hot ? '#ff6a1a' : '#ffa030' });
    a.add('flame_core', T(fx, 0.1, fz + 0.02, 0, i, 0, sc, sc, sc), { glow: '#ffe27a' });
  }
}

// ---------------------------------------------------------------- stations
export interface StationMats { coal?: THREE.Material; coalHot?: THREE.Material; sauce?: THREE.Material }
export interface GlbKitchenHandles extends PropHandles { parts: Record<string, THREE.Object3D>; fx: Record<string, THREE.MeshBasicMaterial> }

export const KIND_EMOJI: Record<string, string> = {
  patty: '🥩', cheese: '🧀', lettuce: '🥬', tomato: '🍅', pickle: '🥒', bacon: '🥓', onion: '🧅', chicken: '🍗',
  egg: '🍳', swiss: '🧀', jalapeno: '🌶️', wagyu: '🥩', mushroom: '🍄', clubBun: '🍞', plant: '🌱',
};

export function fxMat(color: string, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

/** GLB station (all 11 types) or null when the GLB is not loaded. Same handles as PropsCore / PropsKitchen. */
export function glbStation(type: StationType, w: number, len: number, opt: { kind?: string; n?: number }, mats: StationMats): GlbKitchenHandles | null {
  if (!StationModels.ready) return null;
  if (TALL) return openStation(type, w, len, opt, mats); // open-top side units (experimental tall tower mode)
  const g = new THREE.Group();
  const out: GlbKitchenHandles = { group: g, parts: {}, fx: {} };
  const z = -len / 2;
  switch (type) {
    case 'grill':
    case 'hotgrill':
    case 'doubleGrill': {
      const hot = type === 'hotgrill', dbl = type === 'doubleGrill';
      const accent = hot ? '#ff3b30' : dbl ? '#ff9800' : '#ff8a1f';
      addGeo(g, geo(`gbed|${type}|${w}|${len}`, (a) => grillBed(a, w, len, accent, dbl ? 0 : hot ? 9 : 5, hot)), false);
      const coal = hot ? mats.coalHot : mats.coal;
      if (coal) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, len).rotateX(-PI / 2), coal);
        plane.position.set(0, 0.1, z); plane.receiveShadow = true;
        g.add(plane);
      }
      const H = dbl ? 4.6 : 4.3;
      const top = arch(out, g, w, z, dbl
        ? { color: '#ff9800', h: H, key: 'dgrill', light: '#ffc070', sign: signTex('x2 GRILL', '🔥', '#f08400', { sub: '+1 PATTY EACH' }), top: (a) => hood(a, w, H, z, '#8a4a00') }
        : {
          color: hot ? '#e8231a' : '#ff8a1f', h: H, light: hot ? '#ff9a6a' : '#ffc070', key: hot ? 'hot' : 'grill',
          sign: hot ? signTex('HOT GRILL!', '🔥', '#e8231a', { sub: 'COOKS & BURNS' }) : signTex('GRILL', '🔥', '#ff8a1f'),
          top: (a) => hood(a, w, H, z, hot ? '#8a1410' : '#9a4a08'),
        });
      if (dbl) {
        const lid = new THREE.Group();
        lid.position.set(0, 3.55, z);
        addGeo(lid, geo(`glid|${w}|${len}`, (a) => {
          const o = { sx: (w - 0.1) / 2, sz: len / 2 };
          a.add('dg_lid', T(0, 0.25, 0), o).add('dg_panel', T(0, 0.25, 0), { ...o, tint: '#ff9800' }).add('dg_glow', T(0, 0.25, 0), { ...o, glow: '#ff7a1a' });
          a.add('rod', T(0, 0.08, len / 2 + 0.17, 0, 0, 0, w - 1.0, 0.07, 0.07));
          for (const s of [-1, 1]) a.add('dg_bracket', T(s * (w / 2 - 0.8), 0.25, len / 2));
        }));
        top.add(lid);
        out.parts.lid = lid;
      }
      break;
    }
    case 'cheese': {
      const H = 4.2;
      const k = Math.min(3.6, Math.max(2.2, w * 0.8)) / 2.64;
      arch(out, g, w, z, {
        color: '#f6b40e', h: H, light: '#ffd08a', key: 'cheese', sign: signTex('CHEESE', '🧀', '#f2a900'),
        top: (a) => {
          a.add('melter', T(0, H - 0.5, z), { sx: (w + 0.3) / 2 });
          const n = Math.max(2, Math.round(w / 1.2));
          for (let i = 0; i < n; i++) {
            const x = (i - (n - 1) / 2) * (w / n);
            a.add('melter_lamp', T(x, H - 0.54, z));
            a.add('cheese_drip', T(x + 0.25, H - 0.6 - (i % 2) * 0.08, z + 0.55, 0, 0, 0, 1, 1 + (i % 2) * 0.4, 1));
          }
          a.add('cheese_wedge', T(0, H + 0.72 + 1.62 * k - 0.02, z - 0.05));
        },
      });
      break;
    }
    case 'sauce': {
      const H = 4.2;
      const top = arch(out, g, w, z, { color: '#e03222', h: H, light: null, key: 'sauce', board: false, top: (a) => { a.add('ketchup_bottle', T(0, H - 1.0, z)); } });
      const sg = signMesh(signTex('KETCHUP', '🍅', '#e03222', { sub: '+12% VALUE' }), 2.3, 1.15);
      sg.position.set(0, H + 1.55, z + 0.97);
      top.add(sg);
      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 1, 10).translate(0, -0.5, 0), mats.sauce ?? new THREE.MeshStandardMaterial({ color: '#d9261a', roughness: 0.2 }));
      stream.scale.y = H - 1.4; stream.position.set(0, H - 1.0, z);
      stream.visible = false;
      top.add(stream);
      out.stream = stream;
      break;
    }
    case 'dispenser':
    case 'megaDispenser': {
      const mega = type === 'megaDispenser';
      const icon = KIND_EMOJI[opt.kind ?? 'patty'] ?? '🍔';
      const col = mega ? '#1f6fe0' : '#22a447';
      const H = 4.6;
      const top = arch(out, g, w, z, {
        color: col, h: H, key: type, light: '#eafff0', sleeve: mega ? '#24262b' : '#3a404b',
        sign: signTex(`x${opt.n ?? 4}`, icon, mega ? '#1f6fe0' : '#1fa34a', { sub: mega ? 'MEGA DROP' : 'FREE FOOD' }),
      });
      const hopper = new THREE.Group();
      hopper.position.set(0, H - 0.85, z);
      const bw = Math.min(w * 0.82, mega ? 6.4 : 2.8);
      addGeo(hopper, geo(`ghopper|${bw}|${mega}`, (a) => {
        const o = { sx: bw / 2 };
        a.add('hopper_body', T(), { ...o, tint: mega ? '#ffcc1a' : '#ffffff' }).add('hopper_band', T(), { ...o, tint: col }).add('hopper_trim', T(), o);
        a.add('hopper_window', T(0, 0.15, 0.8));
        const chutes = mega ? 4 : 1;
        for (let i = 0; i < chutes; i++) {
          const cx = chutes === 1 ? 0 : (i / (chutes - 1) - 0.5) * bw * 0.75;
          a.add('hopper_chute', T(cx, 0, 0)).add('hopper_ring', T(cx, 0, 0), { tint: col });
        }
        for (const s of [-1, 1]) {
          a.add('lamp_dome', T(s * (bw / 2 - 0.25), 0.55, 0.8), { glow: '#43ff7a' });
          if (mega) a.add('stripe_panel', T(s * bw * 0.32, 0.62, 0.81, 0, 0, 0, bw * 0.2, 0.62, 1));
        }
      }));
      const badge = signMesh(signTex('', icon, '#ffffff', { w: 256, h: 256 }), 0.56, 0.56);
      badge.position.set(0, 0.36, 0.86);
      hopper.add(badge);
      top.add(hopper);
      out.parts.hopper = hopper;
      break;
    }
    case 'toaster': {
      const H = 4.4;
      addGeo(g, geo(`gtoastBase|${w}|${len}`, (a) => {
        a.add('toaster_base', T(0, 0, z), { sx: (w + 0.1) / 2, sz: (len + 0.3) / 2 });
        for (let i = 0; i < 6; i++) a.add('toaster_coil', T(0, 0.07, -0.4 - i * (len - 0.8) / 5, 0, 0, 0, w - 0.6, 1, 1), { glow: '#ff4a12' });
      }), false);
      arch(out, g, w, z, {
        color: '#e21e3c', trim: '#eef2f6', h: H, key: 'toast', light: '#ff7a3a', sleeve: '#dfe6ee', sign: signTex('TOASTER', '🍞', '#e21e3c', { sub: '+15% BUNS' }),
        top: (a) => {
          a.add('toaster_tunnel', T(0, H - 1.0, z), { sx: (w + 0.4) / 2, sz: (len + 0.3) / 2 });
          for (let i = 0; i < 6; i++) a.add('toaster_coil', T(0, H - 1.1, z + len / 2 - 0.3 - i * (len - 0.6) / 5, 0, 0, 0, w - 0.3, 1, 1), { glow: '#ff5a1a' });
          a.add('toaster_lever', T(w / 2 + 0.2, H - 0.3, z + len / 2 - 0.45));
        },
      });
      out.parts.roof = out.lift!;
      break;
    }
    case 'slicer': {
      const H = 4.6;
      const top = arch(out, g, w, z, {
        color: '#22a447', h: H, key: 'slicer', light: '#d8ffd8', sign: signTex('SLICER', '🥬', '#1f9a44', { sub: 'VEGGIES x2' }),
        top: (a) => {
          a.add('slicer_box', T(0, H - 1.1, z), { sx: (w + 0.3) / 2, sz: len * 0.4 });
          a.add('slicer_port', T(0, H - 0.35, z + len * 0.4));
          a.add('slicer_chute', T(-(w / 2 - 0.55), H + 0.45, z - len * 0.25));
        },
      });
      const disc = new THREE.Group();
      disc.position.set(0, H - 0.35, z + len * 0.4 - 0.08);
      addGeo(disc, geo('gslicerDisc', (a) => { a.add('slicer_disc', T()); }), false);
      top.add(disc);
      out.parts.disc = disc;
      break;
    }
    case 'bbq': {
      const H = 4.4;
      const dw = Math.min(w, 3.4);
      const top = arch(out, g, w, z, {
        color: '#5a2a1a', trim: '#24262b', h: H, key: 'bbq', light: '#ff8a3a', sleeve: '#24262b', board: false,
        top: (a) => { a.add('bbq_smoker', T(0, H, z, 0, 0, 0, dw / 3.4, 1, 1)); },
      });
      const sg = signMesh(signTex('BBQ SMOKER', '🍖', '#7a3218', { sub: '+12% SAUCE' }), 2.9, 1.45);
      sg.position.set(0, H - 0.45, z + 0.96);
      top.add(sg);
      const chimney = new THREE.Object3D();
      chimney.position.set(-0.8 * dw / 3.4, H + 1.3, z);
      top.add(chimney);
      out.parts.chimney = chimney;
      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 1, 10).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: '#5a2412', roughness: 0.2 }));
      stream.scale.y = H - 2.6;
      stream.position.set(0, H - 1.88, z);
      stream.visible = false;
      top.add(stream);
      out.stream = stream;
      break;
    }
    case 'recipeDispenser': {
      const H = 4.4;
      arch(out, g, w, z, {
        color: '#00acc1', trim: '#eef3fb', h: H, key: 'kit', light: '#9ffcff', sleeve: '#eef3fb',
        sign: signTex('RECIPE KIT', '🍔', '#00a5c4', { sub: 'PRINT A RECIPE' }),
        base: (a) => {
          a.add('printer_pad', T(0, 0, z));
          for (const s of [-1, 1]) a.add('printer_led', T(s * (w / 2 + 0.24), 0.3, z + 0.32));
        },
        top: (a) => { a.add('printer_head', T(0, H, z)); },
      });
      const panelMat = fxMat('#00e5ff', 0.16);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, 3.6), panelMat);
      panel.position.set(0, 1.9, z);
      g.add(panel);
      const scan = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, 0.08), fxMat('#b8ffff', 0.9, true));
      scan.position.set(0, 1, z + 0.02);
      g.add(scan);
      out.parts.scan = scan;
      out.fx.panel = panelMat;
      break;
    }
    default: return null;
  }
  return out;
}

// ---------------------------------------------------------------- gates
/** GLB gate frame (good: green enamel posts; bad: red/black striped posts) or null. Panel + sign as before. */
export function glbGate(info: { good: boolean; label: string; icon: string }, w: number, panelMat: THREE.Material): PropHandles | null {
  if (!StationModels.ready) return null;
  if (TALL) return openGate(info, w, panelMat);
  const g = new THREE.Group();
  const out: PropHandles = { group: g };
  const h = 3.3;
  const good = info.good;
  const col = good ? '#22c55e' : '#ef3b2c';
  const bulb = good ? '#eaffd0' : '#ffe0a0';
  const px = w / 2 - 0.18;
  addGeo(g, geo(`ggate|${w}|${good}`, (a) => {
    for (const s of [-1, 1]) {
      a.add('gate_foot', T(s * px, 0, 0));
      a.add(good ? 'gate_post_good' : 'gate_post_bad', T(s * px, 0, 0, 0, 0, 0, s, 1, 1), { tint: good ? col : undefined, glow: bulb });
    }
  }));
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.36, 1), panelMat);
  panel.scale.y = h - 0.1;
  panel.position.set(0, h / 2, 0);
  panel.userData.h = h - 0.1;
  g.add(panel);
  out.panel = panel;
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = []; out.baseH = h; out.liftNow = 0;
  addGeo(lift, geo(`ggateTop|${w}|${good}`, (a) => {
    for (const s of [-1, 1]) a.add('rod', T(s * px, h - 35, 0, 0, 0, PI / 2, 70, 0.12, 0.12));
    a.add('gate_beam', T(0, h - 0.05, 0), { tint: col, sx: (w + 0.1) / 2 });
    a.add('rod', T(0, h + 0.33, 0.29, 0, 0, 0, w - 0.2, 0.05, 0.05));
    for (let x = -w / 2 + 0.35; x < w / 2 - 0.2; x += 0.42) a.add('bulb_socket', T(x, h + 0.16, 0.28), { glow: bulb });
  }));
  const tex = signTex(info.label, info.icon, good ? '#1fb847' : '#e5322b', { style: good ? 'gate' : 'warn' });
  const sw = Math.min(w * 0.86, 3.4), sh = sw * 0.5;
  const s = signMesh(tex, sw, sh);
  s.position.set(0, h - sh / 2 - 0.12, 0.08);
  lift.add(s);
  return out;
}

// ---------------------------------------------------------------- divider + finish arch
export function glbDivider(len: number): PropHandles | null {
  if (!StationModels.ready) return null;
  const g = new THREE.Group();
  addGeo(g, geo(`gdiv|${len}`, (a) => {
    const n = Math.max(1, Math.round(len / 3));
    const seg = len / n;
    for (let i = 0; i < n; i++) a.add('div_module', T(0, 0, -i * seg, 0, 0, 0, 1, 1, seg / 3));
    a.add('div_nose', T(0, 0, 0));
  }));
  return { group: g };
}

export function glbFinishArch(checker: THREE.Material, banner: THREE.Material): PropHandles | null {
  if (!StationModels.ready) return null;
  if (TALL) return openFinishArch(checker);
  const g = new THREE.Group();
  const out: PropHandles = { group: g };
  const W = BALANCE.track.width;
  const H = 5.5, px = W / 2 + 0.5;
  addGeo(g, geo('gfinBase', (a) => { for (const s of [-1, 1]) a.add('fin_foot', T(s * px, 0, 0)).add('fin_pillar', T(s * px, 0, 0, 0, s * 0.7, 0)); }));
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.4).rotateX(-PI / 2), checker);
  strip.position.set(0, 0.012, 0);
  strip.receiveShadow = true;
  g.add(strip);
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = []; out.baseH = H; out.liftNow = 0;
  addGeo(lift, geo('gfinTop', (a) => {
    for (const s of [-1, 1]) a.add('rod', T(s * px, H - 35, 0, 0, 0, PI / 2, 70, 0.24, 0.24));
    a.add('fin_top', T());
  }));
  const b = new THREE.Mesh(new THREE.PlaneGeometry(W + 2.0, 1.5), banner);
  b.position.set(0, H + 0.45, 0.21);
  lift.add(b);
  return out;
}
