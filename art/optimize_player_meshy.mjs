// player.glb optimizer (Burger Plaza bellhop): clip cleanup + extras, then dedup + prune + meshopt (POSITION float).
// Keeps only rotation channels on bones and the hips translation (in-place gaits); drops sampled scale / constant
// translation channels the exporter adds. scene.extras: walkSpeed / runSpeed in m/s at the exported scale (root speed
// for no foot sliding at timeScale 1), heightM, clips. Animation extras: duration, loop.
// Usage: node art/optimize_player_meshy.mjs raw.glb meta.json out.glb   (called by art/blender/build_player_meshy.py)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, resample } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';

const [inp, metaPath, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(inp);
const root = doc.getRoot();
const M = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const chars = scene.listChildren();
if (chars.length !== 1 || chars[0].getName() !== 'player') throw new Error(`expected one root "player", got ${chars.map((c) => c.getName())}`);
const wrap = chars[0];
wrap.setExtras({ ...wrap.getExtras(), people: 'player' });
let headTop = false;
wrap.traverse((n) => { if (n.getName() === 'player_head_top') headTop = true; if (/_\d+$/.test(n.getName())) throw new Error(`node name ends in _digits: ${n.getName()}`); });
if (!headTop) throw new Error('missing player_head_top');
let dropped = 0;
for (const anim of root.listAnimations()) {
  const name = anim.getName();
  if (!(name in M.clips)) throw new Error(`unexpected clip ${name}`);
  for (const ch of anim.listChannels()) {
    const path = ch.getTargetPath();
    const node = ch.getTargetNode();
    const keep = path === 'rotation' || (path === 'translation' && node?.getName() === 'Hips');
    if (!keep) { const s = ch.getSampler(); anim.removeChannel(ch); ch.dispose(); anim.removeSampler(s); s.dispose(); dropped++; }
  }
  anim.setExtras({ duration: M.clips[name], loop: M.loops.includes(name) });
}
scene.setExtras({
  ...scene.getExtras(),
  walkSpeed: +M.walkSpeed.toFixed(4), runSpeed: +M.runSpeed.toFixed(4), rigScale: +M.scale.toFixed(5), heightM: 1.7,
  clips: Object.keys(M.clips),
});
await doc.transform(
  resample({ tolerance: 1e-4 }),
  dedup(),
  prune({ keepLeaves: true, keepExtras: true }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ pattern: /^(NORMAL|TEXCOORD|COLOR)(_\d+)?$/, patternTargets: /^$/ }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(out, doc);
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(1);
console.log(`[optimize] ${inp} ${kb(inp)} KB -> ${out} ${kb(out)} KB; ${root.listAnimations().map((a) => a.getName())}; dropped ${dropped} channels`);
