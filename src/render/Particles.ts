// Pooled particle systems: each is a single InstancedMesh with SoA state, zero per-frame allocation.

import * as THREE from 'three';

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

export class ParticleSystem {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private head = 0;
  private p: Float32Array; private v: Float32Array; private c: Float32Array;
  private life: Float32Array; private maxLife: Float32Array; private size: Float32Array;
  private grav: Float32Array; private drag: Float32Array; private grow: Float32Array; private rot: Float32Array;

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
    this.n = capacity;
  }

  emit(o: EmitOpts): void {
    const i = this.head;
    this.head = (this.head + 1) % this.n;
    this.p[i * 3] = o.x; this.p[i * 3 + 1] = o.y; this.p[i * 3 + 2] = o.z;
    this.v[i * 3] = o.vx ?? 0; this.v[i * 3 + 1] = o.vy ?? 0; this.v[i * 3 + 2] = o.vz ?? 0;
    tmpC.set(o.color ?? 0xffffff);
    this.c[i * 3] = tmpC.r; this.c[i * 3 + 1] = tmpC.g; this.c[i * 3 + 2] = tmpC.b;
    this.life[i] = this.maxLife[i] = o.life ?? 0.6;
    this.size[i] = o.size ?? 0.1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.grow[i] = o.grow ?? 0;
    this.rot[i] = Math.random() * 6.28;
  }

  update(dt: number): void {
    let k = 0;
    const m = this.mesh;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) continue;
      const d = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d - this.grav[i] * dt; this.v[i * 3 + 2] *= d;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      const g = this.grow[i];
      const s = this.size[i] * (g > 0 ? (1 + g * t) * Math.min(1, (1 - t) * 3) : Math.min(1, (1 - t) * 2.2) * Math.min(1, t * 8 + 0.4));
      this.rot[i] += dt * 3;
      tmpP.set(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]);
      tmpQ.setFromEuler(tmpE.set(this.rot[i], this.rot[i] * 0.7, 0));
      tmpS.set(s, s, s);
      tmpM.compose(tmpP, tmpQ, tmpS);
      m.setMatrixAt(k, tmpM);
      tmpC.setRGB(this.c[i * 3], this.c[i * 3 + 1], this.c[i * 3 + 2]);
      m.setColorAt(k, tmpC);
      k++;
    }
    m.count = k;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
  }
}

export class Particles {
  solid: ParticleSystem;
  smoke: ParticleSystem;
  glow: ParticleSystem;

  constructor(scene: THREE.Scene) {
    this.solid = new ParticleSystem(scene, new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.5 }), 600, false);
    this.smoke = new ParticleSystem(scene, new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false }), 260);
    this.glow = new ParticleSystem(scene, new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 500);
  }

  update(dt: number): void {
    this.solid.update(dt);
    this.smoke.update(dt);
    this.glow.update(dt);
  }

  clear(): void {
    this.solid.clear(); this.smoke.clear(); this.glow.clear();
  }

  burst(x: number, y: number, z: number, color: THREE.ColorRepresentation, count = 10, speed = 3, size = 0.08): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      this.solid.emit({
        x, y, z,
        vx: Math.cos(a) * speed * (0.4 + Math.random()), vy: speed * (0.6 + up), vz: Math.sin(a) * speed * (0.4 + Math.random()),
        size: size * (0.6 + Math.random() * 0.8), color, life: 0.5 + Math.random() * 0.3, gravity: 14, drag: 1.5,
      });
    }
  }

  sparkle(x: number, y: number, z: number, color: THREE.ColorRepresentation = '#fff3a0', count = 8, speed = 2.5): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this.glow.emit({
        x, y, z, vx: Math.cos(a) * speed, vy: (Math.random() - 0.2) * speed, vz: Math.sin(a) * speed,
        size: 0.06 + Math.random() * 0.06, color, life: 0.35 + Math.random() * 0.25, drag: 4,
      });
    }
  }

  puff(x: number, y: number, z: number, color: THREE.ColorRepresentation = '#dddddd', count = 3, size = 0.25): void {
    for (let i = 0; i < count; i++) {
      this.smoke.emit({
        x: x + (Math.random() - 0.5) * 0.6, y, z: z + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 0.6, vy: 1.4 + Math.random(), vz: (Math.random() - 0.5) * 0.6,
        size: size * (0.7 + Math.random() * 0.6), color, life: 0.9 + Math.random() * 0.5, grow: 1.6, drag: 1,
      });
    }
  }
}
