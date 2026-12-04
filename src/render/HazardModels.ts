// Blender-built obstacles (public/models/hazards.glb, art/blender/build_hazards.py; node contract in
// docs/ART_DIRECTION.md "Hazard models"). The GLB holds parts per hazard; this module places them per hazard
// size / side and merges each static or animated group into one lit + one glow geometry (cached per key, like
// kitGeo), so draw calls stay as with the procedural kit. The hazard builders in PropsCore / PropsKitchen call
// these helpers and keep every animated handle (rotor, ram, parts, fx, lift) and the procedural fallback.

import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './kit';
import type { PropHandles } from './Props';
import { TALL } from '../config/towerMode';

export interface HzGeo { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }
interface Part extends HzGeo { /** Rest transform relative to the parent node (spatula parts: the pivot). */ rest: THREE.Matrix4 }

const parts = new Map<string, Part>();
let litMat: THREE.MeshStandardMaterial | null = null;
let glowMat: THREE.MeshBasicMaterial | null = null;

export const HazardModels = { ready: false };

// ---------------------------------------------------------------- loading
function bake(mesh: THREE.Mesh, part: THREE.Object3D): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  const n = src.getAttribute('position').count;
  const f32 = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => {
    const out = new Float32Array(a.count * k);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) out[i * k + c] = a.getComponent(i, c);
    return new THREE.BufferAttribute(out, k);
  };
  g.setAttribute('position', f32(src.getAttribute('position'), 3));
  g.setAttribute('normal', f32(src.getAttribute('normal'), 3));
  const uv = src.getAttribute('uv');
  g.setAttribute('uv', uv ? f32(uv, 2) : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const col = src.getAttribute('color');
  g.setAttribute('color', col ? f32(col, 3) : new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.setIndex(src.index ? Array.from(src.index.array) : null);
  const inv = new THREE.Matrix4().copy(part.matrixWorld).invert();
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
  return g;
}

/** Starts loading hazards.glb (boot, in parallel with food.glb). Never throws: failure keeps the procedural art. */
export function loadHazardModels(loader: GLTFLoader): Promise<void> {
  // dev A/B: ?procedural (all kit art) or ?nohazardglb (only the hazards stay procedural)
  if (import.meta.env.DEV && /[?&](procedural|nohazardglb)\b/.test(location.search)) return Promise.resolve();
  return loader.loadAsync(`${import.meta.env.BASE_URL}models/hazards.glb`).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    // glTF node of an object (multi-material meshes load as a group of primitive meshes that are no nodes)
    const nodeName = (o: THREE.Object3D): string | null => {
      const i = gltf.parser.associations.get(o)?.nodes;
      return i === undefined ? null : (gltf.parser.json.nodes[i].name as string);
    };
    gltf.scene.traverse((node) => {
      const name = nodeName(node);
      if (!name?.startsWith('hz_') || parts.has(name)) return;
      // a part = a node whose own primitives are itself (one material) or its direct non-node mesh children
      const meshes: THREE.Mesh[] = (node as THREE.Mesh).isMesh ? [node as THREE.Mesh]
        : node.children.filter((c) => (c as THREE.Mesh).isMesh && nodeName(c) === null) as THREE.Mesh[];
      const p: Part = { lit: null, glow: null, rest: node.matrix.clone() };
      for (const m of meshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        const glow = mat.name === 'hazard_glow';
        if (!glow && !litMat) {
          const orm = mat.roughnessMap ?? mat.metalnessMap;
          litMat = new THREE.MeshStandardMaterial({ map: mat.map, roughnessMap: orm, metalnessMap: orm, vertexColors: true, roughness: 1, metalness: 1 });
          litMat.name = 'hazards';
          if (mat.map) mat.map.anisotropy = 4;
        }
        if (glow && !glowMat && (mat.emissiveMap ?? mat.map)) {
          glowMat = new THREE.MeshBasicMaterial({ map: mat.emissiveMap ?? mat.map, vertexColors: true, toneMapped: false });
          glowMat.name = 'hazardsGlow';
        }
        const g = bake(m, node);
        const k = glow ? 'glow' : 'lit';
        p[k] = p[k] ? mergeGeometries([p[k]!, g]) : g;
      }
      parts.set(name, p);
    });
    if (!litMat) throw new Error('hazards.glb: no lit material');
    glowMat ??= new THREE.MeshBasicMaterial({ map: litMat.map, vertexColors: true, toneMapped: false });
    HazardModels.ready = true;
  }).catch((e: unknown) => {
    console.info('hazards.glb not available, hazards use procedural art:', e instanceof Error ? e.message : e);
  });
}

