// Visual builders for stations, gates, obstacles, the finish area and the kiosk.
// Geometries are cached and shared; each entity is a small Group.

import * as THREE from 'three';
import type { GateEffect, StationType } from '../config/segments';
import { BALANCE } from '../config/balance';
import { Assets } from './Assets';
import { Materials, signTexture } from './Materials';
import { canvasTexture } from './geo';
import { PropsCore } from './PropsCore';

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

/**
 * Raises an overhead structure by `extra` units (stretches `posts`; telescopic props pass posts = []).
 * `retract` (lift units added after the player passed) hides the lifted part once it is far above
 * the camera, so passed arches never leave tall poles across the screen.
 */
export function applyLift(h: PropHandles, extra: number, retract = 0): void {
  if (!h.lift || !h.posts) return;
  const show = retract < 12;
  h.lift.visible = show;
  // parts hanging from the lift but parented to the group (spatula pendulum, claw rod/head)
  const follow = h.lift.userData.follow as THREE.Object3D[] | undefined;
  if (follow) for (const o of follow) o.visible = show;
  h.lift.position.y = extra;
  for (const p of h.posts) {
    const ph = (p.userData.h as number) + extra;
    p.scale.y = ph;
    p.position.y = ph / 2;
  }
}

export class Props {
  /** Stations, gates, hazards, dividers and the finish arch (technical-art pass, PropsCore.ts). */
  private core: PropsCore;
  private boxMat: THREE.MeshStandardMaterial;
  private boxFront: THREE.MeshStandardMaterial;

  constructor(private mats: Materials) {
    this.core = new PropsCore(mats);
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
  }

  // ---------------------------------------------------------------- stations
  station(type: StationType, w: number, len: number): PropHandles {
    return this.core.station(type, w, len);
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
    return this.core.gate(Props.gateInfo(effect), w);
  }

  // ---------------------------------------------------------------- hazards
  knife(r: number, x: number): PropHandles {
    return this.core.knife(r, x);
  }

  hotplate(w: number, len: number): PropHandles {
    return this.core.hotplate(w, len);
  }

  press(w: number): PropHandles {
    return this.core.press(w);
  }

  spoiledMarker(): PropHandles {
    return this.core.spoiledMarker();
  }

  divider(len: number): PropHandles {
    return this.core.divider(len);
  }

  // ---------------------------------------------------------------- finish
  finishArch(): PropHandles {
    return this.core.finishArch();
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
