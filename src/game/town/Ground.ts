// Burger Town procedural base (placeholder until town.glb lands, and the fallback if it fails): lawn, Main Street
// and cross streets with markings, canal with bridges, district paving in each kitchen palette, merged decor per
// district / outskirts chunk (trees, lamps, benches, flowerbeds, fountain, containers, crane, towers, houses) and
// the barrier fences of locked districts (instanced, they fold away when a district opens). Collision boxes for
// everything that blocks walking are returned with it. Built once; no per-frame allocations.

import * as THREE from 'three';
import { DISTRICTS, TOWN, type DistrictId } from '../../config/town';
import { canvasTexture, merge, paint, rng } from '../../render/geo';

export type Rect = [number, number, number, number];

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const tmpV = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- templates (origin at the base, front +z)

type Tpl = THREE.BufferGeometry;
const trunk = (h: number, r = 0.16) => paint(new THREE.CylinderGeometry(r * 0.8, r, h, 6).translate(0, h / 2, 0), '#8a5a33');

function tplTreeRound(c1: string, c2: string): Tpl {
  return merge([
    trunk(1.6, 0.22),
    paint(new THREE.IcosahedronGeometry(1.6, 1).scale(1, 0.9, 1).translate(0, 2.9, 0), (_x, y) => new THREE.Color(y > 3.1 ? c2 : c1)),
    paint(new THREE.IcosahedronGeometry(1.0, 0).translate(0.9, 2.3, 0.3), c1),
  ]);
}
function tplPine(): Tpl {
  return merge([
    trunk(1.2, 0.2),
    paint(new THREE.ConeGeometry(1.7, 2.4, 7).translate(0, 2.1, 0), '#3f9f4a'),
    paint(new THREE.ConeGeometry(1.3, 2.0, 7).translate(0, 3.2, 0), '#46ad50'),
    paint(new THREE.ConeGeometry(0.85, 1.6, 7).translate(0, 4.2, 0), '#52bb58'),
  ]);
}
function tplPalm(): Tpl {
  const parts = [paint(new THREE.CylinderGeometry(0.16, 0.26, 5.2, 7).translate(0, 2.6, 0), '#a77a4a')];
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.BoxGeometry(0.7, 0.08, 2.6).translate(0, 0, 1.3).rotateX(0.45).rotateY((i / 6) * Math.PI * 2).translate(0, 5.2, 0);
    parts.push(paint(leaf, i % 2 ? '#2fae4f' : '#3cc45c'));
  }
  parts.push(paint(new THREE.IcosahedronGeometry(0.35, 0).translate(0, 5.15, 0), '#6b4a2a'));
  return merge(parts);
}
function tplLamp(head: string): Tpl {
  return merge([
    paint(new THREE.CylinderGeometry(0.22, 0.28, 0.3, 8).translate(0, 0.15, 0), '#3b4049'),
    paint(new THREE.CylinderGeometry(0.07, 0.09, 3.8, 6).translate(0, 2.05, 0), '#3b4049'),
    paint(new THREE.ConeGeometry(0.42, 0.42, 8, 1, true).translate(0, 4.0, 0), head),
    paint(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 3.82, 0), '#fff6c8'),
  ]);
}
function tplBench(): Tpl {
  return merge([
    paint(new THREE.BoxGeometry(1.8, 0.1, 0.5).translate(0, 0.45, 0), '#c98a4b'),
    paint(new THREE.BoxGeometry(1.8, 0.4, 0.08).translate(0, 0.75, -0.23), '#c98a4b'),
    paint(new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(-0.75, 0.22, 0), '#3b4049'),
    paint(new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(0.75, 0.22, 0), '#3b4049'),
  ]);
}
function tplFlowerbed(seed: number): Tpl {
  const r = rng(seed);
  const parts = [paint(new THREE.BoxGeometry(1.6, 0.45, 3.2).translate(0, 0.22, 0), '#b9a48a'), paint(new THREE.BoxGeometry(1.4, 0.1, 3.0).translate(0, 0.46, 0), '#5c3d26')];
  const cols = ['#ff5a7a', '#ffd23f', '#a35bff', '#ffffff', '#ff8a3d'];
  for (let i = 0; i < 14; i++) {
    parts.push(paint(new THREE.IcosahedronGeometry(0.2, 0).translate((r() - 0.5) * 1.1, 0.62, (r() - 0.5) * 2.7), i % 3 ? '#4caf4f' : cols[i % cols.length]));
  }
  return merge(parts);
}
function tplBush(): Tpl {
  return merge([
    paint(new THREE.IcosahedronGeometry(0.9, 1).scale(1, 0.75, 1).translate(0, 0.55, 0), '#4caf4f'),
    paint(new THREE.IcosahedronGeometry(0.65, 0).scale(1, 0.8, 1).translate(0.7, 0.45, 0.15), '#57ba56'),
  ]);
}
function tplHouse(wall: string, roof: string, trim: string): Tpl {
  const parts = [
    paint(new THREE.BoxGeometry(8, 6, 7).translate(0, 3, 0), wall),
    paint(new THREE.BoxGeometry(8.4, 0.35, 7.4).translate(0, 6.1, 0), trim),
    paint(new THREE.CylinderGeometry(0.01, 4.3 * Math.SQRT2, 3.2, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.92).translate(0, 7.8, 0), roof),
    paint(new THREE.BoxGeometry(1.6, 2.6, 0.15).translate(0, 1.3, 3.55), '#7a4a2a'),
  ];
  for (const x of [-2.6, 2.6]) parts.push(paint(new THREE.BoxGeometry(1.5, 1.4, 0.12).translate(x, 3.3, 3.55), '#8fd3ff'));
  for (const x of [-2.6, 0, 2.6]) parts.push(paint(new THREE.BoxGeometry(1.3, 1.1, 0.12).translate(x, 4.8, 3.55), '#8fd3ff'));
  return merge(parts);
}
function tplContainer(c: string): Tpl {
  const g = new THREE.BoxGeometry(6, 2.6, 2.4, 12, 1, 1).translate(0, 1.3, 0);
  return paint(g, (x, _y, _z, nx, ny) => {
    const k = Math.abs(ny) > 0.5 ? 0.92 : (Math.round(x * 2) % 2 === 0 ? 1 : 0.84);
    return new THREE.Color(c).multiplyScalar(nx !== 0 ? 0.9 : k);
  });
}
function tplTower(w: number, h: number, d: number, glass: string, frame: string): Tpl {
  const g = new THREE.BoxGeometry(w, h, d, Math.round(w / 2), Math.round(h / 1.5), Math.round(d / 2)).translate(0, h / 2, 0);
  const gc = new THREE.Color(glass), fc = new THREE.Color(frame);
  return paint(g, (x, y, z, _nx, ny) => {
    if (Math.abs(ny) > 0.5) return fc;
    const band = ((y % 3) + 3) % 3 < 0.5;
    const col = (Math.abs(Math.round(x + z)) % 2) === 0;
    return band ? fc : col ? gc : gc.clone().multiplyScalar(0.85);
  });
}
function tplCrane(): Tpl {
  const y = '#ffc21f', k = '#3b4049';
  return merge([
    paint(new THREE.BoxGeometry(0.6, 12, 0.6).translate(-2, 6, 0), y),
    paint(new THREE.BoxGeometry(0.6, 12, 0.6).translate(2, 6, 0), y),
    paint(new THREE.BoxGeometry(5, 0.6, 0.6).translate(0, 11.8, 0), y),
    paint(new THREE.BoxGeometry(0.7, 0.7, 14).translate(0, 12.4, 3), y),
    paint(new THREE.BoxGeometry(1.6, 1.4, 1.6).translate(0, 13.2, -2.5), k),
    paint(new THREE.CylinderGeometry(0.04, 0.04, 6, 4).translate(0, 9.2, 9), k),
    paint(new THREE.BoxGeometry(1.2, 0.5, 1.2).translate(0, 6.0, 9), '#e5322b'),
  ]);
}
function tplFountain(): Tpl {
  return merge([
    paint(new THREE.CylinderGeometry(3.2, 3.4, 0.6, 28).translate(0, 0.3, 0), '#f4ead8'),
    paint(new THREE.CylinderGeometry(2.8, 2.8, 0.08, 28).translate(0, 0.58, 0), '#5ec8f0'),
    paint(new THREE.CylinderGeometry(0.5, 0.7, 1.4, 12).translate(0, 1.2, 0), '#f4ead8'),
    paint(new THREE.CylinderGeometry(1.3, 0.9, 0.35, 16).translate(0, 1.95, 0), '#f4ead8'),
    paint(new THREE.CylinderGeometry(1.1, 1.1, 0.06, 16).translate(0, 2.13, 0), '#7fd7f7'),
    paint(new THREE.CylinderGeometry(0.25, 0.35, 0.9, 10).translate(0, 2.55, 0), '#f4ead8'),
    paint(new THREE.SphereGeometry(0.35, 10, 8).translate(0, 3.1, 0), '#bfefff'),
  ]);
}
function tplHill(): Tpl {
  return paint(new THREE.IcosahedronGeometry(6, 2).scale(1, 0.45, 1), (_x, y) => new THREE.Color(y > 1.6 ? '#7fcf5f' : '#69bd4e'));
}
/** Fence segment: 2 m striped barrier on two feet, origin at the bottom centre (folds about local X). */
function tplBarrier(): Tpl {
  const stripes = (x: number) => (Math.floor((x + 1) * 2.5) % 2 === 0 ? new THREE.Color('#e5322b') : new THREE.Color('#ffffff'));
  return merge([
    paint(new THREE.BoxGeometry(2, 0.32, 0.1, 10, 1, 1).translate(0, 0.95, 0), (x) => stripes(x)),
    paint(new THREE.BoxGeometry(2, 0.22, 0.1, 10, 1, 1).translate(0, 0.45, 0), (x) => stripes(x + 0.2)),
    paint(new THREE.BoxGeometry(0.1, 1.15, 0.1).translate(-0.85, 0.58, 0), '#f5f5f5'),
    paint(new THREE.BoxGeometry(0.1, 1.15, 0.1).translate(0.85, 0.58, 0), '#f5f5f5'),
    paint(new THREE.BoxGeometry(0.2, 0.1, 0.7).translate(-0.85, 0.05, 0), '#3b4049'),
    paint(new THREE.BoxGeometry(0.2, 0.1, 0.7).translate(0.85, 0.05, 0), '#3b4049'),
  ]);
}

