// Art kit: builds merged, vertex-coloured props from simple primitives with baked shading.
// Every part carries colour + per-vertex roughness/metalness ('mr'), so a whole prop (chrome,
// paint, rubber, wood...) renders with ONE shared material in ONE draw call; glowing parts
// (neon, bulbs, embers) go to a second merged geometry for the unlit glow material.
// Shading baked per part: a soft vertical gradient (darker at the bottom = cheap contact AO,
// slightly brighter top) so chunky shapes read as volumes without textures.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Col = THREE.ColorRepresentation;
export type ColFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => Col;

export interface PartOpt {
  /** Colour or a function of the (transformed) vertex position/normal. */
  c: Col | ColFn;
  /** Roughness (default 0.5) and metalness (default 0). */
  r?: number;
  m?: number;
  /** Goes to the unlit glow geometry. */
  glow?: boolean;
  /** Vertical shading strength (0 = flat; default 0.28). */
  ao?: number;
}

/** Preset finishes. */
export const F = {
  paint: { r: 0.42, m: 0 },
  gloss: { r: 0.22, m: 0 },
  matte: { r: 0.7, m: 0 },
  rubber: { r: 0.85, m: 0 },
  steel: { r: 0.3, m: 0.75 },
  chrome: { r: 0.14, m: 0.9 },
  brass: { r: 0.26, m: 0.85 },
  wood: { r: 0.6, m: 0 },
  glass: { r: 0.06, m: 0.2 },
} as const;

const tmpC = new THREE.Color();
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpS = new THREE.Vector3();

/** Transform helper: position, Euler rotation (radians, XYZ), scale. */
export function T(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(tmpV.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz));
}

const KEEP = new Set(['position', 'normal']);

