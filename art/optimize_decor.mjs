// decor_<kitchen>.glb optimizer: dedup + prune + meshopt with full quantization (positions included).
// The runtime (src/render/Assets.ts loadDecor) bakes each node's world transform into float geometry, so the
// dequantization transforms gltf-transform puts on the nodes are harmless. Normals 8-bit, UVs 12-bit (1024 atlas).
// Usage: node art/optimize_decor.mjs in.glb out.glb   (called by art/blender/build_decor.py)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';

const [inp, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
await doc.transform(
  dedup(),
  prune(),
  weld(),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8 }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
let tex = 0;
for (const t of doc.getRoot().listTextures()) tex += t.getImage()?.byteLength ?? 0;
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB (textures ${(tex / 1024).toFixed(1)} KB)`);
