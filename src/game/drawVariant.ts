// Resolves v0.2 ingredient variants to something the IngredientRenderer can draw.
// If the renderer has a mesh for the variant (the artist added the model), it is used as is;
// otherwise the FALLBACK_VARIANT look is drawn (existing model, tinted and height-scaled).
// The renderer itself never needs to know about missing variants. Allocation-free.

import * as THREE from 'three';
import { EXT_VARIANTS, FALLBACK_VARIANT, type AnyVariant, type ExtVariant, type Variant } from '../config/ingredients';
import type { IngredientRenderer } from '../render/IngredientRenderer';

const WHITE = new THREE.Color(1, 1, 1);
const tmpC = new THREE.Color();
const tmpM = new THREE.Matrix4();

interface Resolved { base: Variant; tint: THREE.Color; scale: THREE.Matrix4 | null }
const resolved = new Map<ExtVariant, Resolved>();
for (const v of EXT_VARIANTS) {
  const f = FALLBACK_VARIANT[v];
  const sxz = f.scaleXZ ?? 1;
  const scale = Math.abs(f.scaleY - 1) < 1e-4 && Math.abs(sxz - 1) < 1e-4 ? null : new THREE.Matrix4().makeScale(sxz, f.scaleY, sxz);
  resolved.set(v, { base: f.base, tint: new THREE.Color(f.tint), scale });
}

/** True if the renderer has a real model for this variant. */
export function hasModel(r: IngredientRenderer, v: AnyVariant): boolean {
  return (r.meshes as Record<string, THREE.InstancedMesh | undefined>)[v] !== undefined;
}

/** Pushes one instance of any variant (real model or fallback look). */
export function drawVariant(r: IngredientRenderer, v: AnyVariant, matrix: THREE.Matrix4, color: THREE.Color = WHITE): void {
  if (hasModel(r, v)) { r.push(v as Variant, matrix, color); return; }
  const f = resolved.get(v as ExtVariant);
  if (!f) return;
  tmpC.copy(color).multiply(f.tint);
  if (f.scale) {
    tmpM.multiplyMatrices(matrix, f.scale);
    r.push(f.base, tmpM, tmpC);
  } else r.push(f.base, matrix, tmpC);
}
