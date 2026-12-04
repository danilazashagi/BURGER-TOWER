// Preloads the Blender-built runtime models (public/models/*.glb, see art/blender/build_food.py).
// Meshes are meshopt-compressed and quantized; geometries are de-quantized here into plain
// local-space float geometry so the rest of the renderer can use them like procedural ones.
// If loading fails, `Assets.food` stays null and callers fall back to procedural art.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { VARIANTS, type Variant } from '../config/ingredients';
import { loadDecor } from './DecorModels';
import { loadStationModels } from './StationModels';
import { loadHazardModels } from './HazardModels';

export interface FoodAssets {
  geometries: Record<Variant, THREE.BufferGeometry>;
  /** One textured material for all food (atlas: baseColor + roughness + normal). */
  material: THREE.MeshStandardMaterial;
  plate: THREE.BufferGeometry;
  /** Any other meshes in food.glb (future variants), by node name, already de-quantized. */
  extras: Map<string, THREE.BufferGeometry>;
}

export const Assets: { food: FoodAssets | null; empire: THREE.Object3D | null } = { food: null, empire: null };

const FLOAT_ATTRS = ['position', 'normal', 'tangent'];

/** Copies a mesh's geometry with its world transform baked in and float positions/normals/tangents. */
function bakeGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const g = mesh.geometry.clone();
  for (const name of FLOAT_ATTRS) {
    const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!a || a.array instanceof Float32Array) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
  }
  mesh.updateWorldMatrix(true, false);
  g.applyMatrix4(mesh.matrixWorld);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

async function loadFood(loader: GLTFLoader, url: string, onProgress: (f: number) => void): Promise<FoodAssets> {
  const gltf = await loader.loadAsync(url, (e) => e.total && onProgress(e.loaded / e.total));
  const byName = new Map<string, THREE.Mesh>();
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) byName.set(o.name, o as THREE.Mesh); });
  const geometries = {} as Record<Variant, THREE.BufferGeometry>;
  let material: THREE.MeshStandardMaterial | null = null;
  for (const v of VARIANTS) {
    const m = byName.get(v);
    if (!m) throw new Error(`food.glb: missing mesh ${v}`);
    geometries[v] = bakeGeometry(m);
    material ??= m.material as THREE.MeshStandardMaterial;
  }
  const plate = byName.get('plate');
  if (!plate || !material) throw new Error('food.glb: missing plate/material');
  // The atlas stores roughness in G and 0 in B; drop the metalness lookup entirely.
  material.metalness = 0;
  material.metalnessMap = null;
  material.envMapIntensity = 0.75;
  material.name = 'food';
  for (const t of [material.map, material.normalMap, material.roughnessMap]) if (t) t.anisotropy = 4;
  const extras = new Map<string, THREE.BufferGeometry>();
  for (const [name, m] of byName) {
    if (name !== 'plate' && !(VARIANTS as string[]).includes(name)) extras.set(name, bakeGeometry(m));
  }
  return { geometries, material, plate: bakeGeometry(plate), extras };
}

/** Loads all runtime models. Never throws: failures are logged and leave procedural fallbacks active. */
export async function loadAssets(onProgress?: (fraction: number) => void): Promise<void> {
  // Dev A/B switch: http://localhost:5173/?procedural renders the v0.1 procedural fallback art.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('procedural')) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const base = import.meta.env.BASE_URL;
  // the Classic kitchen decor + conveyor (decor_classic.glb) is part of the boot load; it never throws (null = procedural)
  const [food] = await Promise.allSettled([loadFood(loader, `${base}models/food.glb`, (f) => onProgress?.(f)), loadDecor('classic'), loadStationModels(loader), loadHazardModels(loader)]);
  if (food.status === 'fulfilled') Assets.food = food.value;
  else console.warn('Food models failed to load, using procedural fallback:', food.reason);
}

// ---------------------------------------------------------------- optional, lazy: empire.glb
// Restaurant Empire models (node contract in docs/ART_DIRECTION.md). Not part of boot: loaded in the
// background after boot or when the Empire screen first opens. Missing file => null (placeholders).
let empirePromise: Promise<THREE.Object3D | null> | null = null;

export function loadEmpireAssets(): Promise<THREE.Object3D | null> {
  if (empirePromise) return empirePromise;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('procedural')) return (empirePromise = Promise.resolve(null));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  empirePromise = loader.loadAsync(`${import.meta.env.BASE_URL}models/empire.glb`)
    .then((gltf) => {
      Assets.empire = gltf.scene;
      return gltf.scene as THREE.Object3D;
    })
    .catch((e: unknown) => {
      console.info('empire.glb not available, Empire uses placeholder models:', e instanceof Error ? e.message : e);
      return null;
    });
  return empirePromise;
}

// ---------------------------------------------------------------- optional, lazy: finish.glb + people.glb
// Order-pickup finish (contract: docs/ART_DIRECTION.md "Finish pickup zone"): counters per kitchen + props, and
// skinned people with shared clips. Loaded in the background after boot; a missing file => null (procedural
// placeholders). Each file resolves independently.
export interface GltfLite { scene: THREE.Object3D; animations: THREE.AnimationClip[] }
let finishPromise: Promise<{ finish: GltfLite | null; people: GltfLite | null }> | null = null;

export function loadFinishAssets(): Promise<{ finish: GltfLite | null; people: GltfLite | null }> {
  if (finishPromise) return finishPromise;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('procedural')) return (finishPromise = Promise.resolve({ finish: null, people: null }));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const one = (file: string): Promise<GltfLite | null> => loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}`)
    .then((g) => ({ scene: g.scene as THREE.Object3D, animations: g.animations }))
    .catch((e: unknown) => {
      console.info(`${file} not available, the finish uses placeholders:`, e instanceof Error ? e.message : e);
      return null;
    });
  finishPromise = Promise.all([one('finish.glb'), one('people.glb')]).then(([finish, people]) => ({ finish, people }));
  return finishPromise;
}

// ---------------------------------------------------------------- optional, lazy: town.glb + player.glb
// Burger Town map and the player character (contract: docs/ARCHITECTURE.md "Burger Town"). Prefetched after the
// first results screen; a missing file => null (the town uses empire.glb stages scaled up, people.glb customer_a
// as a stand-in player, and procedural placeholders). Each file resolves independently.
let townPromise: Promise<{ town: GltfLite | null; player: GltfLite | null }> | null = null;

export function loadTownAssets(): Promise<{ town: GltfLite | null; player: GltfLite | null }> {
  if (townPromise) return townPromise;
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('procedural')) return (townPromise = Promise.resolve({ town: null, player: null }));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const one = (file: string): Promise<GltfLite | null> => loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}`)
    .then((g) => ({ scene: g.scene as THREE.Object3D, animations: g.animations }))
    .catch((e: unknown) => {
      console.info(`${file} not available, Burger Town uses placeholders:`, e instanceof Error ? e.message : e);
      return null;
    });
  townPromise = Promise.all([one('town.glb'), one('player.glb')]).then(([town, player]) => ({ town, player }));
  return townPromise;
}
