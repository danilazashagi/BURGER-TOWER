// Empire products (burger box, fries carton, lemonade cup, donut box): ONE InstancedMesh (per material part) per
// product for everything that shows it: the warehouse stock, every vitrine slot, the player's carried stack,
// workers' loads, customers' hands and boxes in flight. Procedural kit models until products.glb arrives
// (contract: `prod_<id>` roots, bottom-centre origin, extras.h = stacking height), then the GLB meshes.
// Per frame: begin() → add(product, matrix) … → end() (allocation-free; only the used range uploads).

import * as THREE from 'three';
import type { ProductId } from '../../config/empire';
import { PRODUCT_IDS } from '../../meta/EmpireState';
import { F, Kit, kitMaterial } from '../../render/kit';
import { INSTANCED_DEPTH, uploadInstances } from '../../render/geo';
import type { GltfLite } from '../../render/Assets';

const CAP = 320;

interface Part { geo: THREE.BufferGeometry; mat: THREE.Material }

function burgerKit(k: Kit): void {
  // Bun Bros clamshell: red box, cream lid seam, yellow badge with a mini burger
  k.rbox(0.5, 0.17, 0.46, 0.05, 0, 0, 0, { c: '#e5322b', ...F.paint, ao: 0.2 });
  k.rbox(0.52, 0.12, 0.48, 0.05, 0, 0.16, 0, { c: '#f0392f', ...F.paint, ao: 0.1 });
  k.box(0.53, 0.025, 0.49, 0, 0.155, 0, { c: '#fff1d8', ...F.matte, ao: 0 });
  k.cyl(0.1, 0.1, 0.02, 0, 0.13, 0.235, { c: '#ffc928', ...F.gloss, ao: 0 }, 16, Math.PI / 2);
  k.dome(0.05, 0, 0.14, 0.25, { c: '#d98a3a', ...F.gloss, ao: 0 }, 0.8, 10);
  k.box(0.13, 0.02, 0.02, 0, 0.12, 0.25, { c: '#6b3a1e', ...F.matte, ao: 0 });
}

function friesKit(k: Kit): void {
  // Golden Crunch carton: red tapered box, yellow band, fries poking out
  k.lathe([[0, 0], [0.17, 0], [0.22, 0.26], [0, 0.26]], 0, 0, 0, { c: '#e5322b', ...F.paint, ao: 0.2 }, 4, 1.25, 1, 0.9, 0, Math.PI / 4);
  k.box(0.42, 0.06, 0.34, 0, 0.17, 0, { c: '#ffc928', ...F.paint, ao: 0 });
  for (let i = 0; i < 9; i++) {
    const x = ((i % 5) - 2) * 0.06, z = (Math.floor(i / 5) - 0.5) * 0.08, h = 0.12 + ((i * 37) % 5) * 0.012;
    k.box(0.045, h, 0.045, x, 0.2, z, { c: '#ffd24a', ...F.matte, ao: 0.15 }, (i % 3 - 1) * 0.12, 0, (i % 2 ? 1 : -1) * 0.1);
  }
}

function lemonadeKit(k: Kit): void {
  // Sunny Squeeze cup: yellow tapered cup, white lid, striped straw, lemon slice badge
  k.lathe([[0, 0], [0.13, 0], [0.17, 0.3], [0, 0.3]], 0, 0, 0, { c: '#ffd23f', ...F.gloss, ao: 0.2 }, 18);
  k.cyl(0.18, 0.18, 0.04, 0, 0.29, 0, { c: '#fffaf0', ...F.paint, ao: 0 }, 18);
  k.cyl(0.018, 0.018, 0.2, 0.04, 0.3, 0, { c: '#ff5a8a', ...F.paint, ao: 0 }, 8, 0, 0, -0.2);
  k.cyl(0.075, 0.075, 0.02, 0, 0.15, 0.15, { c: '#fff3a0', ...F.gloss, ao: 0 }, 14, Math.PI / 2 - 0.25);
  k.torus(0.07, 0.012, 0, 0.15, 0.155, { c: '#8ccf3a', ...F.gloss, ao: 0 }, -0.25, 0, 0, 16, 6);
}

function donutKit(k: Kit): void {
  // Holey Moly: a pink-glazed donut on a little paper tray
  k.rbox(0.44, 0.06, 0.44, 0.02, 0, 0, 0, { c: '#fff4e4', ...F.matte, ao: 0.15 });
  k.torus(0.13, 0.075, 0, 0.12, 0, { c: '#e7a356', ...F.matte, ao: 0.1 }, Math.PI / 2, 0, 0, 20, 10);
  k.torus(0.13, 0.068, 0, 0.145, 0, { c: '#ff7aa8', ...F.gloss, ao: 0 }, Math.PI / 2, 0, 0, 20, 8, Math.PI * 2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    k.box(0.04, 0.012, 0.012, Math.cos(a) * 0.13, 0.205, Math.sin(a) * 0.13, { c: ['#4fc3f7', '#ffe066', '#ffffff', '#8ccf3a'][i % 4], ...F.gloss, ao: 0 }, 0, a, 0);
  }
}

