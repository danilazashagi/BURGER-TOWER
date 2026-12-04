// player.glb optimizer (Burger Town hero): adds the player clips, then dedup + prune + meshopt (POSITION stays float).
// Blender exports the skinned character without animation; the clips (sampled local quaternions per bone + a hips
// translation, glTF axes, explicit key times per clip) come from art/build/player_anims.json (bt/player_rig.py).
// Bone names and identity rest rotations match people.glb, so people.glb clips also bind to this skeleton.
// scene.extras: walkSpeed / runSpeed in m/s at the exported scale (root speed for no foot sliding at timeScale 1).
// Usage: node art/optimize_player.mjs raw.glb anims.json out.glb   (called by art/blender/build_player.py)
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
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const chars = scene.listChildren();
if (chars.length !== 1 || chars[0].getName() !== 'player') throw new Error(`expected one root "player", got ${chars.map((c) => c.getName())}`);
const wrap = chars[0];
wrap.setExtras({ ...wrap.getExtras(), people: 'player' });
const bones = new Map();
wrap.traverse((c) => { if (c !== wrap) bones.set(c.getName(), c); });
if (!bones.get('player_head_top')) throw new Error('missing player_head_top');
for (const name of Object.keys(A.clips.idle.rotation)) {
  const node = bones.get(name);
  if (!node) throw new Error(`missing bone ${name}`);
  const r = node.getRotation();
  if (Math.abs(r[3]) < 0.9999) throw new Error(`bone ${name} rest rotation is not identity: ${r}`);
}
const hips = bones.get('hips');
const hipsRest = hips.getTranslation();
let nCh = 0;
for (const [clipName, clip] of Object.entries(A.clips)) {
  const n = clip.times.length;
  const input = doc.createAccessor(`${clipName}_t`).setType('SCALAR').setArray(new Float32Array(clip.times)).setBuffer(buf);
  const anim = doc.createAnimation(clipName);
  const add = (node, path, arr, type) => {
    const o = doc.createAccessor(`${clipName}_${node.getName()}_${path}`).setType(type).setArray(arr).setBuffer(buf);
    const s = doc.createAnimationSampler().setInput(input).setOutput(o).setInterpolation('LINEAR');
    anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s));
    nCh++;
  };
  for (const [bone, qs] of Object.entries(clip.rotation)) add(bones.get(bone), 'rotation', new Float32Array(qs.flat()), 'VEC4');
  const tr = new Float32Array(n * 3);
  clip.hips_offset.forEach((v, i) => { for (let k = 0; k < 3; k++) tr[i * 3 + k] = hipsRest[k] + v[k]; });
  add(hips, 'translation', tr, 'VEC3');
  anim.setExtras({ duration: clip.duration, loop: clip.loop });
}
scene.setExtras({
  ...scene.getExtras(),
  walkSpeed: +(A.walk_speed * A.scale).toFixed(4), runSpeed: +(A.run_speed * A.scale).toFixed(4),
  rigScale: +A.scale.toFixed(5), heightM: 1.7, clips: Object.keys(A.clips),
});
await doc.transform(
  dedup(),
  prune({ keepLeaves: true, keepExtras: true }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR)(_\d+)?$/, patternTargets: /^$/ }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB; ${Object.keys(A.clips).length} clips, ${nCh} channels`);
