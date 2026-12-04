// stations.glb optimizer (same as optimize_finish.mjs): (dedup + prune + meshopt, POSITION stays float so no node
// carries a dequantization transform), plus:
// - prune keeps leaf empties (the <id>_handoff / _worker / _queue_N / _exit markers are childless nodes);
// - positions are snapped to a 1/2048 u grid (still float): zeroes the low mantissa bits so meshopt's
//   byte-delta codec packs them far better (~0.25 mm at 1 u = 0.5 m, invisible);
// - normals are stored as 8-bit.
// Usage: node art/optimize_stations.mjs in.glb out.glb   (called by art/blender/build_stations.py)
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
const GRID = 2048;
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
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
let tex = 0;
for (const t of doc.getRoot().listTextures()) tex += t.getImage()?.byteLength ?? 0;
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB (textures ${(tex / 1024).toFixed(1)} KB)`);
