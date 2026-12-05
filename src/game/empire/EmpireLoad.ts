// Lazy, cached loads of the empire's optional GLBs: district.glb (map + businesses), products.glb (boxes),
// player.glb (bellhop with carry clips) and people.glb (customers / workers). Every file is optional and resolves
// independently (null = the procedural placeholder stays). Dev `?procedural` loads none. Order: player, products,
// people, district (small first so the hero and the boxes look right early).

import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { GltfLite } from '../../render/Assets';

export type EmpireFile = 'player' | 'products' | 'people' | 'district';
export const EMPIRE_FILES: readonly EmpireFile[] = ['player', 'products', 'people', 'district'];

const cache = new Map<EmpireFile, Promise<GltfLite | null>>();
/** Files that resolved (null = missing / failed). */
export const empireLoaded = new Map<EmpireFile, GltfLite | null>();
let loader: GLTFLoader | null = null;

function procedural(): boolean {
  return import.meta.env.DEV && new URLSearchParams(location.search).has('procedural');
}

export function loadEmpireFile(f: EmpireFile): Promise<GltfLite | null> {
  const c = cache.get(f);
  if (c) return c;
  let p: Promise<GltfLite | null>;
  if (procedural()) p = Promise.resolve(null);
  else {
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    p = loader.loadAsync(`${import.meta.env.BASE_URL}models/${f}.glb`)
      .then((g) => ({ scene: g.scene, animations: g.animations }) as GltfLite)
      .catch((e: unknown) => {
        console.info(`${f}.glb not available, the empire uses placeholders:`, e instanceof Error ? e.message : e);
        return null;
      });
  }
  p = p.then((g) => { empireLoaded.set(f, g); return g; });
  cache.set(f, p);
  return p;
}

/** Resolves in the browser's next idle period (a run on screen keeps its frames; capped at 1 s). */
const idleTurn = (): Promise<void> => new Promise((r) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => r(), { timeout: 1000 });
  else setTimeout(r, 50);
});

/** Starts every empire file one after another (each from an idle period); `arrived` runs after each one settles. */
export function prefetchEmpire(arrived?: () => void): Promise<void> {
  let chain: Promise<unknown> = Promise.resolve();
  for (const f of EMPIRE_FILES) chain = chain.then(() => (empireLoaded.has(f) ? undefined : idleTurn())).then(() => loadEmpireFile(f)).then(() => arrived?.());
  return chain.then(() => undefined);
}

/** True once every file has settled. */
export function empireSettled(): boolean { return EMPIRE_FILES.every((f) => empireLoaded.has(f)); }
