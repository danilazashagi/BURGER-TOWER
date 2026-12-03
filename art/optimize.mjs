// Runtime GLB optimizer: dedup + prune + meshopt (reorder, quantize, EXT_meshopt_compression).
// Usage: node art/optimize.mjs in.glb out.glb   (called by art/blender/build_food.py)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';

const [inp, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
let tex = 0;
for (const t of doc.getRoot().listTextures()) tex += t.getImage()?.byteLength ?? 0;
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB (textures ${(tex / 1024).toFixed(1)} KB)`);
