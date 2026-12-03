// Ingredient geometry. The runtime art comes from Blender (art/blender/build_food.py ->
// public/models/food.glb, loaded by Assets). The procedural, vertex-colored v0.1 models below
// are only a fallback if the GLB fails to load. Every model sits on y=0 and its top is at the
// ingredient's configured height, so the stack never overlaps or gaps.

import * as THREE from 'three';
import { INGREDIENTS, MELT_HEIGHT, SAUCE_HEIGHT, type Variant } from '../config/ingredients';
import { Assets } from './Assets';
import { lathe, merge, paint, rng, roundedDiscProfile, wobbleRadial } from './geo';

const C = (hex: string) => new THREE.Color(hex);
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, Math.min(1, Math.max(0, t)));
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

function bunBottom(): THREE.BufferGeometry {
  const h = INGREDIENTS.bunBottom.height;
  const g = lathe(roundedDiscProfile(0.8, h, 0.13, 4), 36);
  const crust = C('#e8953c'), crustDark = C('#c26a24'), crumb = C('#f8dba0');
  return paint(g, (_x, y, _z, _nx, ny) => (ny > 0.75 && y > h - 0.02 ? crumb : mix(crustDark, crust, y / h + 0.2)));
}

function bunTop(): THREE.BufferGeometry {
  const prof: Array<[number, number]> = [[0, 0], [0.74, 0], [0.8, 0.04], [0.82, 0.1]];
  for (let i = 1; i <= 9; i++) {
    const t = (i / 9) * (Math.PI / 2);
    const c = Math.pow(Math.cos(t), 0.85);
    prof.push([0.82 * c, 0.1 + 0.52 * Math.pow(Math.sin(t), 0.9)]);
  }
  const g = lathe(prof, 36);
  const crumb = C('#f8dba0'), low = C('#f2a64a'), top = C('#d9792a'), shine = C('#ffc36b');
  const dome = paint(g, (x, y, z, _nx, ny) => {
    if (ny < -0.5) return crumb;
    const t = (y - 0.08) / 0.54;
    const base = mix(low, top, t * 1.1);
    // subtle highlight band toward the viewer side
    const s = Math.max(0, x * 0.3 + z * 0.6) * (1 - Math.abs(t - 0.6));
    return mix(base, shine, s * 0.6);
  });
  // sesame seeds
  const r = rng(7);
  const seeds: THREE.BufferGeometry[] = [dome];
  const o = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    const t = (0.12 + r() * 0.78) * (Math.PI / 2);
    const a = r() * Math.PI * 2;
    const rad = 0.82 * Math.pow(Math.cos(t), 0.85);
    const y = 0.1 + 0.52 * Math.pow(Math.sin(t), 0.9);
    const p = new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad);
    const n = new THREE.Vector3(Math.cos(a) * Math.cos(t), Math.sin(t) * 1.2, Math.sin(a) * Math.cos(t)).normalize();
    o.position.copy(p);
    o.lookAt(p.clone().add(n));
    o.rotateZ(r() * Math.PI);
    o.scale.set(1, 1.9, 0.55);
    o.updateMatrix();
    const s = new THREE.SphereGeometry(0.03, 5, 3);
    s.applyMatrix4(o.matrix);
    seeds.push(paint(s, '#fff3d6'));
  }
  return merge(seeds);
}

function pattyShape(seed: number): THREE.BufferGeometry {
  const h = INGREDIENTS.patty.height;
  const prof = roundedDiscProfile(0.86, h - 0.015, 0.09, 3);
  prof.pop();
  prof.push([0.5, h - 0.005], [0.2, h], [0, h]);
  const g = lathe(prof, 40);
  const k = seed;
  wobbleRadial(g, (a, y) => 0.025 * Math.sin(5 * a + k) + 0.018 * Math.sin(11 * a + 2 * k) + 0.012 * Math.sin(23 * a) * (y / h));
  return g;
}

function grillMarks(color: string, h: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const offs = [-0.48, -0.16, 0.16, 0.48];
  for (const o of offs) {
    const len = 2 * Math.sqrt(Math.max(0, 0.78 * 0.78 - o * o));
    const b = new THREE.BoxGeometry(len, 0.02, 0.075);
    b.rotateY(0.5);
    const off = new THREE.Vector3(0, 0, o).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.5);
    b.translate(off.x, h + 0.002, off.z);
    out.push(paint(b, color));
  }
  return out;
}

