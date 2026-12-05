// Burger Plaza map: the island zones (paving, walkways, lot plates, low toy walls, planters), the water, the gate
// walls between zones (they sink when a zone opens), lock boards and the Play stop. Two sources:
//  - procedural placeholder of plazaLayout.ts (one merged vertex-coloured mesh per zone, tile grout in the shader);
//  - plaza.glb (CONTRACT: zone<n>_ground / _wall / _decor / _gate_seg_<k> / _lockboard, water, empties) which
//    replaces the placeholder and overrides the layout from its empties.
// Every zone's materials share one program with a reveal uniform set: a locked zone is drawn grey and its colours
// flip in tile by tile from the gate during the opening moment. No allocations per frame.

import * as THREE from 'three';
import { addShadowProxy, type ProxyStats } from './ShadowProxy';
import { PLAZA_LAYOUT, type LotSpec, type PadSpec, type Rect, type WalkExtra, type WallRun } from '../../config/plazaLayout';
import { TOWN, ZONES, LOCKED_TINT, type ZoneId } from '../../config/town';
import type { BusinessId } from '../../config/economy';
import { canvasTexture, merge, paint } from '../../render/geo';

// ---------------------------------------------------------------- zone material (reveal + tile grout)

export interface ZoneUniforms {
  uOpen: { value: number };
  uRevealC: { value: THREE.Vector2 };
  uRevealR: { value: number };
  uGrey: { value: THREE.Color };
  uTime: { value: number };
}

function zoneUniforms(): ZoneUniforms {
  return { uOpen: { value: 0 }, uRevealC: { value: new THREE.Vector2() }, uRevealR: { value: -1e3 }, uGrey: { value: new THREE.Color(LOCKED_TINT) }, uTime: { value: 0 } };
}

/**
 * Injects the reveal (grey ↔ colour per 2 m tile, around uRevealC within uRevealR) and, when `tiles`, the grout
 * pattern driven by the `tile` vertex attribute (0 none, 1 = 1 m paving, 2 = 2 m walkway tiles). Same cache key
 * for every zone, so all zones share one program per base material kind.
 */
