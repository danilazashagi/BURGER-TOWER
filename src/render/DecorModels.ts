// Blender-built kitchen environment sets (public/models/decor_<kitchen>.glb, art/blender/build_decor.py).
// Node contract (docs/ART_DIRECTION.md "Kitchen decor"): one node per decor set, named like the set in
// EnvKitchens (conv, convLite, ctrA..ctrC, ctrLite, wall, lamp, fridge, ...), each with up to two primitives:
// material `decor_<k>` (lit: atlas x vertex colour, roughness/metal map) and `decor_<k>_glow` (atlas, unlit).
// Geometry is meshopt-compressed + quantized; it is baked here into plain float geometry in the set's space.
// Classic is part of the boot load (Assets.loadAssets); the other kitchens load lazily (Environment).
// A missing/failed file resolves to null and the procedural kit sets stay in use.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { KitchenId } from '../config/content';

export interface DecorSetGeo { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }
export interface DecorAssets {
  sets: Map<string, DecorSetGeo>;
  /** Lit decor material (instanced use only: never put it on a plain Mesh). */
  lit: THREE.MeshStandardMaterial;
  /** Unlit glow material (atlas x vertex colour), instanced use only. */
  glow: THREE.MeshBasicMaterial;
}

const cache = new Map<KitchenId, Promise<DecorAssets | null>>();
const done = new Map<KitchenId, DecorAssets | null>();
const listeners: Array<(k: KitchenId) => void> = [];

/** Bakes the node's world transform (incl. dequantization) into float position/normal + plain colour/uv. */
function bake(mesh: THREE.Mesh): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'uv']) {
    const a = src.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const n = name === 'color' ? 3 : a.itemSize;
    const f = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) f[i * n + c] = a.getComponent(i, c); // denormalized
    g.setAttribute(name, new THREE.BufferAttribute(f, n));
  }
  if (src.index) g.setIndex(new THREE.BufferAttribute(src.index.array.slice(), 1));
  mesh.updateWorldMatrix(true, false);
  g.applyMatrix4(mesh.matrixWorld);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

async function load(k: KitchenId): Promise<DecorAssets | null> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('procedural')) return null;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  try {
    const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/decor_${k}.glb`);
    gltf.scene.updateMatrixWorld(true);
    const sets = new Map<string, DecorSetGeo>();
    let map: THREE.Texture | null = null, orm: THREE.Texture | null = null;
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // single-primitive nodes are the mesh itself; multi-primitive nodes are a group of meshes
      const setName = (m.parent && m.parent !== gltf.scene && !(m.parent as THREE.Mesh).isMesh && m.parent.name) ? m.parent.name : m.name;
      const mat = m.material as THREE.MeshStandardMaterial;
      const isGlow = mat.name.endsWith('_glow');
      if (!isGlow) { map ??= mat.map; orm ??= mat.roughnessMap ?? mat.metalnessMap; } else map ??= mat.emissiveMap;
      const e = sets.get(setName) ?? { lit: null, glow: null };
      e[isGlow ? 'glow' : 'lit'] = bake(m);
      sets.set(setName, e);
    });
    if (!map) throw new Error('no atlas');
    const atlas = map as THREE.Texture;
    atlas.anisotropy = 4;
    const lit = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 1, metalness: 1, roughnessMap: orm, metalnessMap: orm });
    lit.name = `decor_${k}`;
    const glow = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, toneMapped: false });
    glow.name = `decor_${k}_glow`;
    return { sets, lit, glow };
  } catch (e) {
    console.info(`decor_${k}.glb not available, the kitchen uses procedural decor:`, e instanceof Error ? e.message : e);
    return null;
  }
}

/** Starts (once) and returns the load of a kitchen's decor GLB. */
export function loadDecor(k: KitchenId): Promise<DecorAssets | null> {
  let p = cache.get(k);
  if (!p) {
    p = load(k).then((a) => { done.set(k, a); for (const f of listeners) f(k); return a; });
    cache.set(k, p);
  }
  return p;
}

/** The loaded assets (undefined while loading or never requested, null if unavailable). */
export function decorReady(k: KitchenId): DecorAssets | null | undefined {
  return done.get(k);
}

/** Called whenever a kitchen's decor load settles. */
export function onDecorLoaded(f: (k: KitchenId) => void): void {
  listeners.push(f);
}
