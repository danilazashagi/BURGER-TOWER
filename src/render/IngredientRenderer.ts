// Draws every ingredient in the game (stack, pickups, flyers, debris) with one
// InstancedMesh per visual variant. Instances are rebuilt each frame without allocations.

import * as THREE from 'three';
import { VARIANTS, type Variant } from '../config/ingredients';
import { Assets } from './Assets';
import { buildIngredientGeometries } from './IngredientModels';

const CAPACITY = 480;
const WHITE = new THREE.Color(1, 1, 1);

export class IngredientRenderer {
  readonly geometries: Record<Variant, THREE.BufferGeometry>;
  readonly meshes = {} as Record<Variant, THREE.InstancedMesh>;
  private counts = {} as Record<Variant, number>;
  /** Food material. With the Blender assets both names point to the one atlas material
   *  (gloss vs matte comes from its roughness map); the fallback keeps two vertex-color materials. */
  readonly matMatte: THREE.MeshStandardMaterial;
  readonly matGloss: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    this.geometries = buildIngredientGeometries();
    const food = Assets.food;
    this.matMatte = food?.material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, envMapIntensity: 0.55 });
    this.matGloss = food?.material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0, envMapIntensity: 0.9 });
    for (const v of VARIANTS) {
      const gloss = v === 'cheese' || v === 'melt' || v === 'sauce' || v === 'tomato' || v === 'pickle';
      const m = new THREE.InstancedMesh(this.geometries[v], gloss ? this.matGloss : this.matMatte, CAPACITY);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, WHITE);
      m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false; // instances span the whole level
      m.count = 0;
      scene.add(m);
      this.meshes[v] = m;
      this.counts[v] = 0;
    }
  }

  begin(): void {
    for (const v of VARIANTS) this.counts[v] = 0;
  }

  push(v: Variant, matrix: THREE.Matrix4, color: THREE.Color = WHITE): void {
    const i = this.counts[v];
    if (i >= CAPACITY) return;
    const m = this.meshes[v];
    m.setMatrixAt(i, matrix);
    m.setColorAt(i, color);
    this.counts[v] = i + 1;
  }

  end(): void {
    for (const v of VARIANTS) {
      const m = this.meshes[v];
      m.count = this.counts[v];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