// ---------------------------------------------------------------- assembly
/** Piecewise remap along x: |x| <= half - margin stretches to newHalf - margin, the ends move rigidly. */
function slice(g: THREE.BufferGeometry, half: number, margin: number, newHalf: number): void {
  if (Math.abs(newHalf - half) < 1e-4) return;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const inner = half - margin, k = Math.max(0.01, newHalf - margin) / inner, d = newHalf - half;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setX(i, Math.abs(x) <= inner ? x * k : x + Math.sign(x) * d);
  }
  p.needsUpdate = true;
}

class Asm {
  private lit: THREE.BufferGeometry[] = [];
  private glw: THREE.BufferGeometry[] = [];

  /** Adds a part with transform m; `sx` = [half, margin, newHalf] 9-slices x first (the outer margin stays rigid). */
  add(name: string, m: THREE.Matrix4 = new THREE.Matrix4(), sx?: [number, number, number]): this {
    const p = parts.get(name);
    if (!p) return this;
    const flip = m.determinant() < 0;
    for (const [src, dst] of [[p.lit, this.lit], [p.glow, this.glw]] as const) {
      if (!src) continue;
      const g = src.clone();
      if (sx) slice(g, ...sx);
      g.applyMatrix4(m);
      if (flip && g.index) {
        const ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      }
      dst.push(g);
    }
    return this;
  }

  build(): HzGeo {
    const one = (list: THREE.BufferGeometry[]) => {
      if (!list.length) return null;
      const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!g) throw new Error('hazards merge failed');
      g.computeBoundingBox(); g.computeBoundingSphere();
      return g;
    };
    return { lit: one(this.lit), glow: one(this.glw) };
  }
}

const cache = new Map<string, HzGeo>();
function geo(key: string, fn: (a: Asm) => void): HzGeo | null {
  if (!HazardModels.ready) return null;
  let g = cache.get(key);
  if (!g) { const a = new Asm(); fn(a); g = a.build(); cache.set(key, g); }
  return g;
}

/** Adds the lit (+ glow) meshes of an assembled group to a parent; false (nothing added) without the GLB. */
export function hzAdd(parent: THREE.Object3D, g: HzGeo | null, shadow = true): boolean {
  if (!g) return false;
  if (g.lit) { const m = new THREE.Mesh(g.lit, litMat!); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); }
  if (g.glow) parent.add(new THREE.Mesh(g.glow, glowMat!));
  return true;
}

