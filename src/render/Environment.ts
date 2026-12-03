// The giant conveyor kitchen: belt, rails, supports, floor, walls and decorative
// equipment. Repeating props use InstancedMesh; everything is re-laid per level.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BALANCE } from '../config/balance';
import type { Materials } from './Materials';
import { lathe, merge, paint } from './geo';

const BEHIND = 30;
const AHEAD = 60;

interface InstSet { mesh: THREE.InstancedMesh; list: THREE.Matrix4[] }

export class Environment {
  readonly group = new THREE.Group();
  private belt: THREE.Mesh;
  private beltBody: THREE.Mesh;
  private rails: THREE.Mesh[] = [];
  private trims: THREE.Mesh[] = [];
  private counters: THREE.Mesh[] = [];
  private floor: THREE.Mesh;
  private walls: THREE.Mesh[] = [];
  private sets: Record<string, InstSet> = {};
  private propMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, private mats: Materials) {
    scene.add(this.group);
    const W = BALANCE.track.width;
    const box = new THREE.BoxGeometry(1, 1, 1);

    this.belt = new THREE.Mesh(new THREE.PlaneGeometry(W, 1).rotateX(-Math.PI / 2), mats.belt);
    this.belt.receiveShadow = true;
    this.group.add(this.belt);

    this.beltBody = new THREE.Mesh(box, mats.beltSide);
    this.beltBody.receiveShadow = true;
    this.group.add(this.beltBody);

    const railGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.08);
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(railGeo, mats.steel);
      r.castShadow = true; r.receiveShadow = true;
      r.userData.side = s;
      this.rails.push(r); this.group.add(r);
      const t = new THREE.Mesh(box, mats.orange);
      t.userData.side = s;
      this.trims.push(t); this.group.add(t);
      const c = new THREE.Mesh(box, mats.steel);
      c.userData.side = s; c.receiveShadow = true;
      this.counters.push(c); this.group.add(c);
    }

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mats.floor);
    this.floor.position.y = -7;
    this.floor.receiveShadow = true;
    this.group.add(this.floor);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats.wall);
      w.rotation.y = -s * Math.PI / 2;
      w.userData.side = s;
      this.walls.push(w); this.group.add(w);
    }

    // ---- decorative instanced props
    this.propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 });
    const mk = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, shadow = false) => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.castShadow = shadow; m.receiveShadow = true; m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
      this.sets[name] = { mesh: m, list: [] };
    };
    mk('leg', box, mats.darkSteel, 200);
    mk('roller', new THREE.CylinderGeometry(0.16, 0.16, 1, 8).rotateZ(Math.PI / 2), mats.steel, 800);
    mk('bottleRed', bottle('#e8302a', '#ffffff'), this.propMat, 120);
    mk('bottleYellow', bottle('#ffc21c', '#ffffff'), this.propMat, 120);
    mk('pot', pot(), this.propMat, 80);
    mk('tank', tank(), this.propMat, 60);
    mk('machine', machine(), this.propMat, 60);
    mk('lamp', lamp(), this.propMat, 80);
    mk('pipe', new THREE.CylinderGeometry(0.35, 0.35, 1, 14), mats.steel, 200);
    mk('board', board(), this.propMat, 80);
    mk('bulb', new THREE.SphereGeometry(0.35, 12, 8), mats.bulb, 80);
  }

  /** Lays out the kitchen for a level of length L (track distance). */
  build(L: number): void {
    const W = BALANCE.track.width;
    const z0 = BEHIND, z1 = -(L + AHEAD);
    const len = z0 - z1, zc = (z0 + z1) / 2;
    this.belt.position.set(0, 0, zc);
    this.belt.scale.set(1, 1, len);
    this.mats.beltTex.repeat.set(1, len / 2.4);
    this.beltBody.scale.set(W, 0.8, len);
    this.beltBody.position.set(0, -0.46, zc);
    for (const r of this.rails) {
      r.scale.set(0.42, 0.7, len);
      r.position.set(r.userData.side * (W / 2 + 0.21), 0.05, zc);
    }
    for (const t of this.trims) {
      t.scale.set(0.44, 0.08, len);
      t.position.set(t.userData.side * (W / 2 + 0.21), 0.42, zc);
    }
    for (const c of this.counters) {
      c.scale.set(5, 1.2, len);
      c.position.set(c.userData.side * (W / 2 + 4.2), -1.6, zc);
    }
    this.floor.scale.set(120, 1, len + 80);
    this.floor.position.z = zc;
    (this.mats.floor.map as THREE.Texture).repeat.set(120 / 6, (len + 80) / 6);
    for (const w of this.walls) {
      w.scale.set(len + 80, 50, 1);
      w.position.set(w.userData.side * 42, 18, zc);
    }
    (this.mats.wall.map as THREE.Texture).repeat.set((len + 80) / 8, 50 / 8);

    for (const k in this.sets) this.sets[k].list.length = 0;
    const add = (name: string, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0) => {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
        new THREE.Vector3(sx, sy, sz),
      );
      this.sets[name].list.push(m);
    };

    for (let z = z0; z > z1; z -= 9) {
      add('leg', -W / 2 + 0.6, -3.9, z, 0.5, 6.2, 0.5);
      add('leg', W / 2 - 0.6, -3.9, z, 0.5, 6.2, 0.5);
    }
    for (let z = z0; z > z1; z -= 1.6) {
      add('roller', -W / 2 - 0.46, -0.32, z, 1, 0.3, 1);
      add('roller', W / 2 + 0.46, -0.32, z, 1, 0.3, 1);
    }
    let i = 0;
    for (let z = z0 - 6; z > z1; z -= 7.5, i++) {
      for (const s of [-1, 1]) {
        const x = s * (W / 2 + 2.6 + ((i * 7) % 3) * 0.9);
        const pick = (i + (s > 0 ? 2 : 0)) % 6;
        if (pick === 0) { add('bottleRed', x, -1.0, z, 1, 1, 1, i); add('bottleYellow', x + s * 1.1, -1.0, z - 1.2, 1, 1, 1, i); }
        else if (pick === 1) add('pot', x + s * 0.5, -1.0, z, 1, 1, 1, i);
        else if (pick === 2) add('machine', x + s * 1.2, -1.0, z, 1, 1, 1, s > 0 ? Math.PI : 0);
        else if (pick === 3) add('board', x, -1.0, z, 1, 1, 1, i * 0.7);
        else if (pick === 4) { add('bottleYellow', x, -1.0, z, 1, 1, 1, i); add('pot', x + s * 1.3, -1.0, z - 1.6, 0.8, 0.8, 0.8); }
        else add('bottleRed', x + s * 0.6, -1.0, z, 1.3, 1.3, 1.3, i);
      }
    }
    for (let z = z0 - 10, j = 0; z > z1; z -= 26, j++) {
      for (const s of [-1, 1]) add('tank', s * (20 + (j % 2) * 4), -7, z - s * 6, 1, 1 + (j % 3) * 0.25, 1);
    }
    for (let z = z0 - 4, j = 0; z > z1; z -= 12, j++) {
      const x = (j % 2 ? 1 : -1) * 12.5;
      add('lamp', x, 8.5, z);
      add('bulb', x, 7.35, z, 1, 0.6, 1);
    }
    // long overhead pipes + vertical drops
    for (const s of [-1, 1]) {
      add('pipe', s * 9.5, 7, zc, 1, 1, 1);
      this.sets.pipe.list[this.sets.pipe.list.length - 1].compose(
        new THREE.Vector3(s * 15, 6.5, zc),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
        new THREE.Vector3(1, len, 1),
      );
      add('pipe', s * 11, 8.4, zc, 1, 1, 1);
      this.sets.pipe.list[this.sets.pipe.list.length - 1].compose(
        new THREE.Vector3(s * 16.5, 7.8, zc),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
        new THREE.Vector3(0.7, len, 0.7),
      );
    }
    for (let z = z0 - 20; z > z1; z -= 34) {
      for (const s of [-1, 1]) add('pipe', s * 15, -0.3, z, 0.8, 13.6, 0.8);
    }
    for (const k in this.sets) {
      const s = this.sets[k];
      s.mesh.count = Math.min(s.list.length, s.mesh.instanceMatrix.count);
      for (let n = 0; n < s.mesh.count; n++) s.mesh.setMatrixAt(n, s.list[n]);
      s.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------- prop models
function bottle(body: string, cap: string): THREE.BufferGeometry {
  const prof: Array<[number, number]> = [[0, 0], [0.42, 0], [0.48, 0.1], [0.5, 1.4], [0.44, 1.75], [0.22, 2.0], [0.16, 2.1], [0, 2.1]];
  const b = paint(lathe(prof, 14), body);
  const c = new THREE.ConeGeometry(0.17, 0.55, 10); c.translate(0, 2.35, 0);
  const label = new THREE.CylinderGeometry(0.505, 0.505, 0.5, 14, 1, true); label.translate(0, 0.8, 0);
  return merge([b, paint(c, cap), paint(label, '#ffffff')]);
}
function pot(): THREE.BufferGeometry {
  const prof: Array<[number, number]> = [[0, 0], [0.9, 0], [1.0, 0.1], [1.0, 1.0], [1.08, 1.05], [1.06, 1.12], [0.95, 1.06], [0, 1.0]];
  const p = paint(lathe(prof, 18), (_x, y, _z, _nx, ny) => (ny > 0.8 && y > 0.9 ? new THREE.Color('#ffb03a') : new THREE.Color('#cfd8e2')));
  const h1 = new THREE.TorusGeometry(0.18, 0.05, 6, 12); h1.translate(1.12, 0.85, 0);
  const h2 = new THREE.TorusGeometry(0.18, 0.05, 6, 12); h2.translate(-1.12, 0.85, 0);
  return merge([p, paint(h1, '#333a44'), paint(h2, '#333a44')]);
}
function tank(): THREE.BufferGeometry {
  const prof: Array<[number, number]> = [[0, 0], [2.2, 0], [2.2, 9], [1.8, 10.2], [0.8, 10.7], [0, 10.8]];
  const t = paint(lathe(prof, 20), (_x, y) => (y > 3 && y < 4.2 ? new THREE.Color('#ff5a3c') : new THREE.Color('#dfe7ef')));
  const win = new THREE.BoxGeometry(0.5, 4, 0.2); win.translate(0, 6, 2.15);
  return merge([t, paint(win, '#ffd23f')]);
}
function machine(): THREE.BufferGeometry {
  const body = new RoundedBoxGeometry(2.2, 2.4, 1.8, 2, 0.22); body.translate(0, 1.2, 0);
  const screen = new RoundedBoxGeometry(1.2, 0.7, 0.1, 2, 0.04); screen.translate(0, 1.7, 0.92);
  const b1 = new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12).rotateX(Math.PI / 2); b1.translate(-0.4, 0.9, 0.92);
  const b2 = b1.clone(); b2.translate(0.4, 0, 0);
  const chute = new THREE.CylinderGeometry(0.25, 0.4, 0.8, 12); chute.translate(0, 2.8, 0);
  return merge([paint(body, '#4fa8ff'), paint(screen, '#1d2a3a'), paint(b1, '#ff4b3a'), paint(b2, '#43d35a'), paint(chute, '#d5dee8')]);
}
function lamp(): THREE.BufferGeometry {
  const shade = new THREE.ConeGeometry(1.3, 1.1, 20, 1, true); shade.translate(0, 0, 0);
  const top = new THREE.CylinderGeometry(0.3, 0.3, 0.3, 12); top.translate(0, 0.6, 0);
  const cord = new THREE.CylinderGeometry(0.04, 0.04, 2.5, 6); cord.translate(0, 1.9, 0);
  const shadeIn = new THREE.ConeGeometry(1.28, 1.08, 20, 1, true); shadeIn.scale(-1, 1, 1);
  return merge([paint(shade, '#ff8f2a'), paint(shadeIn, '#fff2d0'), paint(top, '#333'), paint(cord, '#333')]);
}
function board(): THREE.BufferGeometry {
  const b = new RoundedBoxGeometry(2.4, 0.2, 1.4, 2, 0.08); b.translate(0, 0.1, 0);
  const tom = new THREE.SphereGeometry(0.4, 10, 7); tom.scale(1, 0.85, 1); tom.translate(-0.5, 0.52, 0);
  const leaf = new THREE.ConeGeometry(0.18, 0.12, 5); leaf.translate(-0.5, 0.88, 0);
  const knife = new THREE.BoxGeometry(1.1, 0.04, 0.22); knife.translate(0.5, 0.24, 0.2);
  const handle = new RoundedBoxGeometry(0.45, 0.12, 0.16, 1, 0.04); handle.translate(1.2, 0.26, 0.2);
  return merge([paint(b, '#c98a4b'), paint(tom, '#e8302a'), paint(leaf, '#3d9b35'), paint(knife, '#e8eef5'), paint(handle, '#2a2a2a')]);
}