/** Adds colour + mr attributes with baked shading; makes the geometry indexed and strips other attributes. */
function prep(g: THREE.BufferGeometry, o: PartOpt): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  if (!g.index) {
    const idx = new (pos.count > 65535 ? Uint32Array : Uint16Array)(pos.count);
    for (let i = 0; i < pos.count; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const y0 = bb.min.y, hy = Math.max(1e-4, bb.max.y - y0);
  const ao = o.glow ? 0 : o.ao ?? 0.28;
  const col = new Float32Array(pos.count * 3);
  const mr = new Float32Array(pos.count * 2);
  const rough = o.r ?? 0.5, metal = o.m ?? 0;
  const fn = typeof o.c === 'function' ? (o.c as ColFn) : null;
  if (!fn) tmpC.set(o.c as Col);
  for (let i = 0; i < pos.count; i++) {
    if (fn) tmpC.set(fn(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i)));
    const t = (pos.getY(i) - y0) / hy;
    // bottom darker (contact), faces pointing down darker, top faces a touch brighter
    let k = 1 - ao * (1 - t) * (1 - t);
    const ny = nor.getY(i);
    if (ny < -0.5) k *= 1 - ao * 0.9;
    else if (ny > 0.7) k *= 1 + ao * 0.18;
    col[i * 3] = tmpC.r * k; col[i * 3 + 1] = tmpC.g * k; col[i * 3 + 2] = tmpC.b * k;
    mr[i * 2] = rough; mr[i * 2 + 1] = metal;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('mr', new THREE.BufferAttribute(mr, 2));
  return g;
}

export interface KitGeo { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }

export class Kit {
  private lit: THREE.BufferGeometry[] = [];
  private glw: THREE.BufferGeometry[] = [];
  /** Optional transform applied to every part added after it is set (module placement). */
  base: THREE.Matrix4 | null = null;

  add(g: THREE.BufferGeometry, o: PartOpt, m?: THREE.Matrix4): this {
    if (m) g.applyMatrix4(m);
    if (this.base) g.applyMatrix4(this.base);
    (o.glow ? this.glw : this.lit).push(prep(g, o));
    return this;
  }

  /** Rounded box, bottom-centred at (x, y, z). */
  rbox(w: number, h: number, d: number, rad: number, x: number, y: number, z: number, o: PartOpt, rx = 0, ry = 0, rz = 0, seg = 1): this {
    const r = Math.min(rad, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const g = r > 0.004 ? new RoundedBoxGeometry(w, h, d, seg, r) : new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    return this.add(g, o, T(x, y, z, rx, ry, rz));
  }

  /** Plain box, bottom-centred. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, o: PartOpt, rx = 0, ry = 0, rz = 0): this {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    return this.add(g, o, T(x, y, z, rx, ry, rz));
  }

  /** Cylinder (radii top/bottom), bottom-centred; rotate to lay it down. */
  cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, o: PartOpt, seg = 16, rx = 0, ry = 0, rz = 0, open = false): this {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
    g.translate(0, h / 2, 0);
    return this.add(g, o, T(x, y, z, rx, ry, rz));
  }

  /** Cylinder centred on its axis midpoint (handy for horizontal bars). */
  bar(r: number, len: number, x: number, y: number, z: number, o: PartOpt, axis: 'x' | 'y' | 'z' = 'x', seg = 10): this {
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    else if (axis === 'z') g.rotateX(Math.PI / 2);
    return this.add(g, o, T(x, y, z));
  }

  /** Lathe of [radius, y] pairs about +y at (x, y, z). */
  lathe(prof: Array<[number, number]>, x: number, y: number, z: number, o: PartOpt, seg = 18, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0): this {
    const g = new THREE.LatheGeometry(prof.map(([r, yy]) => new THREE.Vector2(Math.max(1e-4, r), yy)), seg);
    return this.add(g, o, T(x, y, z, rx, ry, rz, sx, sy, sz));
  }

  sphere(r: number, x: number, y: number, z: number, o: PartOpt, sx = 1, sy = 1, sz = 1, seg = 14, rings = 10): this {
    return this.add(new THREE.SphereGeometry(r, seg, rings), o, T(x, y, z, 0, 0, 0, sx, sy, sz));
  }

  /** Half sphere (dome) sitting on y. */
  dome(r: number, x: number, y: number, z: number, o: PartOpt, sy = 1, seg = 16): this {
    return this.add(new THREE.SphereGeometry(r, seg, 6, 0, Math.PI * 2, 0, Math.PI / 2), o, T(x, y, z, 0, 0, 0, 1, sy, 1));
  }

  torus(R: number, r: number, x: number, y: number, z: number, o: PartOpt, rx = 0, ry = 0, rz = 0, seg = 20, tube = 8, arc = Math.PI * 2): this {
    return this.add(new THREE.TorusGeometry(R, r, tube, seg, arc), o, T(x, y, z, rx, ry, rz));
  }

  cone(r: number, h: number, x: number, y: number, z: number, o: PartOpt, seg = 14, rx = 0, ry = 0, rz = 0): this {
    const g = new THREE.ConeGeometry(r, h, seg);
    g.translate(0, h / 2, 0);
    return this.add(g, o, T(x, y, z, rx, ry, rz));
  }

  /** Extruded 2D shape (XY plane, extruded along +z by depth, centred on z). */
  shape(s: THREE.Shape, depth: number, x: number, y: number, z: number, o: PartOpt, rx = 0, ry = 0, rz = 0, bevel = 0.02, sx = 1, sy = 1): this {
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
    g.translate(0, 0, -depth / 2);
    return this.add(g, o, T(x, y, z, rx, ry, rz, sx, sy, 1));
  }

  /** Flat quad facing +z (or rotated), centred. */
  quad(w: number, h: number, x: number, y: number, z: number, o: PartOpt, rx = 0, ry = 0, rz = 0): this {
    return this.add(new THREE.PlaneGeometry(w, h), o, T(x, y, z, rx, ry, rz));
  }

  /** Hex bolt head facing +z at (x, y, z), rotated by ry about y (use to face other directions). */
  bolt(x: number, y: number, z: number, r: number, o: PartOpt, rx = Math.PI / 2, ry = 0, rz = 0): this {
    const g = new THREE.CylinderGeometry(r, r * 1.08, r * 0.7, 6);
    g.translate(0, r * 0.35, 0);
    return this.add(g, { ao: 0, ...o }, T(x, y, z, rx, ry, rz));
  }

  /** Copies another kit's parts into this one (with an optional transform). */
  merge(other: Kit, m?: THREE.Matrix4): this {
    for (const [src, dst] of [[other.lit, this.lit], [other.glw, this.glw]] as const) {
      for (const g of src) {
        const c = g.clone();
        if (m) c.applyMatrix4(m);
        if (this.base) c.applyMatrix4(this.base);
        dst.push(c);
      }
    }
    return this;
  }

  get empty(): boolean { return this.lit.length === 0 && this.glw.length === 0; }

  build(): KitGeo {
    const one = (list: THREE.BufferGeometry[]) => {
      if (!list.length) return null;
      const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!g) throw new Error('kit merge failed');
      if (list.length > 1) list.forEach((x) => x.dispose());
      g.computeBoundingBox();
      g.computeBoundingSphere();
      return g;
    };
    const out = { lit: one(this.lit), glow: one(this.glw) };
    this.lit = []; this.glw = [];
    return out;
  }
}

/** Material for kit geometry: vertex colour × per-vertex roughness/metalness. */
export function kitMaterial(opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...opts });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 mr;\nvarying vec2 vMR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = mr;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMR;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vMR.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vMR.y;');
  };
  m.customProgramCacheKey = () => 'kit';
  return m;
}

/** Unlit vertex-coloured glow (neon, bulbs, embers). Fog still applies. */
export function glowMaterial(opts: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, ...opts });
}

/** Mesh(es) for a built kit: returns a group with the lit mesh (+ glow mesh). */
export function kitMesh(k: KitGeo, lit: THREE.Material, glow: THREE.Material, castShadow = true): THREE.Group {
  const g = new THREE.Group();
  if (k.lit) { const m = new THREE.Mesh(k.lit, lit); m.castShadow = castShadow; m.receiveShadow = true; g.add(m); }
  if (k.glow) { const m = new THREE.Mesh(k.glow, glow); g.add(m); }
  return g;
}

/** Diagonal yellow/black hazard stripes as a colour function (stripe along a + b axes). */
export function hazardStripes(scale = 0.35, a: Col = '#ffcc1a', b: Col = '#24262b'): ColFn {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  return (x, y, z) => ((Math.floor((x + y + z) / scale) & 1) ? cb : ca);
}

/** Rounded-rectangle shape (XY), centred. */
export function roundRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
