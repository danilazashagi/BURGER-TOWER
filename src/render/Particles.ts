// Pooled particle systems: each is a single InstancedMesh with SoA state, zero per-frame allocation.

import * as THREE from 'three';
import { uploadInstances } from './geo';

export interface EmitOpts {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  size?: number;
  color?: THREE.ColorRepresentation | THREE.Color;
  life?: number;
  gravity?: number;
  drag?: number;
  /** >0 grows over life (smoke), <=0 shrinks (sparks). */
  grow?: number;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const colorCache = new Map<string, THREE.Color>();

/** Parses a CSS color once and caches it (avoids string parsing on every emit). */
export function col(c: THREE.ColorRepresentation | THREE.Color): THREE.Color {
  if (c instanceof THREE.Color) return c;
  if (typeof c !== 'string') return tmpC.set(c);
  let v = colorCache.get(c);
  if (!v) { v = new THREE.Color(c); colorCache.set(c, v); }
  return v;
}

const CONFETTI = ['#ff4b3e', '#ffd23f', '#2fcf5a', '#2f8cff', '#ff7ad9', '#ffffff'];
const STEAM = '#f4f1ee';
const DARK_SMOKE = '#3a3532';

export class ParticleSystem {
  readonly mesh: THREE.InstancedMesh;
  private head = 0;
  private p: Float32Array; private v: Float32Array; private c: Float32Array;
  private life: Float32Array; private maxLife: Float32Array; private size: Float32Array;
  private grav: Float32Array; private drag: Float32Array; private grow: Float32Array;
  private rot: Float32Array; private spin: Float32Array;

  constructor(scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, private capacity: number, shadows = false) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadows;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.p = new Float32Array(capacity * 3);
    this.v = new Float32Array(capacity * 3);
    this.c = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.rot = new Float32Array(capacity);
    this.spin = new Float32Array(capacity);
  }

  emit(o: EmitOpts): void {
    const c = col(o.color ?? 0xffffff);
    this.emitRaw(o.x, o.y, o.z, o.vx ?? 0, o.vy ?? 0, o.vz ?? 0, o.size ?? 0.1, c, o.life ?? 0.6, o.gravity ?? 0, o.drag ?? 0, o.grow ?? 0);
  }

  /** Allocation-free emit for hot paths. */
  emitRaw(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, color: THREE.Color,
    life: number, gravity = 0, drag = 0, grow = 0, spin = 3): void {
    const i = this.head;
    this.head = (this.head + 1) % this.capacity;
    const i3 = i * 3;
    this.p[i3] = x; this.p[i3 + 1] = y; this.p[i3 + 2] = z;
    this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;
    this.c[i3] = color.r; this.c[i3 + 1] = color.g; this.c[i3 + 2] = color.b;
    this.life[i] = this.maxLife[i] = life;
    this.size[i] = size;
    this.grav[i] = gravity;
    this.drag[i] = drag;
    this.grow[i] = grow;
    this.rot[i] = Math.random() * 6.28;
    this.spin[i] = spin;
  }

  update(dt: number): void {
    let k = 0;
    const m = this.mesh;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) continue;
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.v[i3] *= d; this.v[i3 + 1] = this.v[i3 + 1] * d - this.grav[i] * dt; this.v[i3 + 2] *= d;
      this.p[i3] += this.v[i3] * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += this.v[i3 + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      const g = this.grow[i];
      const s = this.size[i] * (g > 0 ? (1 + g * t) * Math.min(1, (1 - t) * 3) * Math.min(1, t * 10 + 0.3) : Math.min(1, (1 - t) * 2.2) * Math.min(1, t * 8 + 0.4));
      this.rot[i] += dt * this.spin[i];
      tmpP.set(this.p[i3], this.p[i3 + 1], this.p[i3 + 2]);
      tmpQ.setFromEuler(tmpE.set(this.rot[i], this.rot[i] * 0.7, this.rot[i] * 0.31));
      tmpS.set(s, s, s);
      tmpM.compose(tmpP, tmpQ, tmpS);
      m.setMatrixAt(k, tmpM);
      tmpC.setRGB(this.c[i3], this.c[i3 + 1], this.c[i3 + 2]);
      m.setColorAt(k, tmpC);
      k++;
    }
    m.count = k;
    m.visible = k > 0; // empty systems: no state changes / uniform uploads in the render loop
    if (k > 0) uploadInstances(m, k);
  }

  clear(): void {
    this.life.fill(0);
  }
}

export class Particles {
  solid: ParticleSystem;
  smoke: ParticleSystem;
  glow: ParticleSystem;
  /** Flat paper confetti (one draw call). */
  confetti: ParticleSystem;

