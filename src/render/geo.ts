// Small helpers for building merged, vertex-colored procedural geometry.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type ColorFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => THREE.Color;

const tmp = new THREE.Color();

/** Converts to non-indexed, strips uvs, and paints vertex colors. */
export function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation | ColorFn): THREE.BufferGeometry {
  let geo = g.index ? g.toNonIndexed() : g;
  if (g !== geo) g.dispose();
  geo.deleteAttribute('uv');
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    let c: THREE.Color;
    if (typeof color === 'function') {
      c = color(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i));
    } else {
      c = tmp.set(color);
    }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(list, false);
  if (!m) throw new Error('merge failed');
  list.forEach((g) => g.dispose());
  m.computeBoundingSphere();
  m.computeBoundingBox();
  return m;
}

/** Lathe from a 2D profile of [radius, y] pairs. */
export function lathe(profile: Array<[number, number]>, segments = 40): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  return new THREE.LatheGeometry(pts, segments);
}

/** Rounded disc profile: flat top & bottom with rounded rim. */
export function roundedDiscProfile(r: number, h: number, bevel: number, steps = 5, y0 = 0): Array<[number, number]> {
  const p: Array<[number, number]> = [[0, y0]];
  // bottom rim
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (i / steps) * (Math.PI / 2);
    p.push([r - bevel + Math.cos(a) * bevel, y0 + bevel + Math.sin(a) * bevel]);
  }
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    p.push([r - bevel + Math.cos(a) * bevel, y0 + h - bevel + Math.sin(a) * bevel]);
  }
  p.push([0, y0 + h]);
  return p;
}

/** Deterministic pseudo-random. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Displaces vertices radially (xz) by a function of angle. */
export function wobbleRadial(g: THREE.BufferGeometry, fn: (angle: number, y: number) => number): void {
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(z, x);
    const k = 1 + fn(a, pos.getY(i));
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
}

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