const BUILD: Record<ProductId, { kit: (k: Kit) => void; h: number }> = {
  burger: { kit: burgerKit, h: 0.3 },
  fries: { kit: friesKit, h: 0.24 },
  lemonade: { kit: lemonadeKit, h: 0.33 },
  donut: { kit: donutKit, h: 0.24 },
};

export class ProductMeshes {
  readonly group = new THREE.Group();
  /** Stacking height per product. */
  readonly h = {} as Record<ProductId, number>;
  source: 'kit' | 'glb' = 'kit';
  private meshes = {} as Record<ProductId, THREE.InstancedMesh[]>;
  private parts = {} as Record<ProductId, Part[]>;
  private n = {} as Record<ProductId, number>;
  private mat = kitMaterial();

  constructor() {
    this.group.name = 'products';
    for (const p of PRODUCT_IDS) {
      const k = new Kit();
      BUILD[p].kit(k);
      const g = k.build();
      this.h[p] = BUILD[p].h;
      this.setParts(p, g.lit ? [{ geo: g.lit, mat: this.mat }] : []);
    }
  }

  private setParts(p: ProductId, parts: Part[]): void {
    for (const m of this.meshes[p] ?? []) m.removeFromParent();
    this.parts[p] = parts;
    this.meshes[p] = parts.map(({ geo, mat }) => {
      const m = new THREE.InstancedMesh(geo, mat, CAP);
      m.name = `prod_${p}`;
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      m.customDepthMaterial = INSTANCED_DEPTH;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
      return m;
    });
    this.n[p] = 0;
  }

  /** products.glb: `prod_<id>` roots (meshes baked to root space, one InstancedMesh per material). */
  applyGlb(g: GltfLite): boolean {
    let any = false;
    for (const p of PRODUCT_IDS) {
      const root = g.scene.getObjectByName(`prod_${p}`);
      if (!root) continue;
      root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
      const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        const geo = m.geometry.clone();
        // float positions / normals (meshopt quantized), baked to the root's space
        for (const a of ['position', 'normal']) {
          const at = geo.getAttribute(a) as THREE.BufferAttribute | undefined;
          if (!at || at.array instanceof Float32Array) continue;
          const f = new Float32Array(at.count * at.itemSize);
          for (let i = 0; i < at.count; i++) for (let c = 0; c < at.itemSize; c++) f[i * at.itemSize + c] = at.getComponent(i, c);
          geo.setAttribute(a, new THREE.BufferAttribute(f, at.itemSize));
        }
        geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
        const list = byMat.get(m.material) ?? [];
        list.push(geo);
        byMat.set(m.material, list);
      });
      if (!byMat.size) continue;
      const parts: Part[] = [];
      for (const [mat, geos] of byMat) {
        let geo = geos[0];
        if (geos.length > 1) {
          // same material: merge (attributes must match; fall back to separate parts)
          const keys = Object.keys(geos[0].attributes).sort().join();
          if (geos.every((x) => Object.keys(x.attributes).sort().join() === keys)) {
            geo = mergeSafe(geos) ?? geos[0];
            if (geo === geos[0]) for (const x of geos.slice(1)) parts.push({ geo: x, mat: mat.clone() });
          } else for (const x of geos.slice(1)) parts.push({ geo: x, mat: mat.clone() });
        }
        geo.computeBoundingSphere();
        parts.push({ geo, mat: mat.clone() }); // never share a material between Mesh and InstancedMesh
      }
      const h = Number((root.userData as { h?: unknown }).h);
      if (h > 0) this.h[p] = h;
      else { const b = new THREE.Box3().setFromObject(root); this.h[p] = Math.max(0.05, b.max.y - b.min.y); }
      this.setParts(p, parts);
      any = true;
    }
    if (any) this.source = 'glb';
    return any;
  }

  begin(): void { for (const p of PRODUCT_IDS) this.n[p] = 0; }

  add(p: ProductId, m: THREE.Matrix4): void {
    const i = this.n[p];
    if (i >= CAP) return;
    for (const im of this.meshes[p]) im.setMatrixAt(i, m);
    this.n[p] = i + 1;
  }

  end(): void {
    for (const p of PRODUCT_IDS) {
      const n = this.n[p];
      for (const im of this.meshes[p]) {
        const was = im.count;
        im.count = n;
        im.visible = n > 0;
        if (n > 0 || was > 0) uploadInstances(im, n);
      }
    }
  }

  /** Icon builder: the product's meshes (shared geometry, own material clone) under `g`. */
  iconInto(p: ProductId, g: THREE.Group): void {
    for (const part of this.parts[p]) g.add(new THREE.Mesh(part.geo, part.mat === this.mat ? kitMaterial() : part.mat));
  }

  /** Every instanced mesh (warm-up: drawn once with one instance). */
  all(): THREE.InstancedMesh[] { return PRODUCT_IDS.flatMap((p) => this.meshes[p]); }
}

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
function mergeSafe(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  try { return mergeGeometries(geos, false); } catch { return null; }
}