/** A single lit mesh of one part (unit parts World stretches: hand sleeve, claw rod); null without the GLB. */
export function hzUnit(parent: THREE.Object3D, name: string): THREE.Mesh | null {
  const g = geo(`unit|${name}`, (a) => a.add(name));
  if (!g?.lit) return null;
  const m = new THREE.Mesh(g.lit, litMat!);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Mirror matrix helper: T(...) with scale.x = -1 when `m` is set. */
const TM = (x: number, y: number, z: number, m: boolean, sx = 1, sy = 1, sz = 1) => T(x, y, z, 0, 0, 0, m ? -sx : sx, sy, sz);

/** Hazard groups, each null until hazards.glb is loaded (callers then build the procedural kit). */
export const HZ = {
  // ---- knife: post outside the belt at px (built for a +x post), unit arm to the hub, motor head; rotor per r
  knifeFrame: (h: number, px: number) => geo(`knife|${px.toFixed(2)}|${h}`, (a) => {
    const m = px < 0;
    a.add('hz_knife_post', TM(px, 0, 0, m)).add('hz_knife_arm', T(0, h + 0.42, 0, 0, 0, 0, px, 1, 1)).add('hz_knife_head', TM(0, h, 0, m));
  }),
  knifeRotor: (r: number) => geo(`knifeRotor|${r}`, (a) => { a.add('hz_knife_rotor', T(0, 0, 0, 0, 0, 0, r / 1.7, 1, r / 1.7)); }),

  // ---- hot plate: framed coil (built 3.4 x 3.5), control box on the front rail, sign post where the kit had it
  hotplate: (w: number, len: number) => geo(`hotplate|${w}|${len}`, (a) => {
    a.add('hz_hotplate_body', T(0, 0, 0, 0, 0, 0, w / 3.4, 1, len / 3.5));
    // control strip turned to run along the front rail inside the plate's footprint (knobs + flame icon face
    // the camera); it never sticks out sideways into the free lane
    a.add('hz_hotplate_ctrl', new THREE.Matrix4().makeTranslation(w / 2 - 0.95, 0, 0.27).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(0, 0, 1.75)));
    a.add('hz_signpost', T(w / 2 + 0.05, 0, 0.27));
  }),

  spoiled: () => geo('spoiled', (a) => { a.add('hz_signpost_s'); }),

  // ---- side press: column at side * (w / 2 + 0.85) (outside the belt edge it is flush to), built for side +1
  pressFrame: (w: number, side: number) => geo(`press|${w}|${side}`, (a) => {
    const cx = side * (w / 2 + 0.85);
    a.add('hz_press_frame', TM(cx, 0, 0, side < 0)).add('hz_press_lbl', T(cx, 7.13, 0.632));
  }),
  /** Ram group content (origin = ram origin): crushing head (built for w 3.8, 9-sliced to w), beam to the
   *  column, carriage. */
  pressRam: (w: number, side: number) => geo(`pressRam|${w}|${side}`, (a) => {
    const cx = side * (w / 2 + 0.85);
    a.add('hz_press_head', T(0, 0, 0), [1.9, 0.3, w / 2]).add('hz_press_beam', T(0, 0, 0, 0, 0, 0, cx, 1, 1)).add('hz_press_carriage', TM(cx, 0, 0, side < 0));
  }),

  // ---- hungry hands: diner counters (built for +x) + one sign board; glove per side
  handsStatic: (sides: number[]) => geo(`hands|${sides.join(',')}`, (a) => {
    for (const s of sides) a.add('hz_hands_counter', TM(s * 4.85, 0, 0, s < 0));
    a.add('hz_hands_sign', T(sides[0] * 4.85, 0, 0));
  }),
  glove: (s: number) => geo(`hzGlove|${s}`, (a) => { a.add('hz_hands_glove', TM(0, 0, 0, s < 0)); }),

  // ---- flambe: tray (built 3.2 x 3), one burner per spot, manifold + valve on +x, sign post on -x (as the kit)
  flambe: (w: number, len: number, spots: Array<[number, number]>) => geo(`flambe|${w}|${len}`, (a) => {
    a.add('hz_flambe_tray', T(0, 0, 0, 0, 0, 0, w / 3.2, 1, len / 3.0));
    for (const [x, z] of spots) a.add('hz_flambe_burner', T(x, 0, z));
    a.add('hz_flambe_pipe', T(w / 2 + 0.3, 0, 0, 0, 0, 0, 1, 1, len)).add('hz_flambe_valve', T(w / 2 + 0.3, 0, 0));
    a.add('hz_signpost', T(-w / 2 - 0.05, 0, 0.27));
  }),

  // ---- robot claw (H 6.6): fixed posts + sign board, lifting rail, carriage, head, fingers
  clawBase: () => geo('clawBase', (a) => { a.add('hz_claw_base'); }),
  clawTop: () => geo('clawTop', (a) => { a.add('hz_claw_top'); }),
  clawCarriage: () => geo('clawCarriage', (a) => { a.add('hz_claw_carriage'); }),
  clawHead: () => geo('clawHead', (a) => { a.add('hz_claw_head'); }),
  clawFingers: () => geo('clawFingers', (a) => { a.add('hz_claw_fingers'); }),
  /** TALL: one-sided jib on the +x post (open far end), lifts like clawTop. */
  clawJib: () => geo('clawJib', (a) => { a.add('hz_claw_jib'); }),
  /** TALL: press frame + telescopic extension pole below its column (one geometry: same draw calls as classic). */
  pressFrameTall: (w: number, side: number) => geo(`pressT|${w}|${side}`, (a) => {
    const cx = side * (w / 2 + 0.85);
    a.add('hz_press_frame', TM(cx, 0, 0, side < 0)).add('hz_press_lbl', T(cx, 7.13, 0.632));
    a.add('hz_mast_pole', T(cx, -12, 0, 0, 0, 0, 1.6, 12.4, 1.6));
  }),
  /** TALL: spatula post + extension pole below it (one geometry). */
  spatulaPostTall: () => geo('hzSpatPostT', (a) => { a.add('hz_spatula').add('hz_mast_pole', T(0, -14, -0.55, 0, 0, 0, 1.5, 14.2, 1.5)); }),
  /** TALL: both hands masts (unit height, x = ±4.6 for the given sides), scaled together by World. */
  handsMasts: (sides: number[]) => geo(`hzHandsMast|${sides.join(',')}`, (a) => { for (const s of sides) a.add('hz_mast_pole', T(s * 4.6, 0, 0, 0, 0, 0, 1.4, 1, 1.4)); }),
  /** TALL: laser posts + emitters with the sign mast on the OUTER post (outer = sign of the hazard's world x). */
  laserTall: (w: number, h: number, outer: number) => geo(`laserT|${w}|${h}|${outer}`, (a) => {
    const half = w / 2 + 0.25;
    for (const s of [-1, 1]) {
      a.add('hz_laser_base', TM(s * half, 0, 0, s < 0)).add('hz_laser_column', T(s * half, 0.22, 0, 0, 0, 0, 1, h - 0.5, 1));
      a.add('hz_laser_head', TM(s * half, h, 0, s < 0)).add('hz_laser_lbl', T(s * (half + 0.04), h - 0.135, 0.317));
    }
    a.add('hz_laser_mast', TM(outer * half, h, 0, outer < 0)).add('hz_board', T(outer * half, h + LASER_SIGN_DY, 0, 0, 0, 0, 2.1, 2.1, 1));
  }),

  // ---- laser: two posts (built for +x, lens toward the belt), emitters at h, sign mast + board over +x
  laser: (w: number, h: number) => geo(`laser|${w}|${h}`, (a) => {
    const half = w / 2 + 0.25;
    for (const s of [-1, 1]) {
      a.add('hz_laser_base', TM(s * half, 0, 0, s < 0)).add('hz_laser_column', T(s * half, 0.22, 0, 0, 0, 0, 1, h - 0.5, 1));
      a.add('hz_laser_head', TM(s * half, h, 0, s < 0)).add('hz_laser_lbl', T(s * (half + 0.04), h - 0.135, 0.317));
    }
    a.add('hz_laser_mast', T(half, h, 0)).add('hz_board', T(half, h + LASER_SIGN_DY, 0, 0, 0, 0, 2.1, 2.1, 1));
  }),

  // ---- spatula (side -1 build; the caller's mount mirrors it): post, pivot arm (hub + handle), blade group
  spatulaPost: () => geo('hzSpatPost', (a) => { a.add('hz_spatula'); }),
  spatulaArm: () => geo('hzSpatArm', (a) => { a.add('hz_spatula_hub', parts.get('hz_spatula_hub')?.rest).add('hz_spatula_handle', parts.get('hz_spatula_handle')?.rest); }),
  spatulaBlade: () => geo('hzSpatBlade', (a) => { a.add('hz_spatula_blade'); }),
  /** Pivot rest position (post space), blade origin (pivot space), tip (pivot space) and the blade's reach. */
  spatulaRig: () => {
    if (!HazardModels.ready) return null;
    const pos = (n: string) => new THREE.Vector3().setFromMatrixPosition(parts.get(n)?.rest ?? new THREE.Matrix4());
    const blade = pos('hz_spatula_blade');
    const bg = parts.get('hz_spatula_blade')?.lit;
    bg?.computeBoundingBox();
    const tip = pos('hz_spatula_tip');
    // everything from the shank start on hangs as low as the blade edge (World's contact test uses it)
    const reach = tip.x - (blade.x + (bg?.boundingBox?.min.x ?? 0));
    return { pivot: pos('hz_spatula_pivot'), blade, armLength: tip.x, bladeLength: reach };
  },
};

/** Claw gantry from the GLB (fixed posts + board; rail, poles and end blocks on the lift), with the same lift
 *  contract as PropsKitchen.gantry (posts = [], baseH = H, liftNow = 0); null without the GLB. */
export function hzClawGantry(out: PropHandles, g: THREE.Group, H: number): THREE.Group | null {
  const base = HZ.clawBase();
  if (!base) return null;
  hzAdd(g, base);
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = []; out.baseH = H; out.liftNow = 0;
  if (TALL && HZ.clawJib()) {
    // one-sided jib; baseH = H - 1.2 puts the rail at drawn top + 2.5 with World's lift rule (top + 1.3 - baseH)
    out.baseH = H - 1.2;
    hzAdd(lift, HZ.clawJib());
    return lift;
  }
  hzAdd(lift, HZ.clawTop());
  return lift;
}

/** Laser sign height above the beam (the kit used 1.65; the GLB emitter's beacon sits under it). */
export const LASER_SIGN_DY = 1.75;