// ---------------------------------------------------------------- merged decor buckets

class Buckets {
  private map = new Map<string, THREE.BufferGeometry[]>();
  add(key: string, tpl: Tpl, x: number, z: number, rotY = 0, s = 1, y = 0): void {
    tmpQ.setFromAxisAngle(UP, rotY);
    tmpM.compose(tmpV.set(x, y, z), tmpQ, tmpS.set(s, s, s));
    const g = tpl.clone().applyMatrix4(tmpM);
    let l = this.map.get(key);
    if (!l) { l = []; this.map.set(key, l); }
    l.push(g);
  }
  build(mat: THREE.Material, parent: THREE.Object3D, out: Map<string, THREE.Mesh>): void {
    for (const [k, list] of this.map) {
      const m = new THREE.Mesh(merge(list), mat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = `decor_${k}`;
      parent.add(m);
      out.set(k, m);
    }
    this.map.clear();
  }
}

// ---------------------------------------------------------------- fences

interface FenceSeg { x: number; z: number; rot: number; delay: number }
interface FenceSet { district: DistrictId; segs: FenceSeg[]; sign: THREE.Mesh; t: number; state: 'up' | 'folding' | 'down' }

export class Fences {
  readonly mesh: THREE.InstancedMesh;
  get object(): THREE.Object3D { return this.mesh; }
  private sets: FenceSet[] = [];
  private dirty = true;

