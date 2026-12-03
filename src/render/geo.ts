// Small helpers for building merged, vertex-colored procedural geometry.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type ColorFn = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => THREE.Color;

const tmp = new THREE.Color();

/** Converts to non-indexed, strips uvs, and paints vertex colors. */
export function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation | ColorFn): THREE.BufferGeometry {
  let geo = g.index ? g.toNonIndexed() : g;
  if (g !== geo) g.dispose();
  geo.deleteAttribute('uv');
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    let c: THREE.Color;
    if (typeof color === 'function') {
      c = color(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i));
    } else {
      c = tmp.set(color);
    }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(list, false);
  if (!m) throw new Error('merge failed');
  list.forEach((g) => g.dispose());
  m.computeBoundingSphere();
  m.computeBoundingBox();
  return m;
}

/** Lathe from a 2D profile of [radius, y] pairs. */
export function lathe(profile: Array<[number, number]>, segments = 40): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  return new THREE.LatheGeometry(pts, segments);
}

/** Rounded disc profile: flat top & bottom with rounded rim. */
export function roundedDiscProfile(r: number, h: number, bevel: number, steps = 5, y0 = 0): Array<[number, number]> {
  const p: Array<[number, number]> = [[0, y0]];
  // bottom rim
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + (i / steps) * (Math.PI / 2);
    p.push([r - bevel + Math.cos(a) * bevel, y0 + bevel + Math.sin(a) * bevel]);
  }
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    p.push([r - bevel + Math.cos(a) * bevel, y0 + h - bevel + Math.sin(a) * bevel]);
  }
  p.push([0, y0 + h]);
  return p;
}

/** Deterministic pseudo-random. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Displaces vertices radially (xz) by a function of angle. */
export function wobbleRadial(g: THREE.BufferGeometry, fn: (angle: number, y: number) => number): void {
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const a = Math.atan2(z, x);
    const k = 1 + fn(a, pos.getY(i));
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
}

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Marks only the first n instances for upload (bufferSubData of the used range, not the whole capacity). */
export function uploadInstances(m: THREE.InstancedMesh, n: number): void {
  const a = m.instanceMatrix;
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * 16);
  a.needsUpdate = true;
  const c = m.instanceColor;
  if (c) {
    c.clearUpdateRanges();
    c.addUpdateRange(0, n * 3);
    c.needsUpdate = true;
  }
}

/** Adds every geometry used by meshes under `root` to the set. */
export function collectGeometries(root: THREE.Object3D, out: Set<THREE.BufferGeometry>): void {
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.add((o as THREE.Mesh).geometry); });
}

/**
 * Frees the GPU buffers of geometries a removed subtree used that nothing in `scene` uses any more
 * (three keeps every uploaded geometry until dispose(), so per-level props leaked buffers on each load).
 * The JS objects stay valid: a cached geometry reused later is simply re-uploaded. Materials are not
 * disposed: their renderer state is weakly held, and disposing would release shared programs (recompiles).
 */
export function disposeOrphanGeometries(geos: Set<THREE.BufferGeometry>, scene: THREE.Object3D): void {
  if (!geos.size) return;
  const live = new Set<THREE.BufferGeometry>();
  collectGeometries(scene, live);
  for (const g of geos) if (!live.has(g)) g.dispose();
}

/**
 * GPU warm-up for a scene: compiles the program of every material (renderer.compile walks hidden objects
 * too) and uploads every texture they use, so neither happens the first time something appears on screen.
 * Programs/textures already on the GPU cost only a lookup.
 */
export function warmGpu(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
  singlePassWhereIdentical(scene);
  renderer.compile(scene, camera);
  const seen = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (!mat) return;
    for (const m of Array.isArray(mat) ? mat : [mat]) {
      for (const v of Object.values(m)) {
        if (v instanceof THREE.Texture && !seen.has(v) && !(v as THREE.CubeTexture).isCubeTexture && !v.isRenderTargetTexture && v.image) {
          seen.add(v);
          renderer.initTexture(v);
        }
      }
    }
  });
}

const planarCache = new WeakMap<THREE.BufferGeometry, boolean>();
const tmpSize = new THREE.Vector3();
function isPlanar(g: THREE.BufferGeometry): boolean {
  let p = planarCache.get(g);
  if (p === undefined) {
    if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox!.getSize(tmpSize);
    p = Math.min(tmpSize.x, tmpSize.y, tmpSize.z) < 1e-4;
    planarCache.set(g, p);
  }
  return p;
}

/**
 * three draws transparent DoubleSide materials in two passes (back faces, then front faces) and flips
 * material.side + needsUpdate twice per object per frame, which re-derives the program (parameters + cache
 * key strings, ~90 KB of garbage per frame in a busy level). Where the two-pass result is provably identical
 * the material is switched to one pass: additive blending without depth writes (order-independent), or only
 * flat geometry on plain meshes (a plane shows exactly one side, so one of the two passes draws nothing).
 * Normal-blended 3D or instanced transparent meshes keep the two-pass look.
 */
export function singlePassWhereIdentical(scene: THREE.Object3D): void {
  const ok = new Map<THREE.Material, boolean>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!m.transparent || m.side !== THREE.DoubleSide || m.forceSinglePass) continue;
      const additive = m.blending === THREE.AdditiveBlending && !m.depthWrite;
      const flat = !(mesh as THREE.InstancedMesh).isInstancedMesh && isPlanar(mesh.geometry);
      ok.set(m, (ok.get(m) ?? true) && (additive || flat));
    }
  });
  for (const [m, yes] of ok) if (yes) m.forceSinglePass = true;
}

/**
 * Shadow-pass material for instanced casters. three draws every caster without a custom depth material with
 * one shared MeshDepthMaterial, so alternating InstancedMesh / Mesh casters re-select its program on every
 * switch. Instanced casters get this one (identical output), plain meshes keep three's default.
 */
export const INSTANCED_DEPTH = new THREE.MeshDepthMaterial();
