// Visual builders for stations, gates, obstacles, the finish area and the kiosk.
// Geometries are cached and shared; each entity is a small Group.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { GateEffect, StationType } from '../config/segments';
import { BALANCE } from '../config/balance';
import { Assets } from './Assets';
import { Materials, signTexture } from './Materials';
import { canvasTexture, lathe, merge, paint } from './geo';

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 18);

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
function box(mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, shadow = true): THREE.Mesh {
  const m = mesh(BOX, mat, shadow);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  return m;
}
function post(mat: THREE.Material, r: number, h: number, x: number, z: number): THREE.Mesh {
  const m = mesh(CYL, mat);
  m.scale.set(r, h, r); m.position.set(x, h / 2, z);
  return m;
}
const signMats = new Map<THREE.Texture, THREE.MeshBasicMaterial>();
function sign(tex: THREE.CanvasTexture, w: number, h: number): THREE.Mesh {
  let mat = signMats.get(tex);
  if (!mat) { mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }); signMats.set(tex, mat); }
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

export interface PropHandles {
  group: THREE.Group;
  /** Optional animated parts. */
  rotor?: THREE.Object3D;
  ram?: THREE.Object3D;
  stream?: THREE.Mesh;
  panel?: THREE.Mesh;
  shadow?: THREE.Mesh;
  /** Overhead part that rises to clear tall burgers. */
  lift?: THREE.Object3D;
  posts?: THREE.Mesh[];
  baseH?: number;
  liftNow?: number;
}

function addLift(out: PropHandles, g: THREE.Group, posts: THREE.Mesh[], baseH: number): THREE.Group {
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = posts; out.baseH = baseH; out.liftNow = 0;
  for (const p of posts) p.userData.h = p.scale.y;
  return lift;
}

/** Raises an overhead structure by `extra` units. */
export function applyLift(h: PropHandles, extra: number): void {
  if (!h.lift || !h.posts) return;
  h.lift.position.y = extra;
  for (const p of h.posts) {
    const ph = (p.userData.h as number) + extra;
    p.scale.y = ph;
    p.position.y = ph / 2;
  }
}