function injectReveal(mat: THREE.MeshStandardMaterial, u: ZoneUniforms, tiles: boolean): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlazaW;\n${tiles ? 'attribute float tile;\nvarying float vTile;' : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvPlazaW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${tiles ? 'vTile = tile;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vPlazaW;
${tiles ? 'varying float vTile;' : ''}
uniform float uOpen; uniform vec2 uRevealC; uniform float uRevealR; uniform vec3 uGrey; uniform float uTime;
float plazaHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${tiles ? `if (vTile > 0.5) {
  float s = vTile;
  vec2 q = vPlazaW.xz / s;
  vec2 f = abs(fract(q) - 0.5);
  float e = 0.5 - max(f.x, f.y);
  float w = fwidth(q.x) + fwidth(q.y);
  float g = 1.0 - smoothstep(0.018, 0.018 + w * 1.2, e);
  diffuseColor.rgb *= (1.0 - g * 0.11) * (1.0 + (plazaHash(floor(q)) - 0.5) * 0.035);
}` : ''}
{
  vec2 cell = floor(vPlazaW.xz * 0.5) * 2.0 + 1.0;
  float d = length(cell - uRevealC) + plazaHash(cell) * 2.0;
  float k = max(uOpen, clamp((uRevealR - d) * 0.6, 0.0, 1.0));
  float flash = (1.0 - abs(k * 2.0 - 1.0)) * step(uOpen, 0.5);
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 grey = uGrey * (0.72 + 0.36 * lum);
  diffuseColor.rgb = mix(grey, diffuseColor.rgb, k) + flash * 0.25;
}`);
  };
  mat.customProgramCacheKey = () => `plazaZone${tiles ? 'T' : ''}`;
}

// ---------------------------------------------------------------- geometry helpers

/** Paints a geometry and adds the `tile` attribute (merged zone meshes all carry it). */
function pt(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, tile = 0): THREE.BufferGeometry {
  const p = paint(g, color);
  const n = p.getAttribute('position').count;
  p.setAttribute('tile', new THREE.BufferAttribute(new Float32Array(n).fill(tile), 1));
  return p;
}

function rrShape(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  r = Math.min(r, w / 2, d / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Rounded-rect slab from y0 to y0 + h, centred at (cx, cz). */
function rrSlab(cx: number, cz: number, w: number, d: number, r: number, y0: number, h: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(rrShape(w, d, r), { depth: h, bevelEnabled: false, curveSegments: 5 });
  g.rotateX(-Math.PI / 2);
  g.translate(cx, y0, cz);
  return g;
}

function flat(x0: number, z0: number, x1: number, z1: number, y: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  return g;
}

/** Blocks of a wall run: [cx, cz, len, yaw] per block. */
function wallBlocks(run: WallRun, trimStart = 0.65, trimEnd = 0.65): Array<[number, number, number, number]> {
  const dx = run.x1 - run.x0, dz = run.z1 - run.z0;
  const L = Math.hypot(dx, dz);
  const ux = dx / L, uz = dz / L;
  const a = trimStart, b = L - trimEnd;
  const n = Math.max(1, Math.round((b - a) / TOWN.wall.block));
  const len = (b - a) / n;
  const yaw = Math.atan2(-dz, dx);
  const out: Array<[number, number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = a + (i + 0.5) * len;
    out.push([run.x0 + ux * t, run.z0 + uz * t, len, yaw]);
  }
  return out;
}

const WALL_H = TOWN.wall.h, WALL_T = TOWN.wall.t;

function pillarParts(parts: THREE.BufferGeometry[], x: number, z: number, wall: string, cap: string, dark: string, h = 1.25): void {
  parts.push(pt(new THREE.BoxGeometry(1.3, h + 0.4, 1.3).translate(x, (h + 0.4) / 2 - 0.4, z), wall));
  parts.push(pt(new THREE.BoxGeometry(1.5, 0.18, 1.5).translate(x, h + 0.09, z), cap));
  parts.push(pt(new THREE.SphereGeometry(0.36, 12, 8).translate(x, h + 0.52, z), dark));
}

function planterParts(parts: THREE.BufferGeometry[], x: number, z: number, r: number, pot: string): void {
  parts.push(pt(new THREE.CylinderGeometry(r, r * 0.86, 0.6, 14).translate(x, 0.3, z), pot));
  parts.push(pt(new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.1, 14).translate(x, 0.62, z), '#ffffff'));
  parts.push(pt(new THREE.SphereGeometry(r * 0.92, 12, 8).scale(1, 0.85, 1).translate(x, 0.95, z), '#5fc451'));
  parts.push(pt(new THREE.SphereGeometry(r * 0.5, 10, 6).translate(x + r * 0.35, 1.3, z - r * 0.2), '#7bd65e'));
}

function gardenParts(parts: THREE.BufferGeometry[], x: number, z: number, r: number, rim: string): void {
  parts.push(pt(rrSlab(x, z, r * 2.2, r * 2.2, 1.4, 0, 0.22), rim));
  parts.push(pt(rrSlab(x, z, r * 2.2 - 0.7, r * 2.2 - 0.7, 1.1, 0, 0.26), '#8fd46a', 0));
  const trees: Array<[number, number, number]> = [[-0.45, -0.4, 1], [0.5, -0.3, 0.8], [0.05, 0.45, 0.9]];
  for (const [ox, oz, s] of trees) {
    const tx = x + ox * r, tz = z + oz * r;
    parts.push(pt(new THREE.CylinderGeometry(0.16 * s, 0.2 * s, 1.2 * s, 8).translate(tx, 0.26 + 0.6 * s, tz), '#9a6b45'));
    parts.push(pt(new THREE.SphereGeometry(1.0 * s, 12, 9).translate(tx, 0.26 + 1.7 * s, tz), '#5fc451'));
    parts.push(pt(new THREE.SphereGeometry(0.6 * s, 10, 7).translate(tx + 0.4 * s, 0.26 + 2.2 * s, tz + 0.2 * s), '#7bd65e'));
  }
  const flowers = ['#ff6b8b', '#ffd23f', '#ffffff', '#ff9f43'];
  for (let i = 0; i < 10; i++) {
    const a = i * 2.39996, rr = r * (0.25 + 0.5 * ((i * 0.37) % 1));
    parts.push(pt(new THREE.SphereGeometry(0.16, 6, 4).translate(x + Math.cos(a) * rr, 0.36, z + Math.sin(a) * rr), flowers[i % 4]));
  }
}

function boardParts(parts: THREE.BufferGeometry[], x: number, z: number): void {
  for (const sx of [-1.6, 1.6]) parts.push(pt(new THREE.BoxGeometry(0.22, 2.6, 0.22).translate(x + sx, 1.3, z), '#5d6270'));
  parts.push(pt(new THREE.BoxGeometry(4.2, 1.5, 0.16).translate(x, 2.35, z + 0.05), '#ffffff'));
  parts.push(pt(new THREE.BoxGeometry(4.0, 1.3, 0.04).translate(x, 2.35, z + 0.15), '#eef1f6'));
  // padlock
  parts.push(pt(new THREE.BoxGeometry(1.1, 0.9, 0.45).translate(x, 3.75, z + 0.2), '#ffc928'));
  parts.push(pt(new THREE.TorusGeometry(0.36, 0.1, 6, 14, Math.PI).translate(x, 4.2, z + 0.2), '#c9ced8'));
  parts.push(pt(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 10).rotateX(Math.PI / 2).translate(x, 3.7, z + 0.45), '#7a5a10'));
}

// ---------------------------------------------------------------- gate blocks (instanced, sink on open)

interface GateBlock { zone: ZoneId; x: number; z: number; len: number; yaw: number; delay: number; sink: number; dust: boolean; dark: boolean }

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- tile flips (opening moment)

interface Flip { on: boolean; x: number; z: number; t: number; zone: ZoneId }

export interface MapFx {
  dust(x: number, z: number, color: string): void;
  confetti(x: number, z: number): void;
}

export class PlazaMap {
  readonly group = new THREE.Group();
  /** Layout in use (procedural, overridden by plaza.glb empties). */
  readonly lots = new Map<BusinessId, LotSpec>();
  readonly pads = new Map<BusinessId, PadSpec>();
  readonly queues = new Map<BusinessId, Array<[number, number]>>();
  readonly zoneBounds = new Map<ZoneId, Rect>();
  readonly zoneCamera = new Map<ZoneId, Rect>();
  /** Gate centre of each closed-able zone (tag anchor, opening wave centre). */
  readonly boards = new Map<ZoneId, { x: number; z: number }>();
  /** Gate details (axis = wall direction, half = half opening, tagY = lock tag height). */
  readonly gateInfo = new Map<ZoneId, { x: number; z: number; axis: 'x' | 'z'; half: number; tagY: number; from: ZoneId }>();
  /** Gate wall AABBs: blocked while the zone is closed (plaza.glb `gateColliders`). */
  readonly gateColliders = new Map<ZoneId, Rect[]>();
  /** Walkable rects over the water (bridges, pier). */
  extras: WalkExtra[] = [];
  spawn = { ...PLAZA_LAYOUT.spawn };
  playStop = { ...PLAZA_LAYOUT.playStop };
  /** Static collision rects (decor, boards, GLB colliders); lots are added by the scene. */
  colliders: Rect[] = [];
  /** Templates from plaza.glb (prop_*), or empty. */
  readonly templates = new Map<string, THREE.Object3D>();
  source: 'procedural' | 'glb' = 'procedural';
  readonly uniforms = new Map<ZoneId, ZoneUniforms>();
  private zoneMeshes = new Map<ZoneId, THREE.Object3D[]>();
  /** Dev: wall + decor shadow proxy totals (source vs proxy triangles). */
  readonly shadowStats: ProxyStats = { srcTris: 0, proxyTris: 0, boxes: 0, keptTris: 0, prismTris: 0, ms: 0 };
  private boardsObj = new Map<ZoneId, THREE.Object3D>();
  private procedural = new THREE.Group();
  private gates: GateBlock[] = [];
  private gateBody: THREE.InstancedMesh;
  private gateCap: THREE.InstancedMesh;
  /** GLB gate segments (pivot at the base), or empty when the instanced placeholder is used. */
  private glbGates: Array<{ zone: ZoneId; o: THREE.Object3D; y0: number; delay: number; sink: number; dust: boolean }> = [];
  private water: THREE.Mesh;
  private waterU = { uTime: { value: 0 } };
  readonly playStopMesh: THREE.Mesh;
  private flips: Flip[] = [];
  private flipMesh: THREE.InstancedMesh;
  private flipCells: Uint8Array | null = null;
  /** Zones currently sinking their gates / revealing: t since the wave started. */
  private opening = new Map<ZoneId, { t: number; cx: number; cz: number; reveal: number; maxR: number }>();
  fx: MapFx | null = null;

  constructor() {
    this.group.name = 'plaza';
    for (const z of ZONES) this.uniforms.set(z.id, zoneUniforms());
    this.resetLayout();
    // water
    const W = PLAZA_LAYOUT.world;
    const wg = new THREE.PlaneGeometry(W[2] - W[0] + 260, W[3] - W[1] + 260, 1, 1);
    wg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshStandardMaterial({ color: '#34c3ee', roughness: 0.22, metalness: 0.05 });
    const wu = this.waterU;
    wm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, wu);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWaterW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWaterW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWaterW;\nuniform float uTime;')
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 p = vWaterW.xz * 0.11;
  float a = sin(p.x * 1.7 + uTime * 0.6 + sin(p.y * 1.3 + uTime * 0.4) * 1.6);
  float b = sin(p.y * 2.1 - uTime * 0.5 + sin(p.x * 0.9 - uTime * 0.3) * 1.8);
  float c = smoothstep(0.55, 1.0, a * b);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.95, 1.0), c * 0.35) * (0.96 + 0.06 * a);
}`);
    };
    wm.customProgramCacheKey = () => 'plazaWater';
    this.water = new THREE.Mesh(wg, wm);
    this.water.position.set((W[0] + W[2]) / 2, TOWN.waterY, (W[1] + W[3]) / 2);
    this.water.receiveShadow = true;
    this.water.name = 'water';
    this.group.add(this.water, this.procedural);
    this.buildProcedural();
    // gate blocks (instanced)
    for (const zl of PLAZA_LAYOUT.zones) {
      for (const g of zl.gate ? [zl.gate] : []) {
        const blocks = wallBlocks(g.run, 0.05, 0.05);
        const b = this.boards.get(zl.id)!;
        let i = 0;
        for (const [x, z, len, yaw] of blocks) {
          const dist = Math.hypot(x - b.x, z - b.z);
          this.gates.push({ zone: zl.id, x, z, len, yaw, delay: dist / 30, sink: 0, dust: false, dark: i++ % 2 === 1 });
        }
      }
    }
    const bodyG = new THREE.BoxGeometry(1, WALL_H + 0.4, WALL_T).translate(0, (WALL_H + 0.4) / 2 - 0.4, 0);
    const capG = new THREE.BoxGeometry(1, 0.16, WALL_T + 0.16).translate(0, WALL_H + 0.08, 0);
    const gm = new THREE.MeshStandardMaterial({ roughness: 0.55 });
    this.gateBody = new THREE.InstancedMesh(bodyG, gm, this.gates.length);
    this.gateCap = new THREE.InstancedMesh(capG, gm, this.gates.length);
    for (const im of [this.gateBody, this.gateCap]) { im.castShadow = true; im.receiveShadow = true; im.name = 'gates'; this.group.add(im); }
    this.updateGateMatrices();
    // tile flips
    const fg = new THREE.BoxGeometry(1.92, 0.06, 1.92);
    this.flipMesh = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ roughness: 0.6 }), 160);
    this.flipMesh.count = 0;
    this.flipMesh.frustumCulled = false;
    this.flipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flipMesh.setColorAt(0, tmpC.set('#ffffff'));
    this.group.add(this.flipMesh);
    for (let i = 0; i < 160; i++) this.flips.push({ on: false, x: 0, z: 0, t: 0, zone: 1 });
    // Play stop
    const stopTex = canvasTexture(256, 256, (c) => {
      c.beginPath(); c.arc(128, 128, 124, 0, Math.PI * 2); c.fillStyle = '#ffffff'; c.fill();
      c.beginPath(); c.arc(128, 128, 104, 0, Math.PI * 2); c.fillStyle = '#2fbf4f'; c.fill();
      c.beginPath(); c.arc(128, 128, 92, 0, Math.PI * 2); c.fillStyle = '#43c35a'; c.fill();
      c.beginPath(); c.moveTo(102, 78); c.lineTo(102, 178); c.lineTo(184, 128); c.closePath(); c.fillStyle = '#ffffff'; c.fill();
    });
    this.playStopMesh = new THREE.Mesh(new THREE.CircleGeometry(TOWN.playStopRadius, 40), new THREE.MeshBasicMaterial({ map: stopTex, transparent: true, depthWrite: false }));
    this.playStopMesh.rotation.x = -Math.PI / 2;
    this.playStopMesh.position.set(this.playStop.x, 0.05, this.playStop.z);
    this.playStopMesh.renderOrder = 2;
    this.group.add(this.playStopMesh);
  }

  private resetLayout(): void {
    const L = PLAZA_LAYOUT;
    for (const id of Object.keys(L.lots) as BusinessId[]) {
      this.lots.set(id, { ...L.lots[id] });
      this.pads.set(id, { ...L.pads[id] });
      this.queues.set(id, L.queues[id].map((q) => [q[0], q[1]] as [number, number]));
    }
    for (const z of L.zones) {
      this.zoneBounds.set(z.id, [...z.bounds] as Rect);
      this.zoneCamera.set(z.id, [...z.camera] as Rect);
      const g = z.gate;
      if (!g) continue;
      this.boards.set(z.id, { x: g.x, z: g.z });
      this.gateInfo.set(z.id, { x: g.x, z: g.z, axis: g.axis, half: g.half, tagY: g.tagY, from: g.from });
      const r = g.run, t = WALL_T / 2;
      this.gateColliders.set(z.id, [r.z0 === r.z1 ? [Math.min(r.x0, r.x1), r.z0 - t, Math.max(r.x0, r.x1), r.z0 + t] : [r.x0 - t, Math.min(r.z0, r.z1), r.x0 + t, Math.max(r.z0, r.z1)]]);
    }
    this.extras = L.extras.map((e) => ({ ...e, rect: [...e.rect] as Rect }));
  }

  // ------------------------------------------------------------ procedural placeholder

  private buildProcedural(): void {
    const L = PLAZA_LAYOUT;
    this.colliders = [];
    for (const zl of L.zones) {
      const T = ZONES[zl.id - 1].theme;
      const r = zl.rect;
      const parts: THREE.BufferGeometry[] = [];
      // island slab (its top hides under the floor) + paving
      parts.push(pt(rrSlab((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r[2] - r[0] + 1.4, r[3] - r[1] + 1.4, 1.6, -1.1, 1.08), '#f3e6cf'));
      parts.push(pt(flat(r[0], r[1], r[2], r[3], 0), T.floor, 1));
      // bridges / pier leading into this zone: plank deck + rails
      for (const e of L.extras) {
        if (e.zone !== zl.id) continue;
        const b = e.rect;
        parts.push(pt(rrSlab((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[2] - b[0], b[3] - b[1], 0.3, -0.5, 0.5), '#d9b48a', 0));
        parts.push(pt(flat(b[0] + 0.3, b[1], b[2] - 0.3, b[3], 0.005), T.walk, 1));
        for (const side of [0, 1]) {
          const rail = e.axis === 'x'
            ? new THREE.BoxGeometry(b[2] - b[0], 0.7, 0.22).translate((b[0] + b[2]) / 2, 0.35, side ? b[3] - 0.11 : b[1] + 0.11)
            : new THREE.BoxGeometry(0.22, 0.7, b[3] - b[1]).translate(side ? b[2] - 0.11 : b[0] + 0.11, 0.35, (b[1] + b[3]) / 2);
          parts.push(pt(rail, T.cap));
        }
      }
      // lot plates
      for (const lot of Object.values(L.lots)) {
        if (lot.zone !== zl.id) continue;
        const rr = lot.kind === 'big' ? 1.1 : 0.8;
        parts.push(pt(rrSlab(lot.x, lot.z, lot.w, lot.d, rr, 0, TOWN.lotY), T.rim));
        parts.push(pt(rrSlab(lot.x, lot.z, lot.w - 0.9, lot.d - 0.9, Math.max(0.3, rr - 0.45), 0, TOWN.lotY + 0.01), T.lotField));
      }
      // static walls + corner pillars
      for (const run of L.walls) {
        if (run.zone !== zl.id) continue;
        let i = 0;
        for (const [x, z, len, yaw] of wallBlocks(run)) {
          const q = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
          parts.push(pt(new THREE.BoxGeometry(len - 0.08, WALL_H + 0.4, WALL_T).translate(0, (WALL_H + 0.4) / 2 - 0.4, 0).applyMatrix4(q), i % 2 ? T.wallDark : T.wall));
          parts.push(pt(new THREE.BoxGeometry(len + 0.02, 0.16, WALL_T + 0.16).translate(0, WALL_H + 0.08, 0).applyMatrix4(q), T.cap));
          i++;
        }
      }
      for (const [x, z] of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]) pillarParts(parts, x, z, T.wall, T.cap, T.wallDark);
      // decor
      for (const d of L.decor) {
        if (d.zone !== zl.id) continue;
        if (d.kind === 'planter') planterParts(parts, d.x, d.z, d.r, T.cap);
        else gardenParts(parts, d.x, d.z, d.r, T.rim);
        const rr = d.kind === 'planter' ? d.r + 0.1 : d.r * 1.1;
        this.colliders.push([d.x - rr, d.z - rr, d.x + rr, d.z + rr]);
      }
      const geo = merge(parts);
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
      injectReveal(mat, this.uniforms.get(zl.id)!, true);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `zone${zl.id}`;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.procedural.add(mesh);
      this.zoneMeshes.set(zl.id, [mesh]);
      // lock board (zones 2..6), on the gate facing the zone it opens from
      if (zl.gate) {
        const b = zl.gate.board;
        const bp: THREE.BufferGeometry[] = [];
        boardParts(bp, 0, 0);
        const bm = new THREE.Mesh(merge(bp), mat);
        bm.position.set(b.x, 0, b.z);
        bm.rotation.y = Math.atan2(b.x - zl.gate.x, b.z - zl.gate.z);
        bm.castShadow = true;
        bm.name = `zone${zl.id}_lockboard`;
        this.procedural.add(bm);
        this.boardsObj.set(zl.id, bm);
      }
    }
  }

  // ------------------------------------------------------------ plaza.glb

  /** Swaps in plaza.glb (contract v1). Returns false (and keeps the placeholder) if the file has no zone grounds. */
  applyGlb(root: THREE.Object3D): boolean {
    root.updateMatrixWorld(true);
    if (!root.getObjectByName('zone1_ground')) { console.info('plaza.glb: no zone1_ground, keeping the placeholder plaza'); return false; }
    const found = (n: string) => root.getObjectByName(n) ?? null;
    const wp = (o: THREE.Object3D) => o.getWorldPosition(tmpP);
    // templates (prop_* roots at the origin)
    const holders = [root, ...root.children.filter((c) => c.name === 'plaza')];
    for (const h of holders) for (const c of [...h.children]) if (c.name.startsWith('prop_')) { this.templates.set(c.name, c); c.removeFromParent(); }
    // layout overrides from empties
    for (const id of this.lots.keys()) {
      const lot = found(`lot_${id}`);
      if (lot) {
        const p = wp(lot), u = lot.userData as { w?: number; d?: number };
        const l = this.lots.get(id)!;
        l.x = p.x; l.z = p.z;
        if (Number(u.w) > 0) l.w = Number(u.w);
        if (Number(u.d) > 0) l.d = Number(u.d);
      }
      const pad = found(`pad_${id}`);
      if (pad) {
        const p = wp(pad), u = pad.userData as { w?: number; d?: number };
        const s = this.pads.get(id)!;
        s.x = p.x; s.z = p.z;
        if (Number(u.w) > 0) s.w = Number(u.w);
        if (Number(u.d) > 0) s.d = Number(u.d);
      }
      const q = this.queues.get(id)!;
      for (let k = 0; k < 3; k++) { const e = found(`queue_${id}_${k}`); if (e) { const p = wp(e); q[k] = [p.x, p.z]; } }
    }
    const rectOf = (o: THREE.Object3D | null): Rect | null => {
      const u = o?.userData as { x0?: number; z0?: number; x1?: number; z1?: number } | undefined;
      if (!u || ![u.x0, u.z0, u.x1, u.z1].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
      return [Math.min(u.x0!, u.x1!), Math.min(u.z0!, u.z1!), Math.max(u.x0!, u.x1!), Math.max(u.z0!, u.z1!)];
    };
    for (const z of ZONES) {
      const b = rectOf(found(`zone${z.id}_bounds`)); if (b) this.zoneBounds.set(z.id, b);
      const c = rectOf(found(`zone${z.id}_camera`)); if (c) this.zoneCamera.set(z.id, c);
    }
    const sp = found('spawn'); if (sp) { const p = wp(sp); this.spawn = { x: p.x, z: p.z }; }
    const ps = found('play_stop'); if (ps) { const p = wp(ps); this.playStop = { x: p.x, z: p.z }; }
    // colliders on the root node (AABB list in any of the common shapes)
    const extrasNode = root.getObjectByName('plaza') ?? root;
    const cols: Rect[] = [];
    const raw = (extrasNode.userData as { colliders?: unknown }).colliders;
    if (Array.isArray(raw)) for (const c of raw) {
      let r: number[] | null = null;
      if (Array.isArray(c) && c.length >= 4) r = c.map(Number);
      else if (c && typeof c === 'object') {
        const o = c as Record<string, unknown>;
        if (Array.isArray(o.min) && Array.isArray(o.max)) r = [Number(o.min[0]), Number(o.min[o.min.length - 1]), Number(o.max[0]), Number(o.max[o.max.length - 1])];
        else r = [Number(o.x0), Number(o.z0), Number(o.x1), Number(o.z1)];
      }
      if (r && r.slice(0, 4).every(Number.isFinite)) cols.push([Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])]);
    }
    this.colliders = cols;
    const rects = (v: unknown): Rect[] => {
      const out: Rect[] = [];
      if (Array.isArray(v)) for (const c of v) if (Array.isArray(c) && c.length >= 4 && c.slice(0, 4).every((n) => Number.isFinite(Number(n)))) {
        const n = c.map(Number);
        out.push([Math.min(n[0], n[2]), Math.min(n[1], n[3]), Math.max(n[0], n[2]), Math.max(n[1], n[3])]);
      }
      return out;
    };
    const gc = (extrasNode.userData as { gateColliders?: Record<string, unknown> }).gateColliders;
    if (gc && typeof gc === 'object') for (const z of ZONES) { const r = rects(gc[String(z.id)]); if (r.length) this.gateColliders.set(z.id, r); }
    const we = (extrasNode.userData as { walkExtra?: Record<string, unknown> }).walkExtra;
    if (we && typeof we === 'object') {
      for (const e of this.extras) { const r = rects([we[e.name]]); if (r.length) e.rect = r[0]; }
    }
    for (const e of this.extras) { const r = rectOf(found(e.name)); if (r) e.rect = r; }
    for (const z of ZONES) {
      const g = found(`zone${z.id}_gate`);
      const gi = this.gateInfo.get(z.id);
      if (!g || !gi) continue;
      const p = wp(g), u = g.userData as { axis?: string; half?: number; tagY?: number };
      gi.x = p.x; gi.z = p.z;
      if (u.axis === 'x' || u.axis === 'z') gi.axis = u.axis;
      if (Number(u.half) > 0) gi.half = Number(u.half);
      if (Number(u.tagY) > 0) gi.tagY = Number(u.tagY);
      this.boards.set(z.id, { x: p.x, z: p.z });
    }
    // zone meshes: reveal material clones per zone (one program for all zones)
    this.zoneMeshes.clear();
    this.glbGates = [];
    const cloneFor = new Map<string, THREE.Material>();
    const reveal = (o: THREE.Object3D, zone: ZoneId) => {
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.receiveShadow = true;
        const src = mesh.material as THREE.MeshStandardMaterial;
        mesh.castShadow = !/_ground$/.test(o.name) && !/glow/.test(src.name ?? '');
        if (Array.isArray(src) || !(src as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
        const key = `${src.uuid}|${zone}`;
        let c = cloneFor.get(key) as THREE.MeshStandardMaterial | undefined;
        if (!c) { c = src.clone(); injectReveal(c, this.uniforms.get(zone)!, false); cloneFor.set(key, c); }
        mesh.material = c;
      });
      const list = this.zoneMeshes.get(zone) ?? [];
      list.push(o);
      this.zoneMeshes.set(zone, list);
    };
    for (const z of ZONES) {
      for (const suffix of ['_ground', '_wall', '_decor']) { const o = found(`zone${z.id}${suffix}`); if (o) reveal(o, z.id); }
      // boxy wall / planter parts cast from plain boxes (same shadow, a fraction of the shadow-pass triangles)
      for (const suffix of ['_wall', '_decor']) { const o = found(`zone${z.id}${suffix}`); if (o) addShadowProxy(o, () => true, this.shadowStats); }
      const board = found(`zone${z.id}_lockboard`);
      if (board) { this.boardsObj.get(z.id)?.removeFromParent(); this.boardsObj.set(z.id, board); }
      for (let k = 0; ; k++) {
        const g = found(`zone${z.id}_gate_seg_${k}`);
        if (!g) break;
        reveal(g, z.id);
        const b = this.boards.get(z.id)!;
        const p = wp(g);
        this.glbGates.push({ zone: z.id, o: g, y0: g.position.y, delay: Math.hypot(p.x - b.x, p.z - b.z) / 30, sink: 0, dust: false });
      }
    }
    // the GLB replaces the placeholder ground, walls, gates and boards
    this.procedural.visible = false;
    this.gateBody.visible = this.gateCap.visible = this.glbGates.length === 0;
    for (const [id, o] of this.boardsObj) if (o.parent === this.procedural) { this.boardsObj.delete(id); }
    const water = found('water');
    if (water) this.water.visible = false;

    this.group.add(root);
    this.playStopMesh.position.set(this.playStop.x, 0.05, this.playStop.z);
    // the Play stop is baked into zone1_ground
    this.playStopMesh.visible = false;
    this.source = 'glb';
    return true;
  }

  // ------------------------------------------------------------ zone state

  /** Applies open / locked looks (no animation): open zones in colour with their gates down. */
  setZones(open: (z: ZoneId) => boolean): void {
    for (const z of ZONES) {
      if (this.opening.has(z.id)) continue;
      const o = open(z.id);
      const u = this.uniforms.get(z.id)!;
      u.uOpen.value = o ? 1 : 0;
      u.uRevealR.value = -1e3;
      const b = this.boardsObj.get(z.id);
      if (b) b.visible = !o;
    }
    for (const g of this.gates) g.sink = open(g.zone) && !this.opening.has(g.zone) ? 1 : this.opening.has(g.zone) ? g.sink : 0;
    for (const g of this.glbGates) { g.sink = open(g.zone) && !this.opening.has(g.zone) ? 1 : this.opening.has(g.zone) ? g.sink : 0; this.placeGlbGate(g); }
    this.updateGateMatrices();
  }

  /** Starts the opening animation of a zone (gates sink in a wave from its board, tiles flip in). */
  startOpening(zone: ZoneId): void {
    const b = this.boards.get(zone)!;
    const r = this.zoneBounds.get(zone)!;
    const maxR = Math.max(...[[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]].map(([x, z]) => Math.hypot(x - b.x, z - b.z))) + 4;
    this.opening.set(zone, { t: 0, cx: b.x, cz: b.z, reveal: 0, maxR });
    const u = this.uniforms.get(zone)!;
    u.uOpen.value = 0;
    u.uRevealC.value.set(b.x, b.z);
    u.uRevealR.value = -1;
    for (const g of this.gates) if (g.zone === zone) { g.sink = 0; g.dust = false; }
    for (const g of this.glbGates) if (g.zone === zone) { g.sink = 0; g.dust = false; }
    const zr = this.zoneBounds.get(zone)!;
    this.flipCells = new Uint8Array(Math.ceil((zr[2] - zr[0]) / 2) * Math.ceil((zr[3] - zr[1]) / 2));
  }

  /** Finishes every opening at once (skip / leave). */
  finishOpenings(): void {
    for (const [zone] of this.opening) {
      const u = this.uniforms.get(zone)!;
      u.uOpen.value = 1;
      u.uRevealR.value = -1e3;
      for (const g of this.gates) if (g.zone === zone) g.sink = 1;
      for (const g of this.glbGates) if (g.zone === zone) { g.sink = 1; this.placeGlbGate(g); }
      const b = this.boardsObj.get(zone);
      if (b) b.visible = false;
    }
    this.opening.clear();
    for (const f of this.flips) f.on = false;
    this.flipMesh.count = 0;
    this.updateGateMatrices();
  }

  get isOpening(): boolean { return this.opening.size > 0; }

  private placeGlbGate(g: { o: THREE.Object3D; y0: number; sink: number }): void {
    g.o.position.y = g.y0 - sinkCurve(g.sink) * 1.35;
    g.o.visible = g.sink < 1;
  }

  private updateGateMatrices(): void {
    const n = this.gates.length;
    for (let i = 0; i < n; i++) {
      const g = this.gates[i];
      const y = -sinkCurve(g.sink) * (WALL_H + 0.5);
      tmpQ.setFromAxisAngle(UP, g.yaw);
      tmpS.set(g.sink >= 1 ? 0.001 : g.len - 0.08, 1, 1);
      tmpM.compose(tmpP.set(g.x, y, g.z), tmpQ, tmpS);
      this.gateBody.setMatrixAt(i, tmpM);
      tmpS.x = g.sink >= 1 ? 0.001 : g.len + 0.02;
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.gateCap.setMatrixAt(i, tmpM);
      const T = ZONES[g.zone - 1].theme;
      const open = this.uniforms.get(g.zone)!.uOpen.value > 0.5 || this.opening.has(g.zone);
      this.gateBody.setColorAt(i, tmpC.set(open ? (g.dark ? T.wallDark : T.wall) : g.dark ? '#aeb2bd' : '#b9bcc6'));
      this.gateCap.setColorAt(i, tmpC.set(open ? T.cap : '#d3d6de'));
    }
    for (const im of [this.gateBody, this.gateCap]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
    }
  }

  update(dt: number, time: number): void {
    this.waterU.uTime.value = time;
    if (!this.opening.size && this.flipMesh.count === 0) return;
    const MO = TOWN.openMoment;
    let gatesDirty = false;
    for (const [zone, o] of this.opening) {
      o.t += dt;
      // gate wave
      for (const g of this.gates) {
        if (g.zone !== zone || g.sink >= 1) continue;
        const k = (o.t - g.delay) / 0.5;
        if (k <= 0) continue;
        if (!g.dust) { g.dust = true; this.fx?.dust(g.x, g.z, ZONES[zone - 1].theme.cap); }
        g.sink = Math.min(1, k);
        gatesDirty = true;
      }
      for (const g of this.glbGates) {
        if (g.zone !== zone || g.sink >= 1) continue;
        const k = (o.t - g.delay) / 0.5;
        if (k <= 0) continue;
        if (!g.dust) { g.dust = true; const p = g.o.getWorldPosition(tmpP); this.fx?.dust(p.x, p.z, ZONES[zone - 1].theme.cap); }
        g.sink = Math.min(1, k);
        this.placeGlbGate(g);
      }
      const b = this.boardsObj.get(zone);
      if (b && b.visible) { const k = Math.min(1, o.t / 0.45); b.position.y = -sinkCurve(k) * 5; if (k >= 1) { b.visible = false; b.position.y = 0; } }
      // tile reveal from the board outward
      const rk = Math.max(0, (o.t - 0.25) / MO.reveal);
      const R = rk * o.maxR;
      const u = this.uniforms.get(zone)!;
      u.uRevealR.value = R;
      this.spawnFlips(zone, o, R);
      if (rk >= 1.05) {
        u.uOpen.value = 1;
        u.uRevealR.value = -1e3;
        this.fx?.confetti(o.cx, o.cz);
        this.opening.delete(zone);
        this.flipCells = null;
      }
    }
    if (gatesDirty) this.updateGateMatrices();
    // flips: 0.35 s, rotate about x with a hop, grey → colour at half way
    let n = 0;
    for (const f of this.flips) {
      if (!f.on) continue;
      f.t += dt / 0.36;
      if (f.t >= 1) { f.on = false; continue; }
      const a = f.t * Math.PI;
      tmpQ.setFromAxisAngle(tmpP.set(1, 0, 0), a);
      tmpM.compose(tmpP.set(f.x, 0.08 + Math.sin(a) * 0.55, f.z), tmpQ, tmpS.set(1, 1, 1));
      this.flipMesh.setMatrixAt(n, tmpM);
      const T = ZONES[f.zone - 1].theme;
      this.flipMesh.setColorAt(n, tmpC.set(f.t < 0.5 ? LOCKED_TINT : T.floor));
      n++;
    }
    this.flipMesh.count = n;
    this.flipMesh.instanceMatrix.needsUpdate = true;
    if (this.flipMesh.instanceColor) this.flipMesh.instanceColor.needsUpdate = true;
  }

  private spawnFlips(zone: ZoneId, o: { cx: number; cz: number }, R: number): void {
    const cells = this.flipCells;
    if (!cells) return;
    const r = this.zoneBounds.get(zone)!;
    const nx = Math.ceil((r[2] - r[0]) / 2), nz = Math.ceil((r[3] - r[1]) / 2);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const idx = j * nx + i;
      if (cells[idx]) continue;
      const x = r[0] + i * 2 + 1, z = r[1] + j * 2 + 1;
      if (Math.hypot(x - o.cx, z - o.cz) > R) continue;
      cells[idx] = 1;
      if (((i * 7 + j * 13) % 3) !== 0) continue; // every third tile flips; the shader reveals the rest
      const f = this.flips.find((q) => !q.on);
      if (!f) return;
      f.on = true; f.t = 0; f.x = x; f.z = z; f.zone = zone;
    }
  }

  /** Zone meshes (for warm-up visibility). */
  zoneObjects(zone: ZoneId): readonly THREE.Object3D[] { return this.zoneMeshes.get(zone) ?? []; }
}

/** Sink: a tiny lift (anticipation), then down with a soft landing. */
function sinkCurve(k: number): number {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  if (k < 0.18) return -0.12 * Math.sin((k / 0.18) * Math.PI);
  const u = (k - 0.18) / 0.82;
  return u * u * (3 - 2 * u);
}
