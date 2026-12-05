// Burger Plaza buy pads (visual): one InstancedMesh decal for every pad (rounded rectangle with a frame, gold corner
// brackets, soft glow, a fill that runs round the frame clockwise as the deposit grows, a dwell flash, a locked
// dashed look) and pooled 3D coins that fly from the player into a draining pad. One draw call each. The price
// plate and the business badge are DOM tags (TownUI). When plaza.glb brings `prop_pad_big` / `prop_pad_mini`,
// their frames are instanced under the decal and the decal switches to overlay mode (fill + glow only).

import * as THREE from 'three';

const VS = /* glsl */`
attribute vec2 aSize;
attribute vec4 aState;
varying vec2 vP;
varying vec2 vHalf;
varying vec4 vState;
void main() {
  vHalf = aSize * 0.5;
  vP = (uv - 0.5) * aSize;
  vState = aState;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

// aState: x = fill 0..1, y = dwell 0..1, z = mode (0 ready, 1 partial, 2 locked, 3 broke, 4 hidden), w = flash 0..1
const FS = /* glsl */`
uniform float uTime;
uniform float uOverlay;
varying vec2 vP;
varying vec2 vHalf;
varying vec4 vState;
float sdRR(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  float mode = vState.z;
  if (mode > 3.5) discard;
  vec2 hb = vHalf - 0.12;
  float d = sdRR(vP, hb, 0.38);
  float aa = fwidth(d) * 1.2;
  bool locked = mode > 1.5 && mode < 2.5;
  // perimeter parameter, clockwise from the top-left corner (top = north = screen up)
  float W = 2.0 * hb.x, H = 2.0 * hb.y, P = 2.0 * (W + H);
  float dx = hb.x - abs(vP.x), dy = hb.y - abs(vP.y);
  float s;
  if (dy < dx) s = vP.y > 0.0 ? (vP.x + hb.x) : (W + H + (hb.x - vP.x));
  else s = vP.x > 0.0 ? (W + (hb.y - vP.y)) : (2.0 * W + H + (vP.y + hb.y));
  float u = s / P;
  vec3 gold = vec3(1.0, 0.80, 0.22);
  vec3 cream = vec3(1.0, 0.97, 0.88);
  vec3 green = vec3(0.24, 0.84, 0.36);
  float frame = smoothstep(-0.30 - aa, -0.30 + aa, d) * (1.0 - smoothstep(-0.08 - aa, -0.08 + aa, d));
  float field = 1.0 - smoothstep(-0.36 - aa, -0.36 + aa, d);
  float glow = (1.0 - smoothstep(-0.05, 0.22, d)) * smoothstep(-0.12, 0.0, d);
  // corner brackets: thick L marks hugging the corners
  vec2 c = abs(vP) - (vHalf - 0.06);
  float corner = step(-0.62, c.x) * step(-0.62, c.y) * smoothstep(0.02 + aa, 0.02 - aa, d) * (1.0 - smoothstep(-0.17 - aa, -0.17 + aa, d));
  float pulse = 0.5 + 0.5 * sin(uTime * 4.2);
  vec3 col; float a;
  if (locked) {
    float dash = step(0.5, fract(u * 22.0));
    col = mix(vec3(0.94, 0.95, 0.97), vec3(0.55, 0.58, 0.64), frame);
    a = frame * dash * 0.85 + field * 0.30 + corner * 0.6;
    col = mix(col, vec3(0.62, 0.65, 0.70), corner);
  } else {
    float fillOn = step(u, vState.x) * frame;
    vec3 frameCol = mode < 0.5 ? mix(cream, gold, 0.35) : cream;
    col = mix(vec3(1.0), frameCol, frame);
    col = mix(col, green, fillOn);
    col = mix(col, gold, corner);
    float fieldA = 0.42 + vState.y * 0.35 + vState.w * 0.4;
    col = mix(col, mix(vec3(1.0), vec3(1.0, 0.95, 0.7), vState.y + vState.w), field * (1.0 - frame));
    float g = glow * (mode < 0.5 ? 0.55 + 0.35 * pulse : 0.35) + vState.w * glow;
    a = max(max(frame * 0.95, corner), field * fieldA * (1.0 - uOverlay));
    col = mix(col, gold, glow * (1.0 - frame));
    a = max(a, g);
    if (uOverlay > 0.5) a = max(fillOn, g) * (fillOn > 0.0 ? 1.0 : 0.8);
  }
  gl_FragColor = vec4(col, a);
}`;

export interface PadSlot {
  x: number; z: number; w: number; d: number; big?: boolean;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpE = new THREE.Euler();
const tmpBox = new THREE.Box3();
const tmpSz = { w: 0, d: 0 };
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

export class PadDecals {
  readonly mesh: THREE.InstancedMesh;
  private size: THREE.InstancedBufferAttribute;
  private state: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private frames: THREE.InstancedMesh[] = [];
  readonly n: number;
  private slots: PadSlot[];
  private squash: Float32Array;
  private squashV: Float32Array;

  constructor(slots: PadSlot[], y: number) {
    this.n = slots.length;
    this.slots = slots;
    const g = new THREE.PlaneGeometry(1, 1);
    this.size = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 2), 2);
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4);
    this.state.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSize', this.size);
    g.setAttribute('aState', this.state);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uOverlay: { value: 0 } } });
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.n);
    this.mesh.name = 'padDecals';
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    this.squash = new Float32Array(this.n);
    this.squashV = new Float32Array(this.n);
    this.y = y;
    this.relayout(slots);
  }

  private y: number;
  /** Overlay mode: the GLB pads' fill track [w, d, ringWidth, depth] (big, mini) and the frame base y. */
  private track: [number[] | null, number[] | null] = [null, null];
  private frameY = 0;

  private isBig(s: PadSlot): boolean { return s.big ?? s.w >= 3.6; }

  /** Decal size: the pad + margin, or (overlay) so that the shader's frame band runs along the GLB fill track. */
  private sizeOf(s: PadSlot, out: { w: number; d: number }): void {
    const t = this.frames.length ? this.track[this.isBig(s) ? 0 : 1] : null;
    if (t) { out.w = t[0] + 0.62; out.d = t[1] + 0.62; } else { out.w = s.w + 0.3; out.d = s.d + 0.3; }
  }

  relayout(slots: PadSlot[]): void {
    this.slots = slots;
    for (let i = 0; i < this.n; i++) {
      this.sizeOf(slots[i], tmpSz);
      this.size.setXY(i, tmpSz.w, tmpSz.d);
      this.place(i);
    }
    this.size.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const f of this.frames) this.placeFrames(f);
  }

  private place(i: number): void {
    const s = this.slots[i];
    const k = 1 - this.squash[i] * 0.07;
    this.sizeOf(s, tmpSz);
    tmpM.compose(tmpP.set(s.x, this.y, s.z), FLAT, tmpS.set(tmpSz.w * k, tmpSz.d * k, 1));
    this.mesh.setMatrixAt(i, tmpM);
  }

  /** Instances plaza.glb pad frames (big / mini templates by pad size) under the decal; the decal turns overlay. */
  useFrames(big: THREE.Object3D | null, mini: THREE.Object3D | null, parent: THREE.Object3D, padY = 0.03): void {
    for (const f of this.frames) f.removeFromParent();
    this.frames = [];
    this.frameY = padY;
    let top = 0, depth = 0.1;
    const make = (tpl: THREE.Object3D | null, isBig: boolean) => {
      if (!tpl) return;
      tpl.updateMatrixWorld(true);
      const tr = (tpl.userData as { track?: unknown }).track;
      if (Array.isArray(tr) && tr.length >= 4 && tr.every((v) => Number.isFinite(Number(v)))) { this.track[isBig ? 0 : 1] = tr.map(Number); depth = Number(tr[3]); }
      // the fill runs on the glowing track strip (glow primitive), just above it
      tpl.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material) || !/glow/.test(m.material.name)) return;
        tmpBox.setFromObject(m);
        top = Math.max(top, tmpBox.max.y);
      });
      tpl.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        const im = new THREE.InstancedMesh(m.geometry, m.material, this.n);
        im.userData = { big: isBig, local: m.matrixWorld.clone() };
        im.receiveShadow = true;
        parent.add(im);
        this.frames.push(im);
        this.placeFrames(im);
      });
    };
    make(big, true);
    make(mini, false);
    this.mat.uniforms.uOverlay.value = this.frames.length ? 1 : 0;
    // the fill glows over the track strip
    if (this.frames.length) { this.y = padY + (top > 0 ? top + 0.006 : 0.1 - depth + 0.02); this.relayout(this.slots); }
  }

  private placeFrames(im: THREE.InstancedMesh): void {
    const big = im.userData.big as boolean, local = im.userData.local as THREE.Matrix4;
    let c = 0;
    for (let i = 0; i < this.n; i++) {
      const s = this.slots[i];
      if (this.isBig(s) !== big) continue;
      tmpM.makeTranslation(s.x, this.frameY, s.z).multiply(local);
      im.setMatrixAt(c++, tmpM);
    }
    im.count = c;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
  }

  /** fill 0..1, dwell 0..1, mode (0 ready, 1 partial, 2 locked, 3 broke, 4 hidden). */
  set(i: number, fill: number, dwell: number, mode: number): void {
    const a = this.state.array as Float32Array;
    a[i * 4] = fill; a[i * 4 + 1] = dwell; a[i * 4 + 2] = mode;
    this.state.needsUpdate = true;
  }

  /** Coin landed / stepped on: field flash + a squash kick. */
  kick(i: number, flash = 0.6, squash = 0.6): void {
    const a = this.state.array as Float32Array;
    a[i * 4 + 3] = Math.max(a[i * 4 + 3], flash);
    this.squashV[i] += squash * 8;
  }

  update(dt: number, time: number): void {
    this.mat.uniforms.uTime.value = time;
    const a = this.state.array as Float32Array;
    let moved = false;
    const k = 1 - Math.exp(-dt / 0.12);
    // squash: damped spring toward 0 (ω 22, ζ 0.45)
    const w = 22, z = 0.45, h = Math.min(dt, 1 / 30);
    for (let i = 0; i < this.n; i++) {
      if (a[i * 4 + 3] > 0) { a[i * 4 + 3] -= a[i * 4 + 3] * k; if (a[i * 4 + 3] < 0.01) a[i * 4 + 3] = 0; this.state.needsUpdate = true; }
      if (this.squash[i] !== 0 || this.squashV[i] !== 0) {
        this.squashV[i] += (-w * w * this.squash[i] - 2 * z * w * this.squashV[i]) * h;
        this.squash[i] += this.squashV[i] * h;
        if (Math.abs(this.squash[i]) < 1e-3 && Math.abs(this.squashV[i]) < 1e-2) { this.squash[i] = 0; this.squashV[i] = 0; }
        this.place(i);
        moved = true;
      }
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- coins into the pad

interface Coin { on: boolean; t: number; dur: number; x0: number; y0: number; z0: number; x1: number; z1: number; h: number; spin: number; pad: number }

export class PadCoins {
  readonly mesh: THREE.InstancedMesh;
  private coins: Coin[] = [];
  /** Called when a coin lands (pad index, x, z). */
  onLand: ((pad: number, x: number, z: number) => void) | null = null;

  constructor(cap = 48) {
    const g = new THREE.CylinderGeometry(0.19, 0.19, 0.06, 18);
    g.rotateX(Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: '#ffc93c', metalness: 0.55, roughness: 0.3, emissive: '#5a3a00', emissiveIntensity: 0.25 });
    this.mesh = new THREE.InstancedMesh(g, m, cap);
    this.mesh.name = 'padCoins';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < cap; i++) this.coins.push({ on: false, t: 0, dur: 0.42, x0: 0, y0: 0, z0: 0, x1: 0, z1: 0, h: 1, spin: 0, pad: 0 });
  }

  /** Uses plaza.glb `prop_coin` (first mesh) instead of the cylinder. */
  useTemplate(tpl: THREE.Object3D): void {
    let mesh: THREE.Mesh | null = null;
    tpl.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
    if (!mesh) return;
    const m = mesh as THREE.Mesh;
    if (Array.isArray(m.material)) return;
    this.mesh.geometry = m.geometry;
    this.mesh.material = m.material;
  }

  launch(x0: number, y0: number, z0: number, x1: number, z1: number, pad: number): void {
    const c = this.coins.find((q) => !q.on);
    if (!c) return;
    c.on = true; c.t = 0; c.pad = pad;
    c.x0 = x0 + (Math.random() - 0.5) * 0.3; c.y0 = y0; c.z0 = z0 + (Math.random() - 0.5) * 0.3;
    c.x1 = x1 + (Math.random() - 0.5) * 0.9; c.z1 = z1 + (Math.random() - 0.5) * 0.5;
    c.dur = 0.38 + Math.random() * 0.1;
    c.h = 0.9 + Math.random() * 0.6;
    c.spin = (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 6);
  }

  clear(): void { for (const c of this.coins) c.on = false; this.mesh.count = 0; }

  update(dt: number): void {
    let n = 0;
    for (const c of this.coins) {
      if (!c.on) continue;
      c.t += dt / c.dur;
      if (c.t >= 1) { c.on = false; this.onLand?.(c.pad, c.x1, c.z1); continue; }
      const k = c.t, e = k * (2 - k);
      const x = c.x0 + (c.x1 - c.x0) * e, z = c.z0 + (c.z1 - c.z0) * e;
      const y = c.y0 + (0.12 - c.y0) * k * k + Math.sin(k * Math.PI) * c.h;
      tmpQ.setFromEuler(tmpE.set(0.4, c.spin * c.t, 0));
      const s = k < 0.12 ? k / 0.12 : 1;
      tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(s, s, s));
      this.mesh.setMatrixAt(n++, tmpM);
    }
    this.mesh.count = n;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