  constructor(parent: THREE.Object3D, mat: THREE.Material) {
    const tpl = tplBarrier();
    const segs: Array<FenceSet> = [];
    const signMat = (d: (typeof DISTRICTS)[number]) => new THREE.MeshBasicMaterial({ map: signBoard(d.name, d.openLevel, d.accent) });
    const line = (out: FenceSeg[], x0: number, z0: number, x1: number, z1: number, cx: number, cz: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 2.2));
      const rot = Math.atan2(-(z1 - z0), x1 - x0); // local +x along the line
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u;
        out.push({ x, z, rot, delay: Math.min(0.6, Math.hypot(x - cx, z - cz) * 0.025) });
      }
    };
    let total = 0;
    for (const d of DISTRICTS) {
      if (d.id === 'oldtown') continue;
      const [x0, z0, x1, z1] = d.lock;
      const out: FenceSeg[] = [];
      let sx = 0, sz = 0;
      if (d.id === 'diner') { sx = x0 + 6; sz = z1; line(out, x0, z0, x0, z1, sx, sz); line(out, x0, z1, x1, z1, sx, sz); }
      else if (d.id === 'docks') { sx = x1 - 6; sz = z1; line(out, x1, z0, x1, z1, sx, sz); line(out, x0, z1, x1, z1, sx, sz); }
      else if (d.id === 'riverside') { sx = 0; sz = z1; line(out, x0, z1, x1, z1, sx, sz); line(out, x0, z0, x0, z1, sx, sz); line(out, x1, z0, x1, z1, sx, sz); }
      else { sx = x0 + 6; sz = z1; line(out, x0, z1, x1, z1, sx, sz); line(out, x0, z0, x0, z1, sx, sz); }
      const sign = new THREE.Mesh(signGeometry(), signMat(d));
      sign.position.set(sx, 0, sz + 0.6);
      sign.castShadow = true;
      parent.add(sign);
      segs.push({ district: d.id, segs: out, sign, t: 0, state: 'up' });
      total += out.length;
    }
    this.sets = segs;
    this.mesh = new THREE.InstancedMesh(tpl, mat, total);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'fences';
    parent.add(this.mesh);
  }

  /** Locked districts show fences; open ones hide them unless their fold moment is playing. */
  setLocked(locked: (id: DistrictId) => boolean): void {
    for (const s of this.sets) {
      const l = locked(s.district);
      if (l) { s.state = 'up'; s.t = 0; } else if (s.state === 'up') s.state = 'down';
      s.sign.visible = s.state !== 'down';
    }
    this.dirty = true;
  }

  /** Starts the fold of a district that just opened (it must have been shown as locked). */
  fold(id: DistrictId): void {
    const s = this.sets.find((x) => x.district === id);
    if (!s) return;
    s.state = 'folding'; s.t = 0; s.sign.visible = true;
    this.dirty = true;
  }

  finish(): void { for (const s of this.sets) if (s.state === 'folding') { s.state = 'down'; s.sign.visible = false; } this.dirty = true; }

  signPos(id: DistrictId, out: THREE.Vector3): boolean {
    const s = this.sets.find((x) => x.district === id);
    if (!s) return false;
    out.copy(s.sign.position);
    return true;
  }

  get folding(): boolean { return this.sets.some((s) => s.state === 'folding'); }

  update(dt: number, dur: number): void {
    let any = false;
    for (const s of this.sets) if (s.state === 'folding') { any = true; s.t += dt; if (s.t >= dur) { s.state = 'down'; s.sign.visible = false; this.dirty = true; } }
    if (!any && !this.dirty) return;
    this.dirty = false;
    let n = 0;
    for (const s of this.sets) {
      if (s.state === 'down') continue;
      const folding = s.state === 'folding';
      for (const g of s.segs) {
        const k = folding ? Math.max(0, Math.min(1, (s.t - g.delay) / Math.max(0.2, dur - 0.7))) : 0;
        const e = k * k * (3 - 2 * k);
        tmpQ.setFromAxisAngle(UP, g.rot);
        tmpQ.multiply(tmpQ2.setFromAxisAngle(AXIS_X, -e * Math.PI / 2));
        tmpM.compose(tmpV.set(g.x, -e * 0.4, g.z), tmpQ, tmpS.setScalar(1 - e * 0.35));
        this.mesh.setMatrixAt(n++, tmpM);
      }
      if (folding) {
        const k = Math.min(1, s.t / dur);
        s.sign.scale.setScalar(Math.max(0.01, 1 - k * k));
        s.sign.rotation.y = k * Math.PI;
      } else { s.sign.scale.setScalar(1); s.sign.rotation.y = 0; }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function signGeometry(): THREE.BufferGeometry {
  // a board on two posts; the board face carries the canvas texture (uv), posts use a white strip of it
  const board = new THREE.BoxGeometry(5.2, 2.0, 0.16).translate(0, 2.4, 0);
  const posts = [new THREE.BoxGeometry(0.16, 1.5, 0.16).translate(-2.2, 0.75, 0), new THREE.BoxGeometry(0.16, 1.5, 0.16).translate(2.2, 0.75, 0)];
  for (const p of posts) { const uv = p.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.02, 0.02); }
  const g = merge([board.toNonIndexed(), ...posts.map((p) => p.toNonIndexed())]);
  return g;
}

function signBoard(name: string, level: number, accent: string): THREE.CanvasTexture {
  return canvasTexture(512, 200, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 512, 200);
    c.fillStyle = '#24262b'; c.fillRect(8, 8, 496, 184);
    c.fillStyle = accent; c.fillRect(8, 8, 496, 16); c.fillRect(8, 176, 496, 16);
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 46px "Nunito UI", system-ui, sans-serif';
    c.fillText(name.toUpperCase(), 256, 78);
    c.fillStyle = '#ffd23f';
    c.font = '900 38px "Nunito UI", system-ui, sans-serif';
    c.fillText(`OPENS AT LEVEL ${level}`, 256, 134);
  });
}

