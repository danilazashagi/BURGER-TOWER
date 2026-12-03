// Draws every ingredient in the game (stack, pickups, flyers, debris) with one
// InstancedMesh per visual variant. Instances are rebuilt each frame without allocations.
// v0.1 variants always exist (GLB or procedural fallback). v0.2 variants (EXT_VARIANTS) get a mesh
// as soon as food.glb contains a node with that name; until then `hasModel()` is false and
// src/game/drawVariant.ts draws their fallback look.

import * as THREE from 'three';
import { EXT_VARIANTS, VARIANTS, type AnyVariant, type ExtVariant, type Variant } from '../config/ingredients';
import { Assets } from './Assets';
import { buildIngredientGeometries } from './IngredientModels';
import { INSTANCED_DEPTH, uploadInstances } from './geo';

const CAPACITY = 480;
const WHITE = new THREE.Color(1, 1, 1);

export class IngredientRenderer {
  /** Geometry per variant: all v0.1 variants, plus every v0.2 variant food.glb provides. */
  readonly geometries: Record<Variant, THREE.BufferGeometry> & Partial<Record<ExtVariant, THREE.BufferGeometry>>;
  readonly meshes = {} as Record<Variant, THREE.InstancedMesh> & Partial<Record<ExtVariant, THREE.InstancedMesh>>;
  /** Variants that have a mesh (iteration order for begin/end). */
  readonly variants: AnyVariant[] = [];
  private counts = {} as Record<AnyVariant, number>;
  /** Food material. With the Blender assets both names point to the one atlas material
   *  (gloss vs matte comes from its roughness map); the fallback keeps two vertex-color materials. */
  readonly matMatte: THREE.MeshStandardMaterial;
  readonly matGloss: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    const food = Assets.food;
    this.geometries = { ...buildIngredientGeometries() };
    for (const v of EXT_VARIANTS) {
      const g = food?.extras.get(v);
      if (g) this.geometries[v] = g;
    }
    this.matMatte = food?.material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, envMapIntensity: 0.55 });
    this.matGloss = food?.material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0, envMapIntensity: 0.9 });
    const all: AnyVariant[] = [...VARIANTS, ...EXT_VARIANTS];
    const meshes = this.meshes as Partial<Record<AnyVariant, THREE.InstancedMesh>>;
    for (const v of all) {
      const geo = (this.geometries as Partial<Record<AnyVariant, THREE.BufferGeometry>>)[v];
      if (!geo) continue;
      const gloss = v === 'cheese' || v === 'melt' || v === 'sauce' || v === 'tomato' || v === 'pickle';
      const m = new THREE.InstancedMesh(geo, gloss ? this.matGloss : this.matMatte, CAPACITY);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, WHITE);
      m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = true;
      m.customDepthMaterial = INSTANCED_DEPTH;
      m.receiveShadow = true;
      m.frustumCulled = false; // instances span the whole level
      m.count = 0; // stays visible until the first end() so renderer.compile() sees it
      m.name = `ing_${v}`;
      scene.add(m);
      meshes[v] = m;
      this.counts[v] = 0;
      this.variants.push(v);
    }
  }

  begin(): void {
    for (const v of this.variants) this.counts[v] = 0;
  }

  /** Adds one instance. Variants without a mesh are ignored (use drawVariant for v0.2 kinds). */
  push(v: AnyVariant, matrix: THREE.Matrix4, color: THREE.Color = WHITE): void {
    const m = (this.meshes as Partial<Record<AnyVariant, THREE.InstancedMesh>>)[v];
    if (!m) return;
    const i = this.counts[v];
    if (i >= CAPACITY) return;
    m.setMatrixAt(i, matrix);
    m.setColorAt(i, color);
    this.counts[v] = i + 1;
  }

  end(): void {
    const meshes = this.meshes as Partial<Record<AnyVariant, THREE.InstancedMesh>>;
    for (const v of this.variants) {
      const m = meshes[v]!;
      const n = this.counts[v];
      // skip GPU uploads for variants that were empty last frame and still are
      if (n === 0 && m.count === 0) { m.visible = false; continue; }
      m.count = n;
      m.visible = n > 0; // no draw call / shadow pass for empty variants
      if (n > 0) uploadInstances(m, n);
    }
  }
}
