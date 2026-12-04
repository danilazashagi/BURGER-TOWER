// Order-pickup finish zone visuals (asset contract: docs/ART_DIRECTION.md "Finish pickup zone"):
// the pickup counter of the kitchen, the floor the people stand on, the worker + customers (skinned, clips
// idle/walk/receive/cheer/pay, w_idle/w_serve/w_present/w_wave) and the wrapped portions / gold coins.
// finish.glb + people.glb are used once they have loaded (Assets.loadFinishAssets, lazy); until then (or if
// they are missing) procedural placeholders with the same anchors, bone names (hand_R) and clip names.
// Local space: origin = floor at the counter's staff-side edge, belt end; +z = staff/belt side, -z = customers.
// Everything here is cached per session (counters per kitchen, character geometry per variant), so level
// loads add nothing: the counter of the kitchen is swapped in, the people are reused.

import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { KitchenId } from '../config/content';
import { FEEL } from '../config/feel';
import { F, Kit, kitMaterial, type Col } from './kit';
import { INSTANCED_DEPTH } from './geo';
import { signMesh, signTex } from './propKit';
import type { GltfLite } from './Assets';
import type { Materials } from './Materials';

const PI = Math.PI;
export const MAX_CUSTOMERS = 8;
const MAX_COINS = 40;

/** Anchors in finish-local space (see the file header). */
export interface FinishAnchors {
  handoff: THREE.Vector3;
  worker: THREE.Vector3;
  workerRotY: number;
  queue: THREE.Vector3[];
  queueRotY: number[];
  exit: THREE.Vector3;
  entry: THREE.Vector3;
}

// ---------------------------------------------------------------- palettes (ART_DIRECTION kitchen palettes)
interface CounterPal { body: Col; panel: Col; top: Col; trim: Col; accent: Col; floor: Col; floor2: Col; sign: string; word: string; neon?: Col; trimF: { r: number; m: number }; topF: { r: number; m: number } }
const PAL: Record<KitchenId, CounterPal> = {
  classic: { body: '#e8302a', panel: '#fff6e6', top: '#f2f2ee', trim: '#ffc928', accent: '#c9d3de', floor: '#efe3cc', floor2: '#d9c7a6', sign: '#e5322b', word: 'ORDER UP', trimF: F.paint, topF: F.steel },
  diner: { body: '#14b8a6', panel: '#f4f4f4', top: '#fbfbfb', trim: '#e21e3c', accent: '#eef2f6', floor: '#f4f4f4', floor2: '#24262b', sign: '#e21e3c', word: 'DINER', neon: '#ff4fa8', trimF: F.chrome, topF: F.gloss },
  premium: { body: '#5a3a24', panel: '#3a2618', top: '#1b1b1f', trim: '#c9a24a', accent: '#c9a24a', floor: '#3c2b20', floor2: '#2a1d15', sign: '#1b1b1f', word: 'PICK UP', trimF: F.brass, topF: F.gloss },
  factory: { body: '#5b6572', panel: '#3a404b', top: '#c9d3de', trim: '#ffcc1a', accent: '#ff6d00', floor: '#7d858f', floor2: '#5b6370', sign: '#2f6fd6', word: 'ORDER UP', trimF: F.paint, topF: F.steel },
  future: { body: '#f4f7fb', panel: '#dfe7f2', top: '#1d2550', trim: '#2ff3ff', accent: '#ff3fd2', floor: '#e8eef6', floor2: '#c9d6e8', sign: '#1d2550', word: 'PICK UP', neon: '#2ff3ff', trimF: F.gloss, topF: F.gloss },
};