// ---------------------------------------------------------------- ground (lawn, paving, streets, water)

/** Flat quad list → one non-indexed geometry with vertex colours + world uvs (for the tile texture). */
class Flat {
  pos: number[] = []; col: number[] = []; uv: number[] = [];
  private c = new THREE.Color();
  rect(x0: number, z0: number, x1: number, z1: number, y: number, color: string, uvScale = 0.5): void {
    this.c.set(color);
    const p = [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]];
    for (const [x, z] of p) {
      this.pos.push(x, y, z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.uv.push(x * uvScale, -z * uvScale);
    }
  }
  /** Raised slab (curb / quay): top + 4 sides. */
  slab(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: string, side?: string): void {
    this.rect(x0, z0, x1, z1, y1, color);
    const sc = side ?? color;
    this.c.set(sc).multiplyScalar(0.86);
    const quads: Array<[number, number, number, number]> = [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]];
    for (const [ax, az, bx, bz] of quads) {
      const v = [[ax, y1, az], [ax, y0, az], [bx, y0, bz], [ax, y1, az], [bx, y0, bz], [bx, y1, bz]];
      for (const [x, y, z] of v) { this.pos.push(x, y, z); this.col.push(this.c.r, this.c.g, this.c.b); this.uv.push(x * 0.5 + z * 0.5, y * 0.5); }
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export interface GroundBuild {
  group: THREE.Group;
  /** Static blocking rects (decor, water, hills). Plots are added by the caller. */
  colliders: Rect[];
  fences: Fences;
  water: THREE.Texture;
  /** Decor meshes per bucket (district id or outskirts chunk). */
  decor: Map<string, THREE.Mesh>;
}

export function buildGround(): GroundBuild {
  const group = new THREE.Group();
  group.name = 'town_base';
  const colliders: Rect[] = [];
  const S = TOWN.street;

  // lawn with mowing stripes
  const lawnTex = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#74c157'; c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#7dca5f'; c.fillRect(0, 0, 256, 128);
    const r = rng(7);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = r() < 0.5 ? 'rgba(40,110,40,0.10)' : 'rgba(230,255,200,0.10)';
      c.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2 + r() * 3);
    }
  });
  lawnTex.wrapS = lawnTex.wrapT = THREE.RepeatWrapping;
  lawnTex.repeat.set(360 / 12, 360 / 12);
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(360, 360), new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 0.95 }));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(0, -0.02, -20);
  lawn.receiveShadow = true;
  group.add(lawn);

  // paving + streets: one mesh (vertex colours × a soft tile texture with world uvs)
  const tile = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 128);
    c.fillStyle = 'rgba(0,0,0,0.07)';
    c.fillRect(0, 0, 128, 3); c.fillRect(0, 0, 3, 128); c.fillRect(0, 64, 128, 2); c.fillRect(64, 0, 2, 64);
    const r = rng(3);
    for (let i = 0; i < 300; i++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.05)'; c.fillRect(r() * 128, r() * 128, 2, 2); }
  });
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  const f = new Flat();
  const road = '#5c636e', walk = '#e9e2d6', curb = '#d4ccbe';
  // Main Street + sidewalks
  f.rect(-90, S.z0, 90, S.z1, 0.0, road, 0.1);
  f.slab(-90, S.z0 - S.walk, 90, S.z0, 0, 0.12, walk, curb);
  f.slab(-90, S.z1, 90, S.z1 + S.walk, 0, 0.12, walk, curb);
  // lane dashes + crosswalks
  for (let x = -88; x < 88; x += 6) f.rect(x, (S.z0 + S.z1) / 2 - 0.08, x + 3, (S.z0 + S.z1) / 2 + 0.08, 0.01, '#ffd23f');
  for (const cx of S.crossX) for (let z = S.z0 + 0.4; z < S.z1 - 0.3; z += 0.9) f.rect(cx - 2, z, cx + 2, z + 0.5, 0.015, '#ffffff');
  // cross streets (north of Main Street) with dashes
  for (const cx of S.crossStreetX) {
    f.rect(cx - 3.5, -64, cx + 3.5, S.z0 - S.walk, 0.0, road, 0.1);
    for (let z = -62; z < S.z0 - 4; z += 6) f.rect(cx - 0.08, z, cx + 0.08, z + 3, 0.01, '#ffffff');
  }
  // district paving (own colour each) with a curb
  for (const d of DISTRICTS) {
    const [x0, z0, x1, z1] = d.lock;
    f.slab(x0, z0, x1, z1, 0, 0.1, d.pave, curb);
  }
  // Burger Square plaza ring around the fountain + path to the Play stop
  f.rect(-6, -16, 6, 9, 0.105, '#f3dcc0');
  // quays along the canal and the NW hills strip
  const C = TOWN.canal;
  f.slab(-90, C.z1, 90, C.z1 + 0.9, 0, 0.14, '#c9b49a');
  f.slab(-90, C.z0 - 1.0, 90, C.z0, 0, 0.14, '#c9b49a');
  // bridges
  for (const [bx0, bx1] of C.bridges) f.slab(bx0, C.z0 - 0.2, bx1, C.z1 + 0.2, 0.05, 0.35, bx1 - bx0 > 5 ? road : '#c98a4b', '#9a7a5a');
  const pave = new THREE.Mesh(f.geometry(), new THREE.MeshStandardMaterial({ map: tile, vertexColors: true, roughness: 0.85 }));
  pave.receiveShadow = true;
  pave.name = 'paving';
  group.add(pave);

  // canal water (scrolling texture)
  const waterTex = canvasTexture(128, 128, (c) => {
    c.fillStyle = '#3fb6e6'; c.fillRect(0, 0, 128, 128);
    const r = rng(11);
    for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(255,255,255,0.28)'; c.fillRect(r() * 128, r() * 128, 10 + r() * 16, 2); }
  });
  waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
  waterTex.repeat.set(180 / 8, 1);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(180, C.z1 - C.z0), new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.15, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.15, (C.z0 + C.z1) / 2);
  water.receiveShadow = true;
  water.name = 'canal_water';
  group.add(water);
  // water blocks, except the bridges
  let wx = -90;
  for (const [bx0, bx1] of [...C.bridges].sort((a, b) => a[0] - b[0])) { colliders.push([wx, C.z0, bx0, C.z1]); wx = bx1; }
  colliders.push([wx, C.z0, 90, C.z1]);
  // north-west hills: scenery, not walkable
  colliders.push([-61, -63, -23.5, -28]);

  // ---------------------------------------------------------------- decor
  const b = new Buckets();
  const T = {
    round: tplTreeRound('#5cbf45', '#79d354'), roundDark: tplTreeRound('#3f9f4a', '#52b552'), plane: tplTreeRound('#6fb84a', '#8fcf5a'),
    pine: tplPine(), palm: tplPalm(), bush: tplBush(), bench: tplBench(), fbed: tplFlowerbed(5), fountain: tplFountain(), hill: tplHill(),
    lampRed: tplLamp('#e5322b'), lampTeal: tplLamp('#14a3a3'), lampBrass: tplLamp('#c9a227'), lampSteel: tplLamp('#8a96a6'), lampCyan: tplLamp('#1fb6ff'),
    house: [tplHouse('#fff1d6', '#e5533d', '#ffffff'), tplHouse('#cfe9ff', '#3b6fd1', '#ffffff'), tplHouse('#ffd8c2', '#8a5a3a', '#fff6e8'), tplHouse('#d8f5dc', '#2f9a8a', '#ffffff')],
    container: ['#e5322b', '#1e88e5', '#ffc21f', '#2f9a8a', '#ff8a1f'].map(tplContainer),
    tower: [tplTower(10, 24, 10, '#7fc8ff', '#e8eef6'), tplTower(8, 18, 8, '#5fa8ef', '#ffffff'), tplTower(9, 28, 9, '#9ad7ff', '#c8d4e4')],
    crane: tplCrane(),
  };
  const solid = (x: number, z: number, hw: number, hd = hw) => colliders.push([x - hw, z - hd, x + hw, z + hd]);
  const tree = (k: string, tpl: Tpl, x: number, z: number, s = 1) => { b.add(k, tpl, x, z, (x * 7.3 + z) % 6.28, s); solid(x, z, 0.4); };
  const lamp = (k: string, tpl: Tpl, x: number, z: number) => { b.add(k, tpl, x, z); solid(x, z, 0.25); };

  // Old Town: fountain plaza, benches, flowerbeds, lamps, corner trees
  const F = TOWN.fountain;
  b.add('oldtown', T.fountain, F.x, F.z);
  solid(F.x, F.z, F.radius);
  for (const [x, z, r] of [[-4.6, -11, Math.PI / 2], [4.6, -11, -Math.PI / 2], [0, -15.6, 0]] as const) { b.add('oldtown', T.bench, x, z, r); solid(x, z, 0.5); }
  for (const x of [-3.2, 3.2]) { b.add('oldtown', T.fbed, x, -3.4); solid(x, -3.4, 0.8, 1.6); }
  for (const [x, z] of [[-15, 11.5], [15, 11.5], [-15, -18.5], [15, -18.5], [-15, 2], [15, 2]]) tree('oldtown', T.round, x, z, 0.9);
  for (const [x, z] of [[-5.5, 3], [5.5, 3], [-5.5, -18.5], [5.5, -18.5]]) lamp('oldtown', T.lampRed, x, z);
  // Diner Boulevard: palms along Main Street, lamps, benches
  for (let x = 26; x <= 58; x += 8) tree('diner', T.palm, x, 11.6, 1);
  for (const [x, z] of [[40.5, 5], [58, -18], [25, -18]]) lamp('diner', T.lampTeal, x, z);
  for (const x of [28, 36, 45, 53]) { b.add('diner', T.bench, x, 9.2); solid(x, 9.2, 0.9, 0.3); }
  // Riverside: plane trees, quay benches, brass lamps
  for (let z = -58; z <= -31; z += 6.5) { tree('riverside', T.plane, -13.5, z, 1.1); tree('riverside', T.plane, 13.5, z, 1.1); }
  for (const x of [-9, 9]) { b.add('riverside', T.bench, x, -29.6); solid(x, -29.6, 0.9, 0.3); }
  for (const [x, z] of [[-6, -31], [6, -31], [-9, -58], [9, -58]]) lamp('riverside', T.lampBrass, x, z);
  // Docks: container stacks, crane, steel lamps
  const cr = rng(19);
  for (let i = 0; i < 6; i++) {
    const x = -56.5, z = -18 + i * 3.1;
    b.add('docks', T.container[i % 5], x, z, Math.PI / 2 + (cr() - 0.5) * 0.06);
    if (i % 2 === 0) b.add('docks', T.container[(i + 2) % 5], x, z + 0.1, Math.PI / 2, 1, 2.6);
  }
  solid(-56.5, -9.5, 1.4, 9.4);
  b.add('docks', T.crane, -27.5, -16, 0); solid(-29.5, -16, 0.5); solid(-25.5, -16, 0.5);
  for (const [x, z] of [[-26, 8], [-58, 8], [-41, 11]]) lamp('docks', T.lampSteel, x, z);
  for (const [x, z] of [[-35, 11.5], [-47, 11.5]]) { b.add('docks', T.container[3], x, z, 0, 0.6); solid(x, z, 1.9, 0.9); }
  // Skyline: towers at the back, cyan lamps, a few round trees
  const towers: Array<[number, number, number]> = [[55, -57, 0], [26.5, -57.5, 1], [55, -45, 2]];
  for (const [x, z, k] of towers) { b.add('skyline', T.tower[k], x, z); solid(x, z, k === 1 ? 4 : 5); }
  for (const [x, z] of [[26, -31], [58, -31], [34, -31], [50, -31]]) lamp('skyline', T.lampCyan, x, z);
  for (const [x, z] of [[27, -40], [57, -36]]) tree('skyline', T.roundDark, x, z, 0.9);

  // Main Street: lamps on both sidewalks, trees on the far side (chunked by x for culling)
  const chunk = (x: number) => (x < -20 ? 'streetW' : x > 20 ? 'streetE' : 'streetC');
  for (let x = -58; x <= 58; x += 12) {
    lamp(chunk(x), T.lampRed, x + 3, S.z0 - S.walk + 0.5);
    lamp(chunk(x), T.lampRed, x - 3, S.z1 + S.walk - 0.5);
  }
  for (let x = -86; x <= 86; x += 7) {
    b.add(chunk(x), x % 2 ? T.bush : T.round, x + 2, S.z1 + S.walk + 2.5, x, 0.85);
    b.add(chunk(x), T.bush, x - 1, S.z1 + S.walk + 5.5, x * 3, 1.1);
  }
  // outskirts: house rows north / east / west, hills + pines in the NW corner, woods behind
  const hr = rng(23);
  for (let x = -84; x <= 84; x += 10.5) b.add(x < -20 ? 'northW' : x > 20 ? 'northE' : 'northC', T.house[Math.floor(hr() * 4)], x, -71 - hr() * 2, Math.PI * 0 + (hr() - 0.5) * 0.1, 1);
  for (let z = -60; z <= 8; z += 10.5) {
    b.add(z < -26 ? 'eastN' : 'eastS', T.house[Math.floor(hr() * 4)], 70 + hr() * 2, z, -Math.PI / 2, 1);
    b.add(z < -26 ? 'westN' : 'westS', T.house[Math.floor(hr() * 4)], -70 - hr() * 2, z, Math.PI / 2, 1);
  }
  for (let i = 0; i < 70; i++) {
    const x = -90 + hr() * 180, z = -95 + hr() * 22;
    b.add(x < -20 ? 'northW' : x > 20 ? 'northE' : 'northC', hr() < 0.5 ? T.pine : T.roundDark, x, z, hr() * 6, 0.8 + hr() * 0.5);
  }
  for (const [x, z, s] of [[-50, -50, 1.3], [-36, -56, 1], [-44, -36, 0.9], [-30, -44, 0.7]]) b.add('northW', T.hill, x, z, x, s);
  for (let i = 0; i < 26; i++) b.add('northW', T.pine, -58 + hr() * 32, -60 + hr() * 30, hr() * 6, 0.8 + hr() * 0.4);
  for (let i = 0; i < 18; i++) {
    b.add('eastS', hr() < 0.5 ? T.round : T.pine, 63 + hr() * 4, -60 + hr() * 72, hr() * 6, 0.8 + hr() * 0.4);
    b.add('westS', hr() < 0.5 ? T.round : T.pine, -63 - hr() * 4, -18 + hr() * 30, hr() * 6, 0.8 + hr() * 0.4);
  }

  const decorMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  decorMat.name = 'town_decor';
  const decor = new Map<string, THREE.Mesh>();
  b.build(decorMat, group, decor);
  const fences = new Fences(group, decorMat.clone()); // instanced copy: no program flips with the merged meshes
  return { group, colliders, fences, water: waterTex, decor };
}
