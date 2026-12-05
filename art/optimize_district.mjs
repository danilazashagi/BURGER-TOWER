// district.glb / products.glb optimizer (Food Empire Rush v0.3): dedup + prune + meshopt; POSITION stays float (no dequantization
// transform on nodes, so the runtime may re-parent / re-position props, chunks and business stages freely).
// Positions snapped to 1/1024 m, normals 8-bit, meshopt filter mode (octahedral normals).
// prune keeps leaf empties (<id>_slot_<i>, _customer, _worker, _stock, _machine_out, warehouse_stock) and their extras (userData).
// Usage: node art/optimize_district.mjs in.glb out.glb   (called by art/blender/build_district.py)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';

const [inp, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
// Snap positions to a 1 mm grid (still float): zeroes low mantissa bits so meshopt packs them far better.
const GRID = 1024;
const seen = new Set();
for (const mesh of doc.getRoot().listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    if (!pos || seen.has(pos)) continue;
    seen.add(pos);
    const a = pos.getArray();
    for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * GRID) / GRID;
    pos.setArray(a);
  }
}
await doc.transform(
  dedup(),
  prune({ keepLeaves: true, keepExtras: true }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR)(_\d+)?$/, patternTargets: /^$/, quantizeNormal: 8 }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
let tex = 0;
for (const t of doc.getRoot().listTextures()) tex += t.getImage()?.byteLength ?? 0;
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB (textures ${(tex / 1024).toFixed(1)} KB)`);