/** Procedural counter + floor (placeholder for finish.glb `counter_<kitchen>`), anchors as named empties. */
function buildCounterKit(k: Kit, kid: KitchenId): void {
  const p = PAL[kid];
  const W = 12, Dp = 2.2, H = 1.25;
  // floor the people stand on (service side) + the worker's strip beside the belt end; a plinth down to the kitchen floor
  const check = (x: number, _y: number, z: number) => ((Math.floor(x / 1.2) + Math.floor(z / 1.2)) & 1 ? p.floor2 : p.floor);
  k.box(22.6, 0.08, 8.8, 0.3, -0.08, -4.4, { c: kid === 'diner' ? check : p.floor, ...F.paint, ao: 0 });
  k.box(22.6, 6.3, 8.8, 0.3, -6.38, -4.4, { c: p.panel, ...F.paint, ao: 0.4 });
  // the deck wings beside the belt end reach FEEL.finish.deckFront toward the player (conveyor cut-out |x| < 4.7)
  const df = FEEL.finish.deckFront;
  for (const [x0, x1] of [[-11, -4.7], [4.7, 11.6]]) {
    k.box(x1 - x0, 0.08, df, (x0 + x1) / 2, -0.08, df / 2, { c: p.floor, ...F.paint, ao: 0 });
    k.box(x1 - x0, 6.3, df, (x0 + x1) / 2, -6.38, df / 2, { c: p.panel, ...F.paint, ao: 0.4 });
  }
  // counter body, front/back panels, top slab with a nose trim
  k.rbox(W, H - 0.1, Dp, 0.08, 0, 0, -Dp / 2, { c: p.body, ...F.paint, ao: 0.3 }, 0, 0, 0, 2);
  for (const z of [0.02, -Dp - 0.02]) {
    for (let i = 0; i < 4; i++) k.rbox(2.4, 0.62, 0.05, 0.04, -4.2 + i * 2.8, 0.2, z, { c: p.panel, ...F.paint, ao: 0.1 });
    k.box(W + 0.04, 0.12, 0.06, 0, 0.0, z, { c: p.trim, ...p.trimF, ao: 0 });
  }
  k.rbox(W + 0.3, 0.12, Dp + 0.3, 0.05, 0, H - 0.12, -Dp / 2, { c: p.top, ...p.topF, ao: 0.05 });
  k.box(W + 0.34, 0.06, 0.08, 0, H - 0.1, 0.17, { c: p.trim, ...p.trimF, ao: 0, glow: !!p.neon && kid === 'future' });
  k.box(W + 0.34, 0.06, 0.08, 0, H - 0.1, -Dp - 0.17, { c: p.neon ?? p.trim, ...p.trimF, ao: 0, glow: !!p.neon });
  // the belt runs into a pass-through hatch under the top; the handoff tray sits on the top above it
  k.box(7.5, 0.5, 0.06, 0, 0.32, 0.05, { c: '#15171c', r: 0.9, ao: 0 });
  k.box(7.7, 0.08, 0.12, 0, 0.82, 0.08, { c: p.accent, ...F.chrome, ao: 0 });
  k.rbox(3.0, 0.05, 1.9, 0.03, 0, H, -0.95, { c: kid === 'premium' ? '#2a2a30' : '#e5322b', ...F.gloss, ao: 0 });
  // equipment: register (POS), bell, napkins, sauces, tray stack
  k.rbox(0.9, 0.5, 0.7, 0.06, 3.9, H, -1.2, { c: '#2b2f37', ...F.paint });
  k.box(0.8, 0.5, 0.06, 3.9, H + 0.55, -1.0, { c: kid === 'future' ? '#2ff3ff' : '#7fd1ff', glow: true }, -0.35);
  k.box(0.1, 0.55, 0.1, 3.9, H + 0.4, -1.15, { c: '#2b2f37', ...F.paint });
  k.cyl(0.2, 0.24, 0.12, -2.3, H, -1.3, { c: p.accent, ...F.chrome, ao: 0 }, 14);
  k.dome(0.17, -2.3, H + 0.12, -1.3, { c: '#ffd34a', ...F.brass }, 0.8, 12);
  k.rbox(0.5, 0.42, 0.3, 0.05, -3.6, H, -1.5, { c: p.accent, ...F.chrome, ao: 0 });
  k.box(0.42, 0.3, 0.2, -3.6, H + 0.2, -1.5, { c: '#ffffff', ...F.matte, ao: 0 });
  for (let i = 0; i < 2; i++) k.lathe([[0, 0], [0.11, 0], [0.12, 0.34], [0.05, 0.46], [0, 0.48]], -4.6 + i * 0.32, H, -1.1, { c: i ? '#ffc928' : '#e5322b', ...F.gloss }, 10);
  for (let i = 0; i < 4; i++) k.rbox(1.1, 0.05, 0.8, 0.02, 5.0, H + i * 0.06, -1.3, { c: i % 2 ? p.trim : p.body, ...F.paint, ao: 0 });
  // kitchen accents
  if (kid === 'diner') for (const x of [-5.6, 5.6]) k.bar(0.07, 1.1, x, 0.6, -Dp - 0.2, { c: '#eef2f6', ...F.chrome, ao: 0 }, 'y');
  if (kid === 'factory') k.box(W + 0.02, 0.24, 0.04, 0, 0.0, -Dp - 0.05, { c: (x) => ((Math.floor((x + 50) / 0.4) & 1) ? '#24262b' : '#ffcc1a'), ...F.paint, ao: 0 });
  if (kid === 'premium') k.box(W + 0.36, 0.05, Dp + 0.36, 0, H - 0.17, -Dp / 2, { c: '#c9a24a', ...F.brass, ao: 0 });
  // sign gantry on the service side (left of the burger so it never covers it)
  for (const x of [-5.7, -2.9]) k.bar(0.07, 4.2, x, H + 2.1, -Dp + 0.1, { c: p.accent, ...F.chrome, ao: 0 }, 'y');
}

