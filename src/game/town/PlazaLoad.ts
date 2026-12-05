// Lazy loads of the Burger Plaza GLBs (CONTRACT): plaza.glb (map), mini.glb (20 minis), biz_<z>.glb (big
// businesses per zone) and player.glb. Missing files resolve to null (placeholders stay). Each file is fetched once;
// `order` puts the current / next zones first. Never part of the boot load.

import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { GltfLite } from '../../render/Assets';

const cache = new Map<string, Promise<GltfLite | null>>();
let loader: GLTFLoader | null = null;

function procedural(): boolean {
  return import.meta.env.DEV && new URLSearchParams(location.search).has('procedural');
}

export function loadPlazaFile(file: string): Promise<GltfLite | null> {
  let p = cache.get(file);
  if (p) return p;
  if (procedural()) { p = Promise.resolve(null); cache.set(file, p); return p; }
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  p = loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}`)
    .then((g) => ({ scene: g.scene, animations: g.animations }) as GltfLite)
    .catch((e: unknown) => {
      console.info(`${file} not available, Burger Plaza keeps its placeholder:`, e instanceof Error ? e.message : e);
      return null;
    });
  cache.set(file, p);
  return p;
}

/** player.glb (the walking character; people.glb is the stand-in via loadFinishAssets). */
export function loadPlayerFile(): Promise<GltfLite | null> {
  return loadPlazaFile('player.glb');
}

/** Files in load order: plaza, mini, then biz_<z> for the open / next zones first, then the rest. */
export function plazaFileOrder(openZones: number): string[] {
  const z = Math.max(1, Math.min(6, openZones));
  const order = ['plaza.glb', 'mini.glb'];
  for (let i = 1; i <= Math.min(6, z + 1); i++) order.push(`biz_${i}.glb`);
  for (let i = z + 2; i <= 6; i++) order.push(`biz_${i}.glb`);
  return order;
}