function patty(state: 'raw' | 'cooked' | 'burnt' | 'spoiled'): THREE.BufferGeometry {
  const h = INGREDIENTS.patty.height;
  const g = pattyShape(state === 'raw' ? 1 : state === 'cooked' ? 2 : 3);
  const pal = {
    raw: { side: '#c94f5a', top: '#e0646d', fleck: '#f6a3a3' },
    cooked: { side: '#6e3516', top: '#8f4c25', fleck: '#a8653a' },
    burnt: { side: '#2b1a12', top: '#3a2419', fleck: '#151010' },
    spoiled: { side: '#6f8a3c', top: '#87a34d', fleck: '#4b6326' },
  }[state];
  const side = C(pal.side), top = C(pal.top), fleck = C(pal.fleck);
  const body = paint(g, (x, y, z, _nx, ny) => {
    const base = ny > 0.6 ? top : mix(side, top, y / h);
    return hash(x * 9, y * 9, z * 9) > 0.8 ? mix(base, fleck, 0.3) : base;
  });
  const parts = [body];
  if (state === 'cooked') parts.push(...grillMarks('#2e1407', h));
  if (state === 'burnt') parts.push(...grillMarks('#0a0605', h));
  if (state === 'spoiled') {
    const r = rng(3);
    for (let i = 0; i < 9; i++) {
      const s = new THREE.SphereGeometry(0.06 + r() * 0.06, 7, 5);
      s.scale(1, 0.6, 1);
      const a = r() * Math.PI * 2, rr = r() * 0.6;
      s.translate(Math.cos(a) * rr, h, Math.sin(a) * rr);
      parts.push(paint(s, i % 2 ? '#d8ecb0' : '#b5d27e'));
    }
  }
  return merge(parts);
}

function cheese(): THREE.BufferGeometry {
  const h = INGREDIENTS.cheese.height;
  const g = new THREE.BoxGeometry(1.62, h, 1.62, 14, 1, 14);
  g.rotateY(Math.PI / 4);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const d = Math.hypot(x, z);
    const droop = d > 0.72 ? Math.pow(d - 0.72, 1.6) * 0.55 : 0;
    pos.setY(i, pos.getY(i) + h / 2 - droop);
  }
  g.computeVertexNormals();
  const a = C('#ffcf3a'), b = C('#f3a31c');
  return paint(g, (x, _y, z) => mix(a, b, (Math.hypot(x, z) - 0.6) * 1.4));
}

function melt(): THREE.BufferGeometry {
  const h = MELT_HEIGHT;
  const disc = lathe(roundedDiscProfile(0.88, h, 0.015, 1), 32);
  wobbleRadial(disc, (a) => 0.03 * Math.sin(7 * a) + 0.02 * Math.sin(13 * a + 1));
  const parts = [paint(disc, '#ffc21f')];
  const r = rng(11);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.4;
    const len = 0.06 + r() * 0.12;
    const c = new THREE.CapsuleGeometry(0.045 + r() * 0.025, len, 2, 6);
    c.translate(Math.cos(a) * 0.86, h * 0.5 - len / 2 - 0.02, Math.sin(a) * 0.86);
    parts.push(paint(c, '#ffb714'));
  }
  return merge(parts);
}

function sauce(): THREE.BufferGeometry {
  const h = SAUCE_HEIGHT;
  const disc = lathe(roundedDiscProfile(0.8, h, 0.012, 1), 32);
  wobbleRadial(disc, (a) => 0.07 * Math.sin(6 * a) + 0.04 * Math.sin(11 * a + 2));
  const parts = [paint(disc, '#d9261a')];
  const r = rng(5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5;
    const len = 0.05 + r() * 0.1;
    const c = new THREE.CapsuleGeometry(0.04, len, 2, 6);
    c.translate(Math.cos(a) * 0.84, h * 0.5 - len / 2 - 0.02, Math.sin(a) * 0.84);
    parts.push(paint(c, '#c81e14'));
  }
  return merge(parts);
}

function lettuce(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.98, 0.9, 0.05, 54, 1);
  g.translate(0, 0.045, 0);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.3) continue;
    const a = Math.atan2(z, x);
    const k = 1 + 0.06 * Math.sin(a * 7) + 0.03 * Math.sin(a * 13 + 1);
    pos.setX(i, x * k); pos.setZ(i, z * k);
    pos.setY(i, pos.getY(i) + Math.sin(a * 9) * 0.045 + Math.sin(a * 4 + 2) * 0.015);
  }
  g.computeVertexNormals();
  const inner = C('#4fa52e'), outer = C('#b2e35e');
  const base = paint(g, (x, _y, z) => mix(inner, outer, Math.hypot(x, z)));
  // a second, smaller leaf for volume
  const g2 = new THREE.CylinderGeometry(0.7, 0.66, 0.04, 32, 1);
  const p2 = g2.getAttribute('position');
  for (let i = 0; i < p2.count; i++) {
    const x = p2.getX(i), z = p2.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.3) continue;
    const a = Math.atan2(z, x);
    p2.setY(i, p2.getY(i) + Math.sin(a * 8 + 1) * 0.03);
  }
  g2.computeVertexNormals();
  g2.translate(0.08, 0.075, -0.05);
  return merge([base, paint(g2, (x, _y, z) => mix(inner, outer, Math.hypot(x, z) * 1.2))]);
}

