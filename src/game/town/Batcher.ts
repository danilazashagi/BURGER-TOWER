// Repeated GLB figures and cars (staff and queues inside business stages, pedestrians, traffic) drawn as one
// InstancedMesh per (geometry, material). Each frame the instance matrices are rewritten from the tracked nodes,
// so the scene graph (stage toggles, build pops, agent holders) still drives them. Ported from the Empire screen.

import * as THREE from 'three';
import { INSTANCED_DEPTH, uploadInstances } from '../../render/geo';

const tmpM = new THREE.Matrix4();
const tmpM2 = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

function chainVisible(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

interface BatchSlot { geo: THREE.BufferGeometry; mat: THREE.Material; cap: number; n: number; mesh: THREE.InstancedMesh | null; shadow: boolean }
interface BatchItem { node: THREE.Object3D; start: THREE.Object3D | null; parts: Array<{ slot: BatchSlot; local: THREE.Matrix4 }>; idle: number; phase: number }

export class Batcher {
  private slots = new Map<string, BatchSlot>();
  private items: BatchItem[] = [];
  private built = false;
  /** Cloned materials (instanced copies keep one program per material kind). */
  private inst = new Map<THREE.Material, THREE.Material>();
  /** World window [minX, minZ, maxX, maxZ]: items outside it are skipped (main and shadow pass). */
  private win = [-Infinity, -Infinity, Infinity, Infinity];
  constructor(private parent: THREE.Object3D) {}

  get isBuilt(): boolean { return this.built; }

  /**
   * `node`: transform + visibility; `src`: meshes to draw (its own meshes are hidden when src === node).
   * `idle` > 0 adds a small idle bob/sway (people). Must be called before build().
   */
  add(node: THREE.Object3D, src: THREE.Object3D, idle = 0, shadow = true): void {
    if (this.built) return;
    src.updateWorldMatrix(true, true);
    const inv = tmpM.copy(src.matrixWorld).invert();
    const parts: BatchItem['parts'] = [];
    src.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const key = `${m.geometry.uuid}|${m.material.uuid}`;
      let slot = this.slots.get(key);
      if (!slot) { slot = { geo: m.geometry, mat: m.material, cap: 0, n: 0, mesh: null, shadow }; this.slots.set(key, slot); }
      slot.cap++;
      parts.push({ slot, local: new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld) });
      if (src === node) m.visible = false;
    });
    if (!parts.length) return;
    const start = (node as THREE.Mesh).isMesh ? node.parent : node;
    this.items.push({ node, start, parts, idle, phase: this.items.length * 1.37 });
  }

  build(): void {
    this.built = true;
    for (const s of this.slots.values()) {
      let mat = this.inst.get(s.mat);
      if (!mat) { mat = s.mat.clone(); this.inst.set(s.mat, mat); }
      const m = new THREE.InstancedMesh(s.geo, mat, Math.max(1, s.cap));
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = s.shadow;
      m.customDepthMaterial = INSTANCED_DEPTH;
      m.receiveShadow = true;
      m.count = 0; // culled by the instances' bounding sphere (recomputed each update), shadow pass included
      s.mesh = m;
      this.parent.add(m);
    }
  }

  /** Only items inside this world rectangle are drawn (the town's view window incl. its shadow margin). */
  setWindow(x0: number, z0: number, x1: number, z1: number): void {
    const w = this.win;
    w[0] = x0; w[1] = z0; w[2] = x1; w[3] = z1;
  }

  /** Call after the scene's world matrices are current. */
  update(t: number): void {
    if (!this.built) return;
    for (const s of this.slots.values()) s.n = 0;
    for (const it of this.items) {
      const e = it.node.matrixWorld.elements, w = this.win;
      if (e[12] < w[0] || e[12] > w[2] || e[14] < w[1] || e[14] > w[3]) continue;
      if (!chainVisible(it.start)) continue;
      let base = it.node.matrixWorld;
      if (it.idle) {
        const k = t * 2.2 + it.phase;
        tmpQ.setFromAxisAngle(UP, Math.sin(k * 0.5) * 0.22 * it.idle);
        tmpS.set(0, Math.max(0, Math.sin(k * 1.6)) * 0.08 * it.idle, 0);
        tmpM2.compose(tmpS, tmpQ, ONE);
        base = tmpM2.premultiply(it.node.matrixWorld);
      }
      for (const p of it.parts) p.slot.mesh!.setMatrixAt(p.slot.n++, tmpM.multiplyMatrices(base, p.local));
    }
    for (const s of this.slots.values()) {
      const m = s.mesh!;
      m.count = s.n;
      m.visible = s.n > 0;
      if (s.n > 0) { uploadInstances(m, s.n); m.computeBoundingSphere(); }
    }
  }

  /** Removes the instanced meshes (a rebuild after a GLB swap creates new ones). */
  dispose(): void {
    for (const s of this.slots.values()) if (s.mesh) { this.parent.remove(s.mesh); s.mesh.dispose(); }
    this.slots.clear();
    this.items.length = 0;
    this.built = false;
  }
}
