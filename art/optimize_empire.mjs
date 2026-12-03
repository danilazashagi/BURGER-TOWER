// empire.glb optimizer: dedup + prune + meshopt, but POSITION stays float.
// Quantized positions need a dequantization transform on every mesh node, and the Empire runtime
// re-parents/re-positions prop and plot nodes (position.set(0,0,0)), which would drop that transform.
// Usage: node art/optimize_empire.mjs in.glb out.glb   (called by art/blender/build_empire.py)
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
await doc.transform(
  dedup(),
  prune(),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR)(_\d+)?$/, patternTargets: /^$/ }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
let tex = 0;
for (const t of doc.getRoot().listTextures()) tex += t.getImage()?.byteLength ?? 0;
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB (textures ${(tex / 1024).toFixed(1)} KB)`);