function tomato(): THREE.BufferGeometry {
  const h = INGREDIENTS.tomato.height;
  const g = lathe(roundedDiscProfile(0.7, h, 0.035, 2), 28);
  const skin = C('#d8281e'), flesh = C('#f2553e');
  const parts = [paint(g, (x, _y, z, _nx, ny) => (ny > 0.6 && Math.hypot(x, z) < 0.62 ? flesh : skin))];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const s = new THREE.SphereGeometry(0.17, 10, 6);
    s.scale(1, 0.12, 0.7);
    s.rotateY(-a);
    s.translate(Math.cos(a) * 0.36, h, Math.sin(a) * 0.36);
    parts.push(paint(s, '#ff8a63'));
    for (let j = 0; j < 3; j++) {
      const seed = new THREE.SphereGeometry(0.028, 5, 4);
      seed.scale(1, 0.5, 1.5);
      const aa = a + (j - 1) * 0.22;
      seed.translate(Math.cos(aa) * 0.38, h + 0.012, Math.sin(aa) * 0.38);
      parts.push(paint(seed, '#ffe08a'));
    }
  }
  const core = new THREE.CylinderGeometry(0.13, 0.13, 0.01, 16);
  core.translate(0, h + 0.002, 0);
  parts.push(paint(core, '#ff9a75'));
  return merge(parts);
}

function bacon(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const meat = C('#b53c26'), fat = C('#f4c6a6'), meat2 = C('#cf5a3a');
  for (const [z, rot, ph] of [[-0.21, 0.12, 0], [0.21, -0.1, 1.7]] as Array<[number, number, number]>) {
    const g = new THREE.BoxGeometry(1.78, 0.045, 0.36, 22, 1, 5);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setY(i, pos.getY(i) + 0.045 + Math.sin(x * 7 + ph) * 0.03);
    }
    g.computeVertexNormals();
    const p = paint(g, (_x, _y, zz) => {
      const t = zz / 0.18;
      if (t < -0.5) return meat;
      if (t < 0.05) return fat;
      if (t < 0.4) return meat2;
      return fat;
    });
    p.rotateY(rot);
    p.translate(0, 0, z);
    parts.push(p);
  }
  return merge(parts);
}

function pickle(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const spots: Array<[number, number]> = [[0, 0], [0.44, 0.2], [-0.42, 0.24], [0.18, -0.45], [-0.3, -0.38], [0.5, -0.2]];
  const rim = C('#3f7d27'), mid = C('#93c95b'), core = C('#cfe8a3');
  for (const [x, z] of spots) {
    const g = lathe(roundedDiscProfile(0.24, 0.055, 0.02, 1), 14);
    const p = paint(g, (xx, _y, zz, _nx, ny) => {
      const r = Math.hypot(xx - 0, zz - 0);
      if (ny < 0.6) return rim;
      return r < 0.1 ? core : mid;
    });
    p.translate(x, 0.008, z);
    parts.push(p);
  }
  return merge(parts);
}

/** Loaded Blender geometries, or the procedural fallback (vertex colors) if loading failed. */
export function buildIngredientGeometries(): Record<Variant, THREE.BufferGeometry> {
  return Assets.food?.geometries ?? proceduralGeometries();
}

function proceduralGeometries(): Record<Variant, THREE.BufferGeometry> {
  return {
    bunBottom: bunBottom(),
    bunTop: bunTop(),
    pattyRaw: patty('raw'),
    pattyCooked: patty('cooked'),
    pattyBurnt: patty('burnt'),
    spoiled: patty('spoiled'),
    cheese: cheese(),
    melt: melt(),
    lettuce: lettuce(),
    tomato: tomato(),
    bacon: bacon(),
    pickle: pickle(),
    sauce: sauce(),
  };
}

/** Serving plate geometry (vertex colored). Its top surface is at PLATE_TOP. */
export function buildPlate(): THREE.BufferGeometry {
  return Assets.food?.plate ?? proceduralPlate();
}

function proceduralPlate(): THREE.BufferGeometry {
  const prof: Array<[number, number]> = [
    [0, 0.0], [0.7, 0.0], [0.78, 0.02], [0.82, 0.05], [0.9, 0.05], [1.08, 0.1], [1.2, 0.16], [1.23, 0.17], [1.2, 0.13], [1.05, 0.07], [0.9, 0.06], [0, 0.06],
  ];
  const g = lathe(prof, 40);
  const white = C('#ffffff'), blue = C('#3d8bff');
  return paint(g, (x, y, z) => {
    const r = Math.hypot(x, z);
    return r > 1.1 && y > 0.12 ? blue : white;
  });
}

export const PLATE_TOP = 0.06;