  constructor(scene: THREE.Scene) {
    this.solid = new ParticleSystem(scene, new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.5 }), 700, false);
    this.smoke = new ParticleSystem(scene, new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false }), 380);
    this.glow = new ParticleSystem(scene, new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 560);
    this.confetti = new ParticleSystem(scene, new THREE.PlaneGeometry(1, 0.6),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 240);
  }

  update(dt: number): void {
    this.solid.update(dt);
    this.smoke.update(dt);
    this.glow.update(dt);
    this.confetti.update(dt);
  }

  clear(): void {
    this.solid.clear(); this.smoke.clear(); this.glow.clear(); this.confetti.clear();
  }

  burst(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color, count = 10, speed = 3, size = 0.08): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      this.solid.emitRaw(x, y, z,
        Math.cos(a) * speed * (0.4 + Math.random()), speed * (0.6 + up), Math.sin(a) * speed * (0.4 + Math.random()),
        size * (0.6 + Math.random() * 0.8), c, 0.5 + Math.random() * 0.3, 14, 1.5);
    }
  }

  /** Flat radial spray of crumbs (landing splats, debris bounces). */
  crumbs(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color, count = 6, speed = 2.2, size = 0.05): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.5 + Math.random() * 0.7);
      this.solid.emitRaw(x + Math.cos(a) * 0.3, y, z + Math.sin(a) * 0.3, Math.cos(a) * sp, 1 + Math.random() * 1.6, Math.sin(a) * sp,
        size * (0.6 + Math.random() * 0.8), c, 0.35 + Math.random() * 0.25, 16, 2, 0, 9);
    }
  }

  sparkle(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color = '#fff3a0', count = 8, speed = 2.5): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this.glow.emitRaw(x, y, z, Math.cos(a) * speed, (Math.random() - 0.2) * speed, Math.sin(a) * speed,
        0.06 + Math.random() * 0.06, c, 0.35 + Math.random() * 0.25, 0, 4);
    }
  }

  /** Horizontal ring of sparkles (landing "ding", gate flash). */
  ring(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color, count = 16, speed = 4, size = 0.08): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      this.glow.emitRaw(x, y, z, Math.cos(a) * speed, 0.3 + Math.random() * 0.6, Math.sin(a) * speed,
        size * (0.8 + Math.random() * 0.5), c, 0.32 + Math.random() * 0.12, 0, 5.5);
    }
  }

  puff(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color = '#dddddd', count = 3, size = 0.25): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      this.smoke.emitRaw(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.6, 1.4 + Math.random(), (Math.random() - 0.5) * 0.6,
        size * (0.7 + Math.random() * 0.6), c, 0.9 + Math.random() * 0.5, 0, 1, 1.6);
    }
  }

  /** Low expanding dust ring (landings, box drop). */
  dust(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color = '#fff4e0', count = 6, radius = 0.6, size = 0.12): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 1.6 + Math.random() * 1.2;
      this.smoke.emitRaw(x + Math.cos(a) * radius, y, z + Math.sin(a) * radius, Math.cos(a) * sp, 0.25 + Math.random() * 0.4, Math.sin(a) * sp,
        size * (0.7 + Math.random() * 0.6), c, 0.32 + Math.random() * 0.15, 0, 5, 1.4);
    }
  }

  /** Gentle white steam rising from hot food. */
  steam(x: number, y: number, z: number, count = 1, size = 0.16, spread = 0.7): void {
    const c = col(STEAM);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = spread * (0.6 + Math.random() * 0.4);
      this.smoke.emitRaw(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * 0.25, 0.9 + Math.random() * 0.7, Math.sin(a) * 0.25,
        size * (0.7 + Math.random() * 0.6), c, 0.7 + Math.random() * 0.4, -0.6, 1.2, 1.8, 1);
    }
  }

  /** Dark smoke from burnt food. */
  darkSmoke(x: number, y: number, z: number, count = 1, size = 0.2, spread = 0.6): void {
    const c = col(DARK_SMOKE);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = spread * Math.random();
      this.smoke.emitRaw(x + Math.cos(a) * r, y, z + Math.sin(a) * r, (Math.random() - 0.5) * 0.4, 1.1 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4,
        size * (0.7 + Math.random() * 0.6), c, 0.9 + Math.random() * 0.5, -0.4, 1, 2.0, 1);
    }
  }

  /** Hot grease spits / embers: short arcs with gravity. */
  grease(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color = '#ffb347', count = 6, speed = 3, spread = 0.7): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.glow.emitRaw(x + Math.cos(a) * spread, y, z + Math.sin(a) * spread, Math.cos(a) * sp, 1.5 + Math.random() * speed, Math.sin(a) * sp,
        0.035 + Math.random() * 0.035, c, 0.3 + Math.random() * 0.25, 14, 0.8);
    }
  }

  /** Falling drips (melted cheese / sauce) from a disc edge. */
  drips(x: number, y: number, z: number, color: THREE.ColorRepresentation | THREE.Color, count = 3, radius = 0.75, size = 0.05): void {
    const c = col(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this.solid.emitRaw(x + Math.cos(a) * radius, y, z + Math.sin(a) * radius, Math.cos(a) * 0.4, -0.2, Math.sin(a) * 0.4,
        size * (0.7 + Math.random() * 0.6), c, 0.45 + Math.random() * 0.2, 9, 0.5, 0, 1);
    }
  }

  /** Paper confetti fountain. */
  confettiBurst(x: number, y: number, z: number, count = 40, speed = 6): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.65);
      this.confetti.emitRaw(x, y, z, Math.cos(a) * sp * 0.6, speed * (0.7 + Math.random() * 0.6), Math.sin(a) * sp * 0.6,
        0.09 + Math.random() * 0.05, col(CONFETTI[i % CONFETTI.length]), 1.4 + Math.random() * 0.6, 9, 2.6, 0, 6 + Math.random() * 8);
    }
  }
}
