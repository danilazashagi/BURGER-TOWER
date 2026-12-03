// Renders the procedural ingredient models into small PNG icons for the UI,
// so HUD icons always match the in-game art.

import * as THREE from 'three';
import type { Variant } from '../config/ingredients';
import type { IngredientRenderer } from './IngredientRenderer';

export function renderIcons(renderer: THREE.WebGLRenderer, ing: IngredientRenderer): Record<string, string> {
  const size = 96;
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#c8a27a', 2.2));
  const d = new THREE.DirectionalLight('#ffffff', 2.2);
  d.position.set(2, 4, 3);
  scene.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const pixels = new Uint8Array(size * size * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const out: Record<string, string> = {};
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);

  const shoot = (name: string, build: (g: THREE.Group) => number) => {
    const g = new THREE.Group();
    const h = build(g);
    scene.add(g);
    const dist = 3.6 + h * 1.4;
    cam.position.set(0, h * 0.5 + dist * 0.55, dist);
    cam.lookAt(0, h * 0.42, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4;
      img.data.set(pixels.subarray(src, src + size * 4), y * size * 4);
    }
    ctx.clearRect(0, 0, size, size);
    ctx.putImageData(img, 0, 0);
    out[name] = canvas.toDataURL('image/png');
    scene.remove(g);
  };
  // Separate materials: sharing the in-game ones would compile them for this
  // shadowless scene and break the instanced draw calls afterwards.
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  const add = (g: THREE.Group, v: Variant, y = 0, rx = 0.35) => {
    const m = new THREE.Mesh(ing.geometries[v], mat);
    m.position.y = y;
    m.rotation.x = rx;
    g.add(m);
  };
  const singles: Variant[] = ['pattyRaw', 'pattyCooked', 'pattyBurnt', 'cheese', 'lettuce', 'tomato', 'bacon', 'pickle', 'bunTop', 'bunBottom'];
  for (const v of singles) shoot(v, (g) => { add(g, v); return 0.3; });
  shoot('burger', (g) => {
    const seq: Array<[Variant, number]> = [['bunBottom', 0], ['pattyCooked', 0.34], ['cheese', 0.59], ['lettuce', 0.65], ['tomato', 0.75], ['bunTop', 0.86]];
    for (const [v, y] of seq) add(g, v, y, 0);
    return 1.5;
  });
  renderer.setRenderTarget(prevTarget);
  renderer.setClearAlpha(prevClear);
  rt.dispose();
  mat.dispose();
  return out;
}
