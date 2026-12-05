// people.glb optimizer: adds the shared animation clips, then dedup + prune + meshopt (POSITION stays float).
// Blender exports the skinned characters without animation; the clips (sampled local quaternions per bone +
// a hips translation, glTF axes) come from art/build/people_anims.json (bt/people_rig.py) and are written
// ONCE, targeting the bones of the first character. Every character has the same bone names, so in three.js
// a clip binds to any SkeletonUtils.clone of any character (after stripping GLTFLoader's "_<n>" de-dup
// suffixes; see docs/ART_DIRECTION.md "Finish characters").
// Usage: node art/optimize_people.mjs raw.glb anims.json out.glb   (called by art/blender/build_people.py)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';

const [inp, animPath, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
const root = doc.getRoot();
const A = JSON.parse(fs.readFileSync(animPath, 'utf8'));
const buf = root.listBuffers()[0];

// characters = scene roots (wrapper empties); the first one's bones are the clip targets
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const chars = scene.listChildren();
const bonesOf = (n) => {
  const m = new Map();
  n.traverse((c) => { if (c !== n) m.set(c.getName(), c); });
  return m;
};
const target = bonesOf(chars[0]);
for (const c of chars) {
  const kind = c.getName().startsWith('worker') ? 'worker' : 'customer';
  c.setExtras({ ...c.getExtras(), people: kind });
}

// sanity: bones have identity rest rotation (the clip quaternions are absolute local rotations)
for (const [name, node] of target) {
  if (!A.clips.idle.rotation[name]) continue;
  const r = node.getRotation();
  if (Math.abs(r[3]) < 0.9999) throw new Error(`bone ${name} rest rotation is not identity: ${r}`);
}
const hips = target.get('hips');
const hipsRest = hips.getTranslation();
let nCh = 0;
for (const [clipName, clip] of Object.entries(A.clips)) {
  const n = clip.hips_offset.length;
  const times = new Float32Array(n);
  for (let i = 0; i < n; i++) times[i] = Math.min(clip.duration, i / A.fps);
  const input = doc.createAccessor(`${clipName}_t`).setType('SCALAR').setArray(times).setBuffer(buf);
  const anim = doc.createAnimation(clipName);
  const add = (node, path, arr, type) => {
    const outAcc = doc.createAccessor(`${clipName}_${node.getName()}_${path}`).setType(type).setArray(arr).setBuffer(buf);
    const s = doc.createAnimationSampler().setInput(input).setOutput(outAcc).setInterpolation('LINEAR');
    anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));
    nCh++;
  };
  for (const [bone, qs] of Object.entries(clip.rotation)) {
    const node = target.get(bone);
    if (!node) throw new Error(`missing bone ${bone}`);
    add(node, 'rotation', new Float32Array(qs.flat()), 'VEC4');
  }
  const tr = new Float32Array(n * 3);
  clip.hips_offset.forEach((v, i) => { for (let k = 0; k < 3; k++) tr[i * 3 + k] = hipsRest[k] + v[k]; });
  add(hips, 'translation', tr, 'VEC3');
  anim.setExtras({ duration: clip.duration, loop: clip.loop });
}
scene.setExtras({ ...scene.getExtras(), walkSpeed: +A.walk_speed.toFixed(4), clips: Object.keys(A.clips) });

await doc.transform(
  dedup(),
  prune({ keepLeaves: true }), // keeps the `<id>_carry` anchor empties
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR)(_\d+)?$/, patternTargets: /^$/ }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB; ${chars.length} characters, ` +
  `${Object.keys(A.clips).length} clips, ${nCh} channels`);
