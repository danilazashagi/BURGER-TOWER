// Renders the ingredient models into small PNG icons for the UI,
// so HUD icons always match the in-game art.

import * as THREE from 'three';
import type { AnyVariant } from '../config/ingredients';
import type { IngredientRenderer } from './IngredientRenderer';

export function renderIcons(renderer: THREE.WebGLRenderer, ing: IngredientRenderer): Record<string, string> {
  const size = 96;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#c8a27a', 2.2));
  const d = new THREE.DirectionalLight('#ffffff', 2.2);
  d.position.set(2, 4, 3);
  scene.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const out: Record<string, string> = {};
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);

  // Every icon is rendered into its own cell of one atlas target and read back with a single readPixels:
  // each readback is a full GPU sync, so one per icon (~35) made boot wait on the GPU ~35 times.
  const shots: Array<{ name: string; build: (g: THREE.Group) => number }> = [];
  const shoot = (name: string, build: (g: THREE.Group) => number) => { shots.push({ name, build }); };
  // Separate materials: sharing the in-game ones would compile them for this
  // shadowless scene and break the instanced draw calls afterwards.
  const mat = ing.matMatte.clone();
  const geos = ing.geometries as Partial<Record<AnyVariant, THREE.BufferGeometry>>;
  const add = (g: THREE.Group, v: AnyVariant, y = 0, rx = 0.35) => {
    const geo = geos[v]!;
    const m = new THREE.Mesh(geo, mat);
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const r = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
    if (r < 0.68) m.scale.setScalar(0.8 / r); // tiny scatters (jalapeño) stay readable in chips
    m.position.y = y;
    m.rotation.x = rx;
    g.add(m);
  };
  // One icon per drawable variant (v0.1 + every v0.2 model in food.glb), keyed by variant name.
  // Same camera for all singles so icons keep their relative sizes (buns/patties fill the frame).
  for (const v of ing.variants) {
    if (v === 'melt' || v === 'spoiled') continue;
    shoot(v, (g) => { add(g, v); return 0.3; });
  }
  shoot('burger', (g) => {
    const seq: Array<[AnyVariant, number]> = [['bunBottom', 0], ['pattyCooked', 0.34], ['cheese', 0.59], ['lettuce', 0.65], ['tomato', 0.75], ['bunTop', 0.86]];
    for (const [v, y] of seq) add(g, v, y, 0);
    return 1.5;
  });
  const cols = Math.min(8, shots.length), rows = Math.ceil(shots.length / cols);
  const rt = new THREE.WebGLRenderTarget(cols * size, rows * size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  renderer.setRenderTarget(rt);
  renderer.clear();
  shots.forEach((s, i) => {
    const g = new THREE.Group();
    const h = s.build(g);
    scene.add(g);
    const dist = 3.6 + h * 1.4;
    cam.position.set(0, h * 0.5 + dist * 0.55, dist);
    cam.lookAt(0, h * 0.42, 0);
    // cell viewport + scissor (the scissor keeps render()'s auto-clear inside the cell)
    rt.viewport.set((i % cols) * size, Math.floor(i / cols) * size, size, size);
    rt.scissor.copy(rt.viewport);
    rt.scissorTest = true;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    scene.remove(g);
  });
  const pixels = new Uint8Array(cols * size * rows * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, cols * size, rows * size, pixels);
  const img = ctx.createImageData(size, size);
  const stride = cols * size * 4;
  shots.forEach((s, i) => {
    const x0 = (i % cols) * size, y0 = Math.floor(i / cols) * size;
    for (let y = 0; y < size; y++) {
      const src = (y0 + size - 1 - y) * stride + x0 * 4;
      img.data.set(pixels.subarray(src, src + size * 4), y * size * 4);
    }
    ctx.clearRect(0, 0, size, size);
    ctx.putImageData(img, 0, 0);
    out[s.name] = canvas.toDataURL('image/png');
  });
  renderer.setRenderTarget(prevTarget);
  renderer.setClearAlpha(prevClear);
  rt.dispose();
  mat.dispose();
  return out;
}