function counterFallback(kid: KitchenId, mats: Materials): THREE.Group {
  const g = new THREE.Group();
  g.name = `counter_${kid}`;
  const k = new Kit();
  buildCounterKit(k, kid);
  const geo = k.build();
  if (geo.lit) { const m = new THREE.Mesh(geo.lit, mats.kit); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  if (geo.glow) g.add(new THREE.Mesh(geo.glow, mats.kitGlow));
  const sign = signMesh(signTex(PAL[kid].word, '🍔', PAL[kid].sign), 2.8, 1.4);
  sign.position.set(-4.3, 1.25 + 4.0, -2.2 + 0.16);
  g.add(sign);
  // anchors (named empties, same contract as finish.glb)
  const empty = (name: string, x: number, y: number, z: number, ry = 0) => {
    const o = new THREE.Object3D(); o.name = `counter_${kid}_${name}`; o.position.set(x, y, z); o.rotation.y = ry; g.add(o);
  };
  empty('handoff', 0, 1.25, -0.95);
  empty('worker', -4.75, 0, 1.0, PI);
  // the same single-file queue as finish.glb: front nearest the handoff, curving away to the right
  const Q: Array<[number, number]> = [[1.75, -3.05], [2.55, -4.3], [3.6, -5.35], [4.9, -6.1], [6.3, -6.55], [7.75, -6.8], [9.2, -6.9], [10.6, -6.95]];
  Q.forEach(([x, z], i) => { const [px, pz] = i ? Q[i - 1] : [0, -0.95]; empty(`queue_${i}`, x, 0, z, i ? Math.atan2(px - x, pz - z) : 0); });
  empty('exit', -9.8, 0, -2.9, -PI / 2);
  return g;
}

// ---------------------------------------------------------------- characters
/** Bone names of the placeholder rig (people.glb brings its own; clips address bones by name). */
const B = { hips: 'hips', spine: 'spine', head: 'head', armL: 'arm_L', armR: 'arm_R', hand: 'hand_R', legL: 'leg_L', legR: 'leg_R' } as const;
const BONES = [B.hips, B.spine, B.head, B.armL, B.armR, B.hand, B.legL, B.legR] as const;

interface Look { skin: Col; shirt: Col; pants: Col; shoes: Col; hair: Col; hat?: 'cap' | 'paper' | 'toque' | 'hard' | 'visor' | 'beanie' | 'bun'; hatC?: Col; apron?: Col; scale?: number; wide?: number }
const CUSTOMERS: Look[] = [
  { skin: '#f2c6a0', shirt: '#3a7bd5', pants: '#2b2f3a', shoes: '#f4f4f4', hair: '#3b2416' },
  { skin: '#8d5a3b', shirt: '#ff8a3a', pants: '#3a4a6a', shoes: '#24262b', hair: '#1a1210', hat: 'beanie', hatC: '#2fb36b' },
  { skin: '#f6d2b8', shirt: '#e84a8a', pants: '#f4f4f4', shoes: '#e84a8a', hair: '#e8b04a', hat: 'bun', wide: 0.92 },
  { skin: '#c68a5e', shirt: '#45c46a', pants: '#2b2f3a', shoes: '#7a4a2a', hair: '#2a1a12', wide: 1.18 },
  { skin: '#5a3a28', shirt: '#ffd23f', pants: '#24262b', shoes: '#f4f4f4', hair: '#120c0a', hat: 'cap', hatC: '#2f6fd6' },
  { skin: '#f2c6a0', shirt: '#8e5bd6', pants: '#4a5468', shoes: '#24262b', hair: '#c2442a', scale: 0.78 },
  { skin: '#e0a882', shirt: '#2ec4d6', pants: '#6a4a2a', shoes: '#24262b', hair: '#8a8a90', wide: 1.08 },
  { skin: '#a86a44', shirt: '#ffffff', pants: '#d6453a', shoes: '#24262b', hair: '#1a1210', hat: 'cap', hatC: '#e5322b', scale: 0.82 },
];
const WORKERS: Record<KitchenId, Look> = {
  classic: { skin: '#f2c6a0', shirt: '#e5322b', pants: '#2b2f3a', shoes: '#24262b', hair: '#3b2416', hat: 'cap', hatC: '#e5322b', apron: '#ffc928' },
  diner: { skin: '#c68a5e', shirt: '#14b8a6', pants: '#24262b', shoes: '#24262b', hair: '#1a1210', hat: 'paper', hatC: '#ffffff', apron: '#e21e3c' },
  premium: { skin: '#f6d2b8', shirt: '#ffffff', pants: '#24262b', shoes: '#24262b', hair: '#3b2416', hat: 'toque', hatC: '#ffffff', apron: '#1b1b1f' },
  factory: { skin: '#8d5a3b', shirt: '#2f6fd6', pants: '#2f6fd6', shoes: '#3a2a1a', hair: '#1a1210', hat: 'hard', hatC: '#ffcc1a', apron: '#2f6fd6' },
  future: { skin: '#e0a882', shirt: '#f4f7fb', pants: '#f4f7fb', shoes: '#c9d6e8', hair: '#2a1a12', hat: 'visor', hatC: '#2ff3ff' },
};

/** Skinned toy figure (≈ 2.4 u, facing +z) built from kit parts, each rigidly bound to one bone. */
function figureGeometry(l: Look): THREE.BufferGeometry {
  const w = l.wide ?? 1;
  const parts: Array<[number, (k: Kit) => void]> = [
    [BONES.indexOf(B.legL), (k) => leg(k, -0.21 * w, l)],
    [BONES.indexOf(B.legR), (k) => leg(k, 0.21 * w, l)],
    [BONES.indexOf(B.spine), (k) => {
      k.rbox(0.92 * w, 0.84, 0.62, 0.24, 0, 0.94, 0, { c: l.shirt, ...F.matte }, 0, 0, 0, 3);
      k.rbox(0.82 * w, 0.2, 0.56, 0.08, 0, 0.92, 0, { c: l.pants, ...F.matte, ao: 0 }, 0, 0, 0, 2);
      if (l.apron) k.rbox(0.66 * w, 0.78, 0.06, 0.03, 0, 0.84, 0.32, { c: l.apron, ...F.paint, ao: 0.1 });
      k.cyl(0.14, 0.16, 0.14, 0, 1.76, 0, { c: l.skin, ...F.matte, ao: 0 }, 10);
    }],
    [BONES.indexOf(B.head), (k) => head(k, l)],
    [BONES.indexOf(B.armL), (k) => arm(k, -1, w, l)],
    [BONES.indexOf(B.armR), (k) => arm(k, 1, w, l)],
  ];
  const geos: THREE.BufferGeometry[] = [];
  for (const [bone, fn] of parts) {
    const k = new Kit();
    fn(k);
    const g = k.build().lit!;
    const n = g.getAttribute('position').count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geos.push(g);
  }
  const out = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  const s = l.scale ?? 1;
  if (s !== 1) out.scale(s, s, s);
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
function leg(k: Kit, x: number, l: Look): void {
  k.rbox(0.32, 0.92, 0.36, 0.12, x, 0.1, 0, { c: l.pants, ...F.matte }, 0, 0, 0, 2);
  k.rbox(0.36, 0.18, 0.52, 0.08, x, 0, 0.06, { c: l.shoes, ...F.rubber, ao: 0.1 }, 0, 0, 0, 2);
}
function arm(k: Kit, s: number, w: number, l: Look): void {
  const x = s * (0.5 * w + 0.08);
  k.cyl(0.13, 0.15, 0.36, x, 1.4, 0, { c: l.shirt, ...F.matte, ao: 0 }, 10);
  k.cyl(0.11, 0.12, 0.46, x, 1.0, 0, { c: l.skin, ...F.matte, ao: 0 }, 10);
  k.sphere(0.15, x, 0.96, 0.02, { c: l.hat === 'visor' ? '#ffffff' : l.skin, ...F.matte, ao: 0 }, 1, 1, 1, 10, 8);
  k.sphere(0.17, x, 1.72, 0, { c: l.shirt, ...F.matte, ao: 0 }, 1, 1, 1, 10, 8);
}
function head(k: Kit, l: Look): void {
  const y = 2.07;
  k.sphere(0.4, 0, y, 0, { c: l.skin, ...F.matte, ao: 0.15 }, 1, 1.02, 0.96, 18, 12);
  for (const s of [-1, 1]) {
    k.sphere(0.055, s * 0.14, y + 0.04, 0.37, { c: '#1d1f26', ...F.gloss, ao: 0 }, 1, 1.3, 0.6, 8, 6);
    k.sphere(0.07, s * 0.23, y - 0.08, 0.33, { c: '#ff8a7a', ...F.matte, ao: 0 }, 1, 0.7, 0.4, 8, 6);
    k.sphere(0.08, s * 0.4, y, 0, { c: l.skin, ...F.matte, ao: 0 }, 0.6, 1, 1, 8, 6);
  }
  k.torus(0.1, 0.025, 0, y - 0.13, 0.36, { c: '#7a2a20', ...F.matte, ao: 0 }, 0.25, 0, 0, 10, 4, PI);
  // hair cap (back + top), then the hat
  k.sphere(0.42, 0, y + 0.05, -0.04, { c: l.hair, ...F.matte, ao: 0 }, 1, 0.95, 0.95, 16, 10);
  const hc = l.hatC ?? l.hair;
  switch (l.hat) {
    case 'cap': k.dome(0.43, 0, y + 0.16, 0, { c: hc, ...F.paint, ao: 0 }, 0.75); k.rbox(0.62, 0.05, 0.4, 0.02, 0, y + 0.15, 0.42, { c: hc, ...F.paint, ao: 0 }); break;
    case 'beanie': k.dome(0.45, 0, y + 0.12, 0, { c: hc, ...F.matte, ao: 0 }, 0.95); k.sphere(0.12, 0, y + 0.58, 0, { c: '#ffffff', ...F.matte, ao: 0 }); break;
    case 'bun': k.sphere(0.2, 0, y + 0.45, -0.12, { c: l.hair, ...F.matte, ao: 0 }); break;
    case 'paper': k.rbox(0.86, 0.3, 0.5, 0.04, 0, y + 0.22, 0, { c: hc, ...F.matte, ao: 0.1 }); k.box(0.88, 0.07, 0.52, 0, y + 0.26, 0, { c: '#e21e3c', ...F.matte, ao: 0 }); break;
    case 'toque': k.cyl(0.38, 0.4, 0.3, 0, y + 0.22, 0, { c: hc, ...F.matte, ao: 0.1 }, 16); k.sphere(0.46, 0, y + 0.68, 0, { c: hc, ...F.matte, ao: 0.1 }, 1, 0.6, 1, 16, 10); k.torus(0.4, 0.03, 0, y + 0.24, 0, { c: '#c9a24a', ...F.brass, ao: 0 }, PI / 2, 0, 0, 20, 4); break;
    case 'hard': k.dome(0.47, 0, y + 0.14, 0, { c: hc, ...F.gloss, ao: 0 }, 0.82); k.cyl(0.56, 0.56, 0.04, 0, y + 0.13, 0.04, { c: hc, ...F.gloss, ao: 0 }, 18); break;
    case 'visor': k.rbox(0.74, 0.2, 0.2, 0.08, 0, y - 0.02, 0.3, { c: hc, ...F.glass, ao: 0 }); k.dome(0.43, 0, y + 0.14, 0, { c: '#f4f7fb', ...F.gloss, ao: 0 }, 0.7); break;
    default: break;
  }
}

/** Placeholder clips addressing the placeholder bones (people.glb carries its own with the same names). */
function placeholderClips(): THREE.AnimationClip[] {
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const rot = (bone: string, times: number[], eul: Array<[number, number, number]>) => {
    const v: number[] = [];
    for (const [x, y, z] of eul) { q.setFromEuler(e.set(x, y, z)); v.push(q.x, q.y, q.z, q.w); }
    return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, v);
  };
  const hipY = (times: number[], ys: number[]) => new THREE.VectorKeyframeTrack(`${B.hips}.position`, times, ys.flatMap((y) => [0, y, 0]));
  const HY = 0; // hips bone rest y (bind pose at the origin, see rig())
  return [
    new THREE.AnimationClip('idle', 2, [
      rot(B.spine, [0, 0.5, 1, 1.5, 2], [[0, 0, 0], [0.02, 0, 0.04], [0, 0, 0], [0.02, 0, -0.04], [0, 0, 0]]),
      rot(B.head, [0, 1, 2], [[0, -0.1, 0], [0.05, 0.12, 0], [0, -0.1, 0]]),
      hipY([0, 0.5, 1, 1.5, 2], [HY, HY + 0.02, HY, HY + 0.02, HY]),
    ]),
    new THREE.AnimationClip('walk', 0.6, [
      rot(B.legL, [0, 0.3, 0.6], [[-0.55, 0, 0], [0.55, 0, 0], [-0.55, 0, 0]]),
      rot(B.legR, [0, 0.3, 0.6], [[0.55, 0, 0], [-0.55, 0, 0], [0.55, 0, 0]]),
      rot(B.armL, [0, 0.3, 0.6], [[0.45, 0, 0.08], [-0.45, 0, 0.08], [0.45, 0, 0.08]]),
      rot(B.armR, [0, 0.3, 0.6], [[-0.45, 0, -0.08], [0.45, 0, -0.08], [-0.45, 0, -0.08]]),
      hipY([0, 0.15, 0.3, 0.45, 0.6], [HY, HY + 0.07, HY, HY + 0.07, HY]),
    ]),
    new THREE.AnimationClip('receive', 0.6, [
      rot(B.armL, [0, 0.25, 0.6], [[0, 0, 0], [-1.35, 0, -0.25], [-1.2, 0, -0.2]]),
      rot(B.armR, [0, 0.25, 0.6], [[0, 0, 0], [-1.35, 0, 0.25], [-1.2, 0, 0.2]]),
      rot(B.spine, [0, 0.25, 0.6], [[0, 0, 0], [0.12, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('cheer', 1.0, [
      hipY([0, 0.15, 0.38, 0.6, 0.72, 1.0], [HY, HY - 0.1, HY + 0.42, HY, HY - 0.05, HY]),
      rot(B.armL, [0, 0.2, 0.5, 0.8, 1.0], [[0, 0, 0], [0, 0, -2.7], [0, 0, -2.3], [0, 0, -2.7], [0, 0, -2.4]]),
      rot(B.armR, [0, 0.2, 0.5, 0.8, 1.0], [[-1.2, 0, 0.2], [-2.6, 0, 0.5], [-2.2, 0, 0.4], [-2.6, 0, 0.5], [-2.3, 0, 0.4]]),
      rot(B.legL, [0, 0.38, 0.6], [[0, 0, 0], [0.4, 0, 0], [0, 0, 0]]),
      rot(B.head, [0, 0.4, 1.0], [[0, 0, 0], [-0.25, 0, 0], [-0.1, 0, 0]]),
    ]),
    new THREE.AnimationClip('pay', 0.6, [
      rot(B.armL, [0, 0.2, 0.42, 0.6], [[0, 0, 0], [-1.5, 0, -0.35], [-1.5, 0, -0.35], [-0.3, 0, 0]]),
      rot(B.armR, [0, 0.6], [[-0.9, 0, 0.1], [-0.9, 0, 0.1]]),
      rot(B.spine, [0, 0.25, 0.6], [[0, 0, 0], [0.15, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('w_idle', 2, [
      rot(B.spine, [0, 1, 2], [[0, 0, 0.03], [0.03, 0, -0.03], [0, 0, 0.03]]),
      hipY([0, 1, 2], [HY, HY + 0.02, HY]),
    ]),
    new THREE.AnimationClip('w_serve', 0.6, [
      rot(B.armR, [0, 0.22, 0.6], [[0, 0, 0], [-1.55, 0, 0.3], [-0.2, 0, 0]]),
      rot(B.spine, [0, 0.22, 0.6], [[0, 0, 0], [0.22, -0.25, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('w_present', 0.8, [
      rot(B.armL, [0, 0.25, 0.6, 0.8], [[0, 0, 0], [-0.9, 0, -1.2], [-0.9, 0, -1.2], [-0.3, 0, -0.3]]),
      rot(B.armR, [0, 0.25, 0.6, 0.8], [[0, 0, 0], [-0.9, 0, 1.2], [-0.9, 0, 1.2], [-0.3, 0, 0.3]]),
      rot(B.spine, [0, 0.25, 0.8], [[0, 0, 0], [-0.1, 0, 0], [0, 0, 0]]),
    ]),
    new THREE.AnimationClip('w_wave', 1.0, [
      rot(B.armR, [0, 0.25, 0.5, 0.75, 1.0], [[0, 0, 2.5], [0, 0, 2.9], [0, 0, 2.5], [0, 0, 2.9], [0, 0, 2.5]]),
      rot(B.spine, [0, 0.5, 1], [[0, 0, -0.04], [0, 0, 0.04], [0, 0, -0.04]]),
    ]),
  ];
}

/** One skinned character with its clips. `play()` crossfades; one-shots clamp on their last frame. */
export class Actor {
  readonly mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private cur: THREE.AnimationAction | null = null;
  curName = '';
  /** Hand attach point (portion/coin), or null. */
  readonly hand: THREE.Object3D | null;
  /** u/s the walk clip covers at timeScale 1 (root speed / this = walk timeScale, so the feet don't slide). */
  walkRef: number = FEEL.finish.walkClipSpeed;

  constructor(readonly root: THREE.Object3D, clips: THREE.AnimationClip[], readonly glb: boolean) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const c of clips) {
      const name = c.name.includes('|') ? c.name.slice(c.name.lastIndexOf('|') + 1) : c.name;
      if (!this.actions.has(name)) this.actions.set(name, this.mixer.clipAction(c));
    }
    this.hand = root.getObjectByName('hand_R') ?? null;
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
  }

  has(name: string): boolean { return this.actions.has(name); }

  /** Duration of a clip (0 if missing). */
  duration(name: string): number { return this.actions.get(name)?.getClip().duration ?? 0; }

  play(name: string, once = false, fade = 0.15, timeScale = 1): void {
    const a = this.actions.get(name) ?? this.actions.get(name.startsWith('w_') ? 'w_idle' : 'idle');
    if (!a) return;
    if (a === this.cur && !once) { a.timeScale = timeScale; return; }
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.timeScale = timeScale;
    a.enabled = true;
    a.setEffectiveWeight(1);
    if (this.cur && this.cur !== a && fade > 0) { a.play(); this.cur.crossFadeTo(a, fade, false); }
    else { if (this.cur && this.cur !== a) this.cur.stop(); a.play(); }
    this.cur = a;
    this.curName = name;
  }

  setTimeScale(s: number): void { if (this.cur) this.cur.timeScale = s; }
}

// ---------------------------------------------------------------- props: portions + coins (instanced)
function trayKit(k: Kit): void {
  k.rbox(0.9, 0.05, 0.64, 0.03, 0, 0, 0, { c: '#e5322b', ...F.gloss, ao: 0 });
  k.box(0.8, 0.01, 0.54, 0, 0.05, 0, { c: '#fff6e0', ...F.matte, ao: 0 });
}

function portionKit(k: Kit): void {
  // a burger wrapped in branded paper: squat drum, twisted top fold, red band with a yellow badge
  k.lathe([[0, 0], [0.33, 0], [0.37, 0.05], [0.38, 0.3], [0.33, 0.4], [0.18, 0.46], [0, 0.48]], 0, 0, 0, { c: '#f7f1e3', ...F.matte, ao: 0.2 }, 18);
  k.cyl(0.385, 0.385, 0.12, 0, 0.12, 0, { c: '#e5322b', ...F.paint, ao: 0 }, 18, 0, 0, 0, true);
  k.sphere(0.12, 0, 0.18, 0.37, { c: '#ffc928', ...F.gloss, ao: 0 }, 1, 1, 0.3, 10, 6);
  k.rbox(0.34, 0.08, 0.12, 0.03, 0, 0.44, 0, { c: '#efe6d2', ...F.matte, ao: 0 }, 0, 0.6);
}
function coinKit(k: Kit): void {
  k.cyl(0.2, 0.2, 0.05, 0, -0.025, 0, { c: '#ffcf1f', ...F.brass, ao: 0 }, 18, PI / 2);
  k.cyl(0.14, 0.14, 0.06, 0, -0.03, 0, { c: '#ffe066', ...F.brass, ao: 0 }, 14, PI / 2);
}

interface InstProp { meshes: THREE.InstancedMesh[] }
function instProp(geos: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }>, cap: number, parent: THREE.Object3D): InstProp {
  const meshes = geos.map(({ geo, mat }) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
    m.customDepthMaterial = INSTANCED_DEPTH;
    parent.add(m);
    return m;
  });
  return { meshes };
}

/** Meshes under a GLB prop root as (geometry baked to the root's space, own material clone for instancing). */
function glbPropParts(root: THREE.Object3D): Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> {
  const out: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    for (const name of ['position', 'normal']) {
      const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
      if (!a || a.array instanceof Float32Array) continue;
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
    }
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    out.push({ geo: g, mat: (Array.isArray(m.material) ? m.material[0] : m.material).clone() });
  });
  return out;
}

// ---------------------------------------------------------------- the zone
export class FinishProps {
  /** Finish-local space; Game places it at the belt end (y = -belt top). */
  readonly group = new THREE.Group();
  readonly anchors: FinishAnchors = {
    handoff: new THREE.Vector3(), worker: new THREE.Vector3(), workerRotY: PI, queue: [], queueRotY: [], exit: new THREE.Vector3(), entry: new THREE.Vector3(),
  };
  /** Belt top in counter space (contract: ≈ 0.62). */
  readonly beltTop = FEEL.finish.beltTop;
  customers: Actor[] = [];
  worker: Actor | null = null;
  portions!: InstProp;
  coins!: InstProp;
  /** True once people.glb / finish.glb models are in use. */
  glbPeople = false;
  glbFinish = false;
  private counters = new Map<KitchenId, THREE.Object3D>();
  private workers = new Map<KitchenId, Actor>();
  private counter: THREE.Object3D | null = null;
  private kitchen: KitchenId = 'classic';
  private charMat = kitMaterial();
  private propMat = kitMaterial();
  private finishGlb: GltfLite | null = null;
  private peopleGlb: GltfLite | null = null;
  private clips: THREE.AnimationClip[] = placeholderClips();
  private propRoot = new THREE.Group();

  constructor(private mats: Materials) {
    this.charMat.name = 'finishPeople';
    this.group.add(this.propRoot);
    this.buildProps();
    this.buildCustomers();
  }

  /** Counter (+ worker) of a kitchen; anchors re-read from its empties. */
  build(kitchen: KitchenId): void {
    this.kitchen = kitchen;
    if (this.counter) this.group.remove(this.counter);
    let c = this.counters.get(kitchen);
    if (!c) {
      const src = this.finishGlb?.scene.getObjectByName(`counter_${kitchen}`);
      c = src ? src.clone(true) : counterFallback(kitchen, this.mats);
      c.position.set(0, 0, 0);
      c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.counters.set(kitchen, c);
    }
    this.counter = c;
    this.group.add(c);
    this.readAnchors(c);
    this.placeTray();
    if (this.worker) this.group.remove(this.worker.root);
    this.worker = this.workerFor(kitchen);
    this.group.add(this.worker.root);
  }

  /** Swaps in the GLB models that have loaded (call between runs). Returns true if anything changed. */
  applyGlb(finish: GltfLite | null, people: GltfLite | null): boolean {
    let changed = false;
    if (finish && !this.glbFinish) {
      this.finishGlb = finish;
      this.glbFinish = true;
      this.counters.clear(); // procedural counters are dropped (their geometry is per-session cached kit; tiny)
      this.buildProps();
      changed = true;
    }
    if (people && !this.glbPeople && people.scene.getObjectByName('customer_a')) {
      this.peopleGlb = people;
      this.glbPeople = true;
      // GLTFLoader may suffix duplicate node names; the clips are written against the plain bone names
      for (const c of people.animations) for (const t of c.tracks) {
        const dot = t.name.indexOf('.');
        if (dot > 0) t.name = t.name.slice(0, dot).replace(/_\d+$/, '') + t.name.slice(dot);
      }
      this.clips = people.animations;
      this.targetNames = null;
      for (const a of this.customers) this.group.remove(a.root);
      for (const w of this.workers.values()) this.group.remove(w.root);
      this.workers.clear();
      this.worker = null;
      this.buildCustomers();
      changed = true;
    }
    if (changed) this.build(this.kitchen);
    return changed;
  }

  private readAnchors(root: THREE.Object3D): void {
    const A = this.anchors;
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const local = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
    const rotY = (o: THREE.Object3D) => {
      const q = new THREE.Quaternion();
      o.getWorldQuaternion(q);
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      return Math.atan2(f.x, f.z);
    };
    const find = (suffix: string) => {
      let hit: THREE.Object3D | null = null;
      root.traverse((o) => { if (!hit && o.name.endsWith(suffix)) hit = o; });
      return hit as THREE.Object3D | null;
    };
    const h = find('_handoff'); if (h) local(h, A.handoff); else A.handoff.set(0, 1.25, -0.95);
    const w = find('_worker');
    if (w) { local(w, A.worker); A.workerRotY = rotY(w); } else { A.worker.set(4.75, 0, 1.0); A.workerRotY = PI; }
    A.queue.length = 0; A.queueRotY.length = 0;
    for (let i = 0; i < MAX_CUSTOMERS; i++) {
      const q = find(`_queue_${i}`);
      if (!q) break;
      A.queue.push(local(q, new THREE.Vector3()));
      A.queueRotY.push(rotY(q));
    }
    if (!A.queue.length) {
      for (let i = 0; i < MAX_CUSTOMERS; i++) { A.queue.push(new THREE.Vector3((i - 3.5) * 1.1, 0, -3.4 - (i % 2) * 1.2)); A.queueRotY.push(0); }
    }
    while (A.queue.length < MAX_CUSTOMERS) { // fewer empties than customers: extend the tail
      const n = A.queue.length, a = A.queue[n - 1], b = A.queue[Math.max(0, n - 2)];
      A.queue.push(a.clone().add(a.clone().sub(b).setLength(1.2)));
      A.queueRotY.push(A.queueRotY[n - 1]);
    }
    const x = find('_exit'); if (x) local(x, A.exit); else A.exit.set(-9.8, 0, -2.9);
    // newcomers join at the tail: one slot spacing beyond the last slot, along the line
    const n = A.queue.length, qa = A.queue[n - 1], qb = A.queue[n - 2];
    A.entry.copy(qa).sub(qb).setLength(1.6).add(qa);
  }

  private buildProps(): void {
    for (const p of [this.portions, this.coins]) if (p) for (const m of p.meshes) { m.removeFromParent(); m.dispose(); }
    const glb = this.finishGlb?.scene;
    const pr = glb?.getObjectByName('prop_portion');
    const co = glb?.getObjectByName('prop_coin');
    const fromKit = (fn: (k: Kit) => void) => { const k = new Kit(); fn(k); return [{ geo: k.build().lit!, mat: this.propMat as THREE.Material }]; };
    this.portions = instProp(pr ? glbPropParts(pr) : fromKit(portionKit), MAX_CUSTOMERS, this.propRoot);
    this.coins = instProp(co ? glbPropParts(co) : fromKit(coinKit), MAX_COINS, this.propRoot);
    // the serving tray the portions plop onto (one plain mesh; its top sits at the FEEL.finish.tray point)
    if (this.tray) { this.tray.removeFromParent(); this.tray.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); }); }
    const tr = glb?.getObjectByName('prop_tray');
    const tray = new THREE.Group();
    for (const part of tr ? glbPropParts(tr) : fromKit(trayKit)) {
      const m = new THREE.Mesh(part.geo, part.mat);
      m.castShadow = true; m.receiveShadow = true;
      tray.add(m);
    }
    tray.scale.setScalar(1.25);
    this.tray = tray;
    this.propRoot.add(tray);
    this.placeTray();
  }

  private tray: THREE.Object3D | null = null;
  /** Puts the serving tray under the portions' tray point (FEEL.finish.tray, relative to the hand-off). */
  private placeTray(): void {
    if (!this.tray) return;
    const T = FEEL.finish.tray, h = this.anchors.handoff;
    let top = 0;
    for (const o of this.tray.children) {
      const g = (o as THREE.Mesh).geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      top = Math.max(top, g.boundingBox!.max.y);
    }
    this.tray.position.set(h.x + T[0], h.y + T[1] - top * this.tray.scale.y, h.z + T[2]);
  }

  private character(name: string, look: Look): Actor {
    const src = this.peopleGlb?.scene.getObjectByName(name);
    if (src) {
      const root = cloneSkinned(src);
      root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
      // GLTFLoader makes node names unique (hips, hips_1, hips_2 ...); the clips target the plain contract names
      const targets = this.trackTargets();
      root.traverse((o) => {
        if (!(o as THREE.Bone).isBone) return;
        const base = o.name.replace(/_\d+$/, '');
        if (base !== o.name && targets.has(base)) o.name = base;
      });
      const a = new Actor(root, this.clips, true);
      // contract: the walk clip covers scene.userData.walkSpeed u/s at the wrapper scale 1
      const ws = Number(this.peopleGlb?.scene.userData.walkSpeed);
      if (ws > 0) a.walkRef = ws * src.scale.y;
      return a;
    }
    return new Actor(this.rig(look), this.clips, false);
  }

  private targetNames: Set<string> | null = null;
  private trackTargets(): Set<string> {
    if (!this.targetNames) {
      this.targetNames = new Set();
      for (const c of this.clips) for (const t of c.tracks) this.targetNames.add(THREE.PropertyBinding.parseTrackName(t.name).nodeName);
    }
    return this.targetNames;
  }

  /** Placeholder rig: SkinnedMesh with the B bones, facing +z, feet at y = 0. */
  private rig(look: Look): THREE.Object3D {
    const root = new THREE.Group();
    const s = look.scale ?? 1;
    const bones = new Map<string, THREE.Bone>();
    const mk = (name: string, parent: THREE.Object3D | null, x: number, y: number, z: number) => {
      const b = new THREE.Bone(); b.name = name; b.position.set(x * s, y * s, z * s); (parent ?? root).add(b); bones.set(name, b); return b;
    };
    const w = look.wide ?? 1;
    const hips = mk(B.hips, null, 0, 0, 0);
    const spine = mk(B.spine, hips, 0, 1.0, 0);
    // bone pivots in figure space: legs at the hip joint, arms at the shoulders, head at the neck
    const head = new THREE.Bone(); head.name = B.head; head.position.set(0, 0.82 * s, 0); spine.add(head); bones.set(B.head, head);
    const armL = new THREE.Bone(); armL.name = B.armL; armL.position.set(-(0.5 * w + 0.08) * s, 0.72 * s, 0); spine.add(armL); bones.set(B.armL, armL);
    const armR = new THREE.Bone(); armR.name = B.armR; armR.position.set((0.5 * w + 0.08) * s, 0.72 * s, 0); spine.add(armR); bones.set(B.armR, armR);
    const hand = new THREE.Bone(); hand.name = B.hand; hand.position.set(0, -0.82 * s, 0.05 * s); armR.add(hand); bones.set(B.hand, hand);
    const legL = new THREE.Bone(); legL.name = B.legL; legL.position.set(-0.21 * w * s, 1.02 * s, 0); hips.add(legL); bones.set(B.legL, legL);
    const legR = new THREE.Bone(); legR.name = B.legR; legR.position.set(0.21 * w * s, 1.02 * s, 0); hips.add(legR); bones.set(B.legR, legR);
    const key = JSON.stringify(look);
    let geo = geoCache.get(key);
    if (!geo) { geo = figureGeometry(look); geoCache.set(key, geo); }
    const mesh = new THREE.SkinnedMesh(geo, this.charMat);
    mesh.add(hips);
    root.add(mesh);
    root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(BONES.map((n) => bones.get(n)!)));
    return root;
  }

  private buildCustomers(): void {
    this.customers = [];
    const ids = 'abcdefgh';
    for (let i = 0; i < MAX_CUSTOMERS; i++) {
      const a = this.character(`customer_${ids[i]}`, CUSTOMERS[i]);
      a.root.visible = false;
      this.customers.push(a);
      this.group.add(a.root);
    }
  }

  private workerFor(k: KitchenId): Actor {
    let w = this.workers.get(k);
    if (!w) { w = this.character(`worker_${k}`, WORKERS[k]); this.workers.set(k, w); }
    return w;
  }

  /** Every mesh of the zone incl. hidden people/props (GPU warm-up). */
  allMeshes(out: THREE.Object3D[]): void {
    this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o); });
  }
}

const geoCache = new Map<string, THREE.BufferGeometry>();