export class Props {
  private glowGrid: THREE.MeshStandardMaterial;
  private hotGrid: THREE.MeshStandardMaterial;
  private gateGood = new THREE.MeshBasicMaterial({ color: '#36e05a', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
  private gateBad = new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
  private dangerDisc = new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.28, depthWrite: false });
  private sauceMat = new THREE.MeshStandardMaterial({ color: '#d9261a', roughness: 0.25 });
  private cheeseMat = new THREE.MeshStandardMaterial({ color: '#ffc21f', roughness: 0.3 });
  private cutPlane = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  private shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false });
  private boxMat: THREE.MeshStandardMaterial;
  private boxFront: THREE.MeshStandardMaterial;
  private finishMat: THREE.MeshBasicMaterial;
  private kioskVertexMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });

  constructor(private mats: Materials) {
    const grid = (bg: string, line: string) => {
      const t = canvasTexture(128, 128, (ctx) => {
        ctx.fillStyle = bg; ctx.fillRect(0, 0, 128, 128);
        ctx.fillStyle = line;
        for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 32 + 12, 128, 9);
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    };
    const tg = grid('#5a1f08', '#ff8a2a');
    this.glowGrid = new THREE.MeshStandardMaterial({ map: tg, emissiveMap: tg, emissive: new THREE.Color('#ff7a20'), emissiveIntensity: 0.9, roughness: 0.5 });
    const th = grid('#5c0a05', '#ff3a1a');
    this.hotGrid = new THREE.MeshStandardMaterial({ map: th, emissiveMap: th, emissive: new THREE.Color('#ff2a10'), emissiveIntensity: 1.3, roughness: 0.5 });
    const kraft = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#ffb648'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#ff8a1f'; ctx.fillRect(0, 200, 256, 56);
      ctx.fillStyle = '#e4352a'; ctx.fillRect(0, 0, 256, 34);
    });
    this.boxMat = new THREE.MeshStandardMaterial({ map: kraft, roughness: 0.7 });
    const front = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#ffb648'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#e4352a'; ctx.fillRect(0, 0, 256, 34);
      ctx.fillStyle = '#ff8a1f'; ctx.fillRect(0, 200, 256, 56);
      ctx.font = '110px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🍔', 128, 112);
      ctx.font = '900 30px "Arial Black",sans-serif'; ctx.fillStyle = '#fff';
      ctx.fillText('BURGER TOWER', 128, 228);
    });
    this.boxFront = new THREE.MeshStandardMaterial({ map: front, roughness: 0.7 });
    const fin = canvasTexture(1024, 160, (ctx) => {
      const s = 40;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 26; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff'; ctx.fillRect(x * s, y * s, s, s);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillRect(280, 20, 464, 120);
      ctx.fillStyle = '#ff3b30'; ctx.font = '900 96px "Arial Black",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('FINISH', 512, 84);
    });
    this.finishMat = new THREE.MeshBasicMaterial({ map: fin, toneMapped: false });
  }

  // ---------------------------------------------------------------- stations
  station(type: StationType, w: number, len: number): PropHandles {
    const g = new THREE.Group();
    const m = this.mats;
    const out: PropHandles = { group: g };
    if (type === 'grill' || type === 'hotgrill') {
      const hot = type === 'hotgrill';
      g.add(box(m.darkSteel, w, 0.08, len + 0.4, 0, 0.04, -len / 2, false));
      const grid = mesh(new THREE.PlaneGeometry(w - 0.3, len).rotateX(-Math.PI / 2), hot ? this.hotGrid : this.glowGrid, false);
      ((grid.material as THREE.MeshStandardMaterial).map as THREE.Texture).repeat.set(1, 1);
      grid.position.set(0, 0.085, -len / 2);
      g.add(grid);
      const bars = cached(`bars${w}x${len}`, () => {
        const list: THREE.BufferGeometry[] = [];
        for (let z = 0.25; z < len; z += 0.42) {
          const b = new THREE.BoxGeometry(w - 0.25, 0.05, 0.09); b.translate(0, 0.12, -z); list.push(paint(b, '#2a2e35'));
        }
        const r1 = new THREE.BoxGeometry(0.14, 0.14, len + 0.4); r1.translate(-w / 2 + 0.07, 0.1, -len / 2);
        const r2 = r1.clone(); r2.translate(w - 0.14, 0, 0);
        list.push(paint(r1, '#3a3f48'), paint(r2, '#3a3f48'));
        return merge(list);
      });
      g.add(mesh(bars, this.kioskVertexMat, false));
      this.arch(out, g, w, -len / 2, signTexture(hot ? 'HOT GRILL!' : 'GRILL', '🔥', hot ? '#e8231a' : '#ff8a1f'), hot ? m.red : m.orange);
    } else if (type === 'cheese') {
      const top = this.arch(out, g, w, -len / 2, signTexture('CHEESE', '🧀', '#f6b40e'), m.yellow, 4.2);
      const machine = mesh(new RoundedBoxGeometry(w + 0.2, 1.1, 1.8, 3, 0.25), m.yellow);
      machine.position.set(0, 3.9, -len / 2);
      top.add(machine);
      for (let i = -1; i <= 1; i++) {
        const noz = mesh(new THREE.ConeGeometry(0.22, 0.5, 12).rotateX(Math.PI), m.darkSteel);
        noz.position.set(i * w * 0.28, 3.15, -len / 2);
        top.add(noz);
        const drip = mesh(new THREE.CapsuleGeometry(0.09, 0.35, 3, 8), this.cheeseMat);
        drip.position.set(i * w * 0.28, 2.75, -len / 2);
        top.add(drip);
      }
    } else {
      const top = this.arch(out, g, w, -len / 2, signTexture('SAUCE', '🍅', '#e03222'), m.red, 4.2);
      const bottleGeo = cached('bigBottle', () => {
        const prof: Array<[number, number]> = [[0, 0], [0.18, 0], [0.22, 0.25], [0.5, 0.6], [0.75, 0.9], [0.78, 2.4], [0.7, 2.6], [0, 2.6]];
        return paint(lathe(prof, 24), (_x, y) => (y > 1.1 && y < 1.9 ? new THREE.Color('#ffffff') : new THREE.Color('#e3261b')));
      });
      const b = mesh(bottleGeo, this.kioskVertexMat);
      b.position.set(0, 3.2, -len / 2);
      top.add(b);
      const stream = mesh(new THREE.CylinderGeometry(0.11, 0.08, 1, 10).translate(0, -0.5, 0), this.sauceMat, false);
      stream.position.set(0, 3.2, -len / 2);
      stream.visible = false;
      top.add(stream);
      out.stream = stream;
    }
    return out;
  }

  private arch(out: PropHandles, g: THREE.Group, w: number, z: number, tex: THREE.CanvasTexture, accent: THREE.Material, h = 4.3): THREE.Group {
    const m = this.mats;
    const p1 = post(m.steel, 0.13, h, -w / 2 - 0.12, z);
    const p2 = post(m.steel, 0.13, h, w / 2 + 0.12, z);
    g.add(p1, p2);
    const top = addLift(out, g, [p1, p2], h);
    top.add(box(accent, w + 0.6, 0.32, 0.4, 0, h, z));
    const sw = Math.min(3.4, w * 0.8);
    const s = sign(tex, sw, sw * 0.5);
    s.position.set(0, h + 0.2 + sw * 0.25, z + 0.22);
    top.add(s);
    return top;
  }

  // ---------------------------------------------------------------- gates
  static gateInfo(effect: GateEffect): { good: boolean; label: string; icon: string } {
    switch (effect) {
      case 'add5': return { good: true, label: `+${BALANCE.gates.addCount}`, icon: '🍔' };
      case 'x2patty': return { good: true, label: 'x2 PATTY', icon: '🥩' };
      case 'x2cheese': return { good: true, label: 'x2 CHEESE', icon: '🧀' };
      case 'quality': return { good: true, label: 'QUALITY', icon: '⭐' };
      case 'valueUp': return { good: true, label: `+${Math.round(BALANCE.gates.valueUp * 100)}% $`, icon: '💰' };
      case 'lose': return { good: false, label: `-${BALANCE.gates.loseCount}`, icon: '💥' };
      case 'valueDown': return { good: false, label: `-${Math.round(BALANCE.gates.valueDown * 100)}% $`, icon: '📉' };
      case 'burn': return { good: false, label: 'BURN', icon: '🔥' };
    }
  }

  gate(effect: GateEffect, w: number): PropHandles {
    const g = new THREE.Group();
    const info = Props.gateInfo(effect);
    const accent = info.good ? this.mats.green : this.mats.red;
    const h = 3.3;
    const out: PropHandles = { group: g };
    const p1 = post(accent, 0.16, h, -w / 2 + 0.16, 0);
    const p2 = post(accent, 0.16, h, w / 2 - 0.16, 0);
    g.add(p1, p2);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.32, 1), info.good ? this.gateGood : this.gateBad);
    panel.scale.y = h - 0.1;
    panel.position.set(0, h / 2, 0);
    panel.userData.h = h - 0.1;
    g.add(panel);
    out.panel = panel;
    const top = addLift(out, g, [p1, p2], h);
    top.add(box(accent, w, 0.3, 0.3, 0, h, 0));
    const tex = signTexture(info.label, info.icon, info.good ? '#1fb847' : '#e5322b');
    const s = sign(tex, w * 0.86, w * 0.43);
    s.position.set(0, h - w * 0.23 - 0.1, 0.05);
    top.add(s);
    return out;
  }

  // ---------------------------------------------------------------- hazards
  knife(r: number, x: number): PropHandles {
    const g = new THREE.Group();
    const h = BALANCE.obstacles.knifeCutHeight;
    const side = x >= 0 ? 1 : -1;
    const px = side * 4.2 - x;
    g.add(post(this.mats.darkSteel, 0.28, h + 0.6, px, 0));
    const stripe = box(this.mats.hazard, 0.62, 0.9, 0.62, px, h - 0.8, 0);
    g.add(stripe);
    const arm = box(this.mats.darkSteel, Math.abs(px), 0.22, 0.3, px / 2, h + 0.45, 0);
    g.add(arm);
    const rotor = new THREE.Group();
    rotor.position.set(0, h, 0);
    rotor.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.45, 16), this.mats.red));
    const bladeGeo = cached('blade', () => {
      const shape = new THREE.Shape();
      shape.moveTo(0, -0.12); shape.lineTo(1, -0.2); shape.quadraticCurveTo(1.25, 0, 1, 0.16); shape.lineTo(0, 0.12);
      const e = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 });
      e.rotateX(Math.PI / 2);
      return e;
    });
    // translucent cutting plane: everything above it gets sliced
    const plane = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), this.cutPlane);
    rotor.add(plane);
    for (let i = 0; i < 3; i++) {
      const b = mesh(bladeGeo, this.mats.blade);
      b.scale.set(r * 0.95, 1.4, 2.2);
      b.rotation.y = (i / 3) * Math.PI * 2;
      rotor.add(b);
    }
    g.add(rotor);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), this.dangerDisc);
    disc.position.y = 0.015;
    g.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.12, r, 40).rotateX(-Math.PI / 2), this.mats.red);
    ring.position.y = 0.02;
    g.add(ring);
    return { group: g, rotor };
  }

  hotplate(w: number, len: number): PropHandles {
    const g = new THREE.Group();
    const plate = mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), this.hotGrid, false);
    plate.position.set(0, 0.02, -len / 2);
    g.add(plate);
    const t = 0.18;
    g.add(box(this.mats.hazard, w + t * 2, 0.08, t, 0, 0.04, 0, false));
    g.add(box(this.mats.hazard, w + t * 2, 0.08, t, 0, 0.04, -len, false));
    g.add(box(this.mats.hazard, t, 0.08, len, -w / 2 - t / 2, 0.04, -len / 2, false));
    g.add(box(this.mats.hazard, t, 0.08, len, w / 2 + t / 2, 0.04, -len / 2, false));
    const s = sign(signTexture('HOT!', '♨️', '#e5322b'), 1.4, 0.7);
    s.position.set(w / 2 - 0.3, 1.3, 0);
    const p = post(this.mats.darkSteel, 0.05, 1.0, w / 2 - 0.3, -0.05);
    g.add(p, s);
    return { group: g };
  }

  press(w: number): PropHandles {
    const g = new THREE.Group();
    const m = this.mats;
    const H = 6.2;
    g.add(post(m.darkSteel, 0.22, H, -w / 2 - 0.3, 0));
    g.add(post(m.darkSteel, 0.22, H, w / 2 + 0.3, 0));
    g.add(box(m.darkSteel, w + 1.0, 0.5, 0.7, 0, H, 0));
    g.add(box(m.hazard, 0.5, 0.9, 0.5, -w / 2 - 0.3, 1.0, 0));
    g.add(box(m.hazard, 0.5, 0.9, 0.5, w / 2 + 0.3, 1.0, 0));
    const ram = new THREE.Group();
    const block = mesh(new RoundedBoxGeometry(w, 1.0, 1.7, 3, 0.12), m.steel);
    ram.add(block);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, 0.45), m.hazard);
    face.position.set(0, 0, 0.86);
    ram.add(face);
    const rod = mesh(CYL, m.darkSteel);
    rod.scale.set(0.2, 6, 0.2); rod.position.y = 3.3;
    ram.add(rod);
    g.add(ram);
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.7).rotateX(-Math.PI / 2), this.mats.hazard);
    decal.position.y = 0.012;
    g.add(decal);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.7).rotateX(-Math.PI / 2), this.shadowMat.clone());
    shadow.position.y = 0.02;
    g.add(shadow);
    return { group: g, ram, shadow };
  }

  spoiledMarker(): PropHandles {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#7bbf2a', transparent: true, opacity: 0.6, depthWrite: false }));
    ring.position.y = 0.015;
    g.add(ring);
    const s = sign(signTexture('', '🤢', '#6a8f22'), 0.8, 0.4);
    s.position.y = 1.25;
    g.add(s);
    return { group: g };
  }

  divider(len: number): PropHandles {
    const g = new THREE.Group();
    const wall = mesh(new RoundedBoxGeometry(0.5, 0.7, len, 2, 0.12), this.mats.white);
    wall.position.set(0, 0.35, -len / 2);
    g.add(wall);
    g.add(box(this.mats.red, 0.52, 0.12, len, 0, 0.66, -len / 2));
    const nose = mesh(new THREE.ConeGeometry(0.42, 1.4, 4).rotateX(-Math.PI / 2).rotateZ(Math.PI / 4), this.mats.red);
    nose.scale.set(0.8, 0.6, 1);
    nose.position.set(0, 0.35, 0.6);
    g.add(nose);
    return { group: g };
  }

  // ---------------------------------------------------------------- finish
  finishArch(): PropHandles {
    const g = new THREE.Group();
    const out: PropHandles = { group: g };
    const W = BALANCE.track.width;
    const p1 = post(this.mats.red, 0.25, 5.5, -W / 2 - 0.4, 0);
    const p2 = post(this.mats.red, 0.25, 5.5, W / 2 + 0.4, 0);
    g.add(p1, p2);
    const top = addLift(out, g, [p1, p2], 5.5);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.4, 1.4), this.finishMat);
    banner.position.set(0, 5.2, 0.05);
    top.add(banner);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.2).rotateX(-Math.PI / 2), this.finishMat);
    floor.position.set(0, 0.012, 0);
    g.add(floor);
    return out;
  }

  /** Open-bottom takeaway box that drops over the burger: unit size, origin at the bottom,
   *  child 'lid' hinged at the back top edge (Game scales it to (bw, bh, bw) and animates lid.rotation.x). */
  burgerBox(): THREE.Group {
    if (Assets.box) return this.modelBox(Assets.box);
    const g = new THREE.Group();
    const parts: Array<[number, number, number, number, number, number, THREE.Material]> = [
      [1, 1, 0.06, 0, 0.5, 0.5, this.boxFront],
      [1, 1, 0.06, 0, 0.5, -0.5, this.boxMat],
      [0.06, 1, 1, -0.5, 0.5, 0, this.boxMat],
      [0.06, 1, 1, 0.5, 0.5, 0, this.boxMat],
    ];
    for (const [sx, sy, sz, x, y, z, mat] of parts) {
      const b = box(mat, sx, sy, sz, x, y, z);
      g.add(b);
    }
    const lid = new THREE.Group();
    lid.position.set(0, 1, -0.5);
    const lidMesh = box(this.boxMat, 1.04, 0.06, 1.04, 0, 0, 0.52);
    lid.add(lidMesh);
    lid.name = 'lid';
    g.add(lid);
    return g;
  }

  /**
   * Blender box (public/models/box.glb), 9-slice style. Callers scale the group to (width, height, width);
   * the model is drawn at uniform width scale and rebuilt to the requested height: base band and rim
   * (with its print) keep their size, only the striped wall stretches, the lid stays a flat lid on a
   * hinge at the top, and the badge stays round and centred on the wall. Unit-model bands: base 0..0.1,
   * wall 0.1..0.83, rim 0.83..1 (art/blender/bt/props.py BOX_BASE / BOX_RIM).
   */
  private modelBox(template: THREE.Object3D): THREE.Group {
    const g = new THREE.Group();
    const inst = template.clone(true);
    inst.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    });
    const wall = inst.getObjectByName('box_body');
    const rim = inst.getObjectByName('box_rim');
    const hinge = inst.getObjectByName('lid');
    const logo = inst.getObjectByName('box_logo') as THREE.Mesh | undefined;
    if (logo) logo.castShadow = false;
    g.add(inst);
    if (!wall || !rim || !hinge) return g; // older box.glb: plain non-uniform scaling
    const BASE = 0.1, RIM = 0.83, LOGO_Y = 0.56;
    // node transforms carry the meshopt dequantization (offset/scale): compose with them, don't replace
    const w0 = { y: wall.position.y, sy: wall.scale.y };
    const r0 = rim.position.y, h0 = hinge.position.y;
    const l0 = logo ? { y: logo.position.y, sx: logo.scale.x, sy: logo.scale.y } : null;
    const layout = () => {
      const sx = g.scale.x, sy = g.scale.y;
      if (sx < 1e-5 || sy < 1e-5) return;
      const k = Math.max(0.4, sy / sx); // height in units of width
      inst.scale.set(1, sx / sy, 1);
      const s = (k - BASE - (1 - RIM)) / (RIM - BASE);
      wall.scale.y = w0.sy * s;
      wall.position.y = BASE + (w0.y - BASE) * s;
      rim.position.y = r0 + k - 1;
      hinge.position.y = h0 + k - 1;
      if (logo && l0) {
        const hm = k - BASE - (1 - RIM);
        const b = Math.min(1, Math.max(0.45, hm / 0.8));
        logo.scale.set(l0.sx * b, l0.sy * b, logo.scale.z);
        logo.position.y = BASE + hm * 0.5 + (l0.y - LOGO_Y) * b;
      }
    };
    const update = g.updateMatrixWorld.bind(g);
    g.updateMatrixWorld = (force?: boolean) => { layout(); update(force); };
    return g;
  }

  /** Burger kiosk that visually grows with progression tier (0..4). */
  kiosk(tier: number, burgerGeos: { top: THREE.BufferGeometry; patty: THREE.BufferGeometry; bottom: THREE.BufferGeometry; cheese: THREE.BufferGeometry; lettuce: THREE.BufferGeometry }, ingMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    // Preferred: the Empire "Burger Stand" model (empire.glb) at stage tier+1, the same building the
    // player owns on the Empire screen. The procedural kiosk below stays as the fallback.
    g.userData.empireMissing = !Assets.empire;
    const stand = Assets.empire?.getObjectByName('stand');
    if (stand?.getObjectByName(`stand_s${tier + 1}`)) {
      const c = stand.clone(true);
      c.position.set(0, -0.13, 0.5); // plot-tile lift (0.15) removed; counter front under the box landing point
      c.rotation.set(0, 0, 0);
      c.scale.setScalar(2.1); // reads like the old kiosk from the finish camera (~15 m away)
      c.getObjectByName('stand_plot')?.removeFromParent(); // the conveyor end is the base here
      for (let k = 1; k <= 9; k++) {
        const s = c.getObjectByName(`stand_s${k}`);
        if (s && k !== tier + 1) s.removeFromParent();
      }
      let spin: THREE.Object3D | null = null;
      c.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
        if (!spin && /burger_spin/i.test(o.name)) spin = o;
      });
      if (spin) (spin as THREE.Object3D).name = 'bigBurger'; // Game spins the node with this name
      g.add(c);
      g.userData.glb = true;
      return g;
    }
    const m = this.mats;
    const scale = 1 + tier * 0.12;
    const W = 5 * scale;
    // counter
    g.add(box(m.white, W, 1.6, 2.2, 0, 0.8, 0));
    g.add(box(m.red, W + 0.1, 0.3, 2.3, 0, 1.6, 0));
    g.add(box(m.red, W + 0.02, 0.4, 2.22, 0, 0.25, 0));
    if (tier === 0) {
      // simple street cart with umbrella
      for (const s of [-1, 1]) {
        const wheel = mesh(new THREE.TorusGeometry(0.4, 0.12, 8, 16), m.darkSteel);
        wheel.position.set(s * 1.8, 0.4, 1.15);
        g.add(wheel);
      }
      g.add(post(m.steel, 0.06, 4, 0, 0));
      const umb = mesh(new THREE.ConeGeometry(2.6, 1.0, 12, 1, true), m.red);
      umb.position.set(0, 4.2, 0);
      g.add(umb);
    } else {
      // booth
      g.add(box(m.white, 0.3, 3.4, 2.2, -W / 2 + 0.15, 3.3, 0));
      g.add(box(m.white, 0.3, 3.4, 2.2, W / 2 - 0.15, 3.3, 0));
      g.add(box(m.white, W, 3.4, 0.2, 0, 3.3, -1.0));
      g.add(box(m.red, W + 0.6, 0.45, 2.8, 0, 5.2, 0.1));
      // striped awning
      const stripes = Math.round(W / 0.5);
      for (let i = 0; i < stripes; i++) {
        const a = box(i % 2 ? m.white : m.red, W / stripes, 0.08, 1.3, -W / 2 + (i + 0.5) * (W / stripes), 4.75, 1.5);
        a.rotation.x = 0.45;
        g.add(a);
      }
      const s = sign(signTexture('BURGERS', '', '#e5322b'), W * 0.8, W * 0.2);
      s.position.set(0, 5.95, 1.0);
      g.add(s);
    }
    if (tier >= 2) {
      const menu = sign(signTexture('MENU', '🍔🍟🥤', '#2f6fe0'), 2.0, 1.0);
      menu.position.set(-W / 2 - 1.3, 1.9, 0.6);
      g.add(menu);
      g.add(post(m.darkSteel, 0.06, 1.4, -W / 2 - 1.3, 0.55));
    }
    if (tier >= 3) {
      const big = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, y: number) => { const b = mesh(geo, ingMat); b.position.y = y; big.add(b); };
      add(burgerGeos.bottom, 0); add(burgerGeos.patty, 0.34); add(burgerGeos.cheese, 0.59); add(burgerGeos.lettuce, 0.65); add(burgerGeos.patty, 0.75); add(burgerGeos.top, 1.0);
      big.scale.setScalar(1.7 + (tier - 3) * 0.6);
      big.position.set(0, 6.2, 0);
      big.name = 'bigBurger';
      g.add(big);
      for (let i = 0; i < 9; i++) {
        const bulb = mesh(new THREE.SphereGeometry(0.12, 8, 6), m.bulb, false);
        bulb.position.set(-W / 2 + (i / 8) * W, 5.48, 1.55);
        g.add(bulb);
      }
    }
    if (tier >= 4) {
      for (const s of [-1, 1]) {
        g.add(post(m.steel, 0.07, 7.5, s * (W / 2 + 0.8), 0.5));
        const flag = mesh(new THREE.PlaneGeometry(1.2, 0.7), s > 0 ? m.yellow : m.red);
        flag.position.set(s * (W / 2 + 0.8) + 0.6, 7.1, 0.5);
        g.add(flag);
      }
    }
    return g;
  }
}
