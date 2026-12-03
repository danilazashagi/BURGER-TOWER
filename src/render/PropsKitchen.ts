// Placeholder visuals for the v0.2 stations and obstacles (the technical artist may replace
// any of them later). Clear silhouettes + spec colours + signs, cheap shared geometry.
// Every builder returns PropHandles (+ named animated parts); World animates them.
// Hazards keep red/striped danger cues; positive stations use green/blue/orange trims.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { KITCHEN_HAZARDS as KH } from '../config/balance';
import type { StationType } from '../config/segments';
import { Materials, signTexture } from './Materials';
import { canvasTexture } from './geo';
import type { PropHandles } from './Props';

export interface KitchenHandles extends PropHandles {
  /** Named animated parts (see World.updateKitchenProps). */
  parts: Record<string, THREE.Object3D>;
  /** Per-instance materials whose opacity/colour animates. */
  fx: Record<string, THREE.MeshBasicMaterial>;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 18);
const SPHERE = new THREE.SphereGeometry(1, 16, 12);
const CONE = new THREE.ConeGeometry(1, 1, 18, 1, true);
const POST_X = 4.15; // outside the belt (half width 3.6 + rails)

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
function decal(w: number, len: number, mat: THREE.Material, y = 0.016): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), mat);
  m.position.y = y;
  m.renderOrder = 1;
  return m;
}
function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T { o.position.set(x, y, z); return o; }
function scaled<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T { o.scale.set(x, y, z); return o; }
function glowMat(color: string, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

/** Overhead part that rises to clear tall burgers (same contract as Props' addLift/applyLift). */
function addLift(out: PropHandles, g: THREE.Group, posts: THREE.Mesh[], baseH: number): THREE.Group {
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = posts; out.baseH = baseH; out.liftNow = 0;
  for (const p of posts) p.userData.h = p.scale.y;
  return lift;
}

/** Emoji shown on dispenser signs per ingredient kind. */
export const KIND_EMOJI: Record<string, string> = {
  patty: '🥩', cheese: '🧀', lettuce: '🥬', tomato: '🍅', pickle: '🥒', bacon: '🥓', onion: '🧅', chicken: '🍗',
  egg: '🍳', swiss: '🧀', jalapeno: '🌶️', wagyu: '🥩', mushroom: '🍄', clubBun: '🍞', plant: '🌱',
};

export class PropsKitchen {
  private chrome = new THREE.MeshStandardMaterial({ color: '#e8eef4', roughness: 0.12, metalness: 0.95 });
  private black = new THREE.MeshStandardMaterial({ color: '#1e1f22', roughness: 0.5, metalness: 0.4 });
  private copper = new THREE.MeshStandardMaterial({ color: '#c8743a', roughness: 0.3, metalness: 0.85 });
  private teal = new THREE.MeshStandardMaterial({ color: '#00bfa5', roughness: 0.4 });
  private cherry = new THREE.MeshStandardMaterial({ color: '#ff1744', roughness: 0.35 });
  private glove = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
  private robot = new THREE.MeshStandardMaterial({ color: '#ff6d00', roughness: 0.4, metalness: 0.2 });
  private brownSauce = new THREE.MeshStandardMaterial({ color: '#5a2412', roughness: 0.25 });
  private glass = new THREE.MeshStandardMaterial({ color: '#9fd8ff', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35 });
  private coil = new THREE.MeshBasicMaterial({ color: '#ff3a10', toneMapped: false });
  private cyan = new THREE.MeshBasicMaterial({ color: '#00e5ff', toneMapped: false });
  private magenta = new THREE.MeshBasicMaterial({ color: '#d500f9', toneMapped: false });
  private grill: THREE.MeshStandardMaterial;
  private dotted: THREE.CanvasTexture;

  constructor(private mats: Materials) {
    const t = canvasTexture(128, 128, (ctx) => {
      ctx.fillStyle = '#5a1f08'; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#ffa030';
      for (let i = 0; i < 4; i++) ctx.fillRect(0, i * 32 + 12, 128, 9);
      ctx.fillStyle = '#ffd060';
      for (let i = 0; i < 4; i++) ctx.fillRect(i * 32 + 12, 0, 5, 128);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    this.grill = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color('#ff8a20'), emissiveIntensity: 1.0, roughness: 0.5 });
    this.dotted = canvasTexture(256, 16, (ctx) => {
      ctx.clearRect(0, 0, 256, 16);
      ctx.fillStyle = '#ff6bff';
      for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 3, 18, 10);
    });
    this.dotted.wrapS = THREE.RepeatWrapping;
  }

  private handles(g: THREE.Group): KitchenHandles {
    return { group: g, parts: {}, fx: {} };
  }

  /** Arch with posts + lifting top beam and sign (like v0.1 stations). Returns the lifting group. */
  private arch(out: KitchenHandles, g: THREE.Group, w: number, z: number, tex: THREE.CanvasTexture, accent: THREE.Material, h = 4.3, postMat: THREE.Material = this.mats.steel): THREE.Group {
    const p1 = post(postMat, 0.13, h, -w / 2 - 0.12, z);
    const p2 = post(postMat, 0.13, h, w / 2 + 0.12, z);
    g.add(p1, p2);
    const top = addLift(out, g, [p1, p2], h);
    top.add(box(accent, w + 0.6, 0.32, 0.4, 0, h, z));
    const sw = Math.min(3.4, w * 0.8);
    const s = sign(tex, sw, sw * 0.5);
    s.position.set(0, h + 0.2 + sw * 0.25, z + 0.22);
    top.add(s);
    return top;
  }

  // ---------------------------------------------------------------- stations
  station(type: StationType, w: number, len: number, opt: { kind?: string; n?: number } = {}): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const z = -len / 2;
    switch (type) {
      case 'dispenser':
      case 'megaDispenser': {
        const mega = type === 'megaDispenser';
        const icon = KIND_EMOJI[opt.kind ?? 'patty'] ?? '🍔';
        const body = mega ? m.blue : m.white;
        const trim = mega ? m.yellow : m.green;
        const top = this.arch(out, g, w, z, signTexture(`x${opt.n ?? 4}`, icon, mega ? '#1e88e5' : '#2e7d32'), trim, 4.6);
        const hopper = new THREE.Group();
        hopper.position.set(0, 3.75, z);
        const bw = Math.min(w * 0.82, mega ? 6.4 : 2.8);
        hopper.add(mesh(new RoundedBoxGeometry(bw, 1.1, 1.5, 3, 0.18), body));
        hopper.add(box(trim, bw + 0.04, 0.22, 1.54, 0, 0.18, 0));
        if (mega) for (let i = -2; i <= 2; i++) hopper.add(box(m.hazard, 0.35, 1.12, 1.52, i * bw * 0.2, 0, 0));
        // funnels + clear chutes
        const chutes = mega ? 4 : 1;
        for (let i = 0; i < chutes; i++) {
          const cx = chutes === 1 ? 0 : (i / (chutes - 1) - 0.5) * bw * 0.75;
          const f = mesh(CONE, m.steel); f.scale.set(0.45, 0.6, 0.45); f.rotation.x = Math.PI; f.position.set(cx, -0.85, 0);
          const c = mesh(CYL, this.glass, false); c.scale.set(0.24, 0.7, 0.24); c.position.set(cx, -1.45, 0);
          hopper.add(f, c);
        }
        // big ingredient badge on the front
        const badge = sign(signTexture('', icon, '#ffffff', '#000000', 256, 256), 0.9, 0.9);
        badge.position.set(0, 0.05, 0.77);
        hopper.add(badge);
        top.add(hopper);
        out.parts.hopper = hopper;
        break;
      }
      case 'recipeDispenser': {
        const top = this.arch(out, g, w, z, signTexture('KIT', '🍔', '#00acc1'), this.cyan, 4.4, this.chrome);
        const panelMat = glowMat('#00e5ff', 0.16);
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, 3.6), panelMat);
        panel.position.set(0, 1.9, z);
        g.add(panel);
        const scan = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, 0.08), glowMat('#b8ffff', 0.9, true));
        scan.position.set(0, 1, z + 0.02);
        g.add(scan);
        out.parts.scan = scan;
        out.fx.panel = panelMat;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.75, 32).rotateX(-Math.PI / 2), glowMat('#00e5ff', 0.7));
        ring.position.set(0, 0.02, z);
        g.add(ring);
        const emitter = mesh(new THREE.CylinderGeometry(0.5, 0.7, 0.35, 20), this.chrome);
        emitter.position.set(0, 3.95, z);
        top.add(emitter);
        break;
      }
      case 'doubleGrill': {
        g.add(box(m.darkSteel, w, 0.08, len + 0.4, 0, 0.04, z, false));
        const grid = mesh(new THREE.PlaneGeometry(w - 0.3, len).rotateX(-Math.PI / 2), this.grill, false);
        grid.position.set(0, 0.085, z);
        g.add(grid);
        const top = this.arch(out, g, w, z, signTexture('x2 GRILL', '🔥', '#ff9800'), m.orange, 4.6, m.darkSteel);
        const lid = new THREE.Group();
        lid.position.set(0, 3.55, z);
        lid.add(mesh(new RoundedBoxGeometry(w - 0.2, 0.32, len, 2, 0.1), m.darkSteel));
        const under = mesh(new THREE.PlaneGeometry(w - 0.5, len - 0.3).rotateX(Math.PI / 2), this.grill, false);
        under.position.y = -0.17;
        lid.add(under);
        lid.add(box(m.orange, w - 0.1, 0.1, 0.25, 0, 0.2, len / 2 - 0.15));
        top.add(lid);
        out.parts.lid = lid;
        break;
      }
      case 'toaster': {
        g.add(box(m.darkSteel, w, 0.06, len + 0.4, 0, 0.03, z, false));
        for (let i = 0; i < 5; i++) g.add(box(this.coil, w - 0.6, 0.02, 0.08, 0, 0.07, -0.5 - i * (len - 1) / 4, false));
        const top = this.arch(out, g, w, z, signTexture('TOAST', '🍞', '#f9a825'), this.chrome, 4.4, this.chrome);
        const roof = mesh(new RoundedBoxGeometry(w + 0.3, 0.9, len + 0.2, 3, 0.3), this.chrome);
        roof.position.set(0, 3.7, z);
        top.add(roof);
        for (let i = 0; i < 5; i++) top.add(box(this.coil, w - 0.4, 0.06, 0.1, 0, 3.22, z + len / 2 - 0.5 - i * (len - 1) / 4, false));
        top.add(box(m.red, w + 0.34, 0.16, len + 0.24, 0, 3.32, z));
        out.parts.roof = roof;
        break;
      }
      case 'slicer': {
        const top = this.arch(out, g, w, z, signTexture('SLICE x2', '🥬', '#2e7d32'), m.green, 4.6);
        const housing = mesh(new RoundedBoxGeometry(w + 0.2, 1.5, len * 0.8, 3, 0.25), m.steel);
        housing.position.set(0, 3.7, z);
        top.add(housing);
        top.add(box(m.green, w + 0.24, 0.2, len * 0.8 + 0.04, 0, 3.05, z));
        const win = mesh(new THREE.PlaneGeometry(w * 0.55, 0.9), this.glass, false);
        win.position.set(0, 3.75, z + len * 0.4 + 0.01);
        top.add(win);
        const disc = new THREE.Group();
        disc.position.set(0, 3.75, z + len * 0.4 - 0.25);
        const d = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 24).rotateX(Math.PI / 2), this.chrome, false);
        disc.add(d);
        for (let i = 0; i < 3; i++) { const sp = box(m.darkSteel, 0.8, 0.06, 0.06, 0, 0, 0.03, false); sp.rotation.z = (i / 3) * Math.PI; disc.add(sp); }
        top.add(disc);
        out.parts.disc = disc;
        break;
      }
      case 'bbq': {
        const top = this.arch(out, g, w, z, signTexture('BBQ', '🍖', '#6d2f1e'), this.black, 4.4, m.darkSteel);
        const drum = mesh(new THREE.CylinderGeometry(0.85, 0.85, Math.min(w, 3.4), 24).rotateZ(Math.PI / 2), this.black);
        drum.position.set(0, 3.85, z);
        top.add(drum);
        top.add(box(m.red, 0.12, 1.72, 1.72, Math.min(w, 3.4) / 2 + 0.05, 3.85, z));
        const chimney = mesh(CYL, this.black); chimney.scale.set(0.2, 1.4, 0.2); chimney.position.set(-0.8, 5.0, z);
        top.add(chimney);
        out.parts.chimney = chimney;
        const noz = mesh(new THREE.ConeGeometry(0.22, 0.5, 12).rotateX(Math.PI), m.darkSteel);
        noz.position.set(0, 2.85, z);
        top.add(noz);
        const stream = mesh(new THREE.CylinderGeometry(0.12, 0.09, 1, 10).translate(0, -0.5, 0), this.brownSauce, false);
        stream.position.set(0, 2.6, z);
        stream.visible = false;
        top.add(stream);
        out.stream = stream;
        break;
      }
      default: break;
    }
    return out;
  }

  // ---------------------------------------------------------------- hazards
  /** Overhead pivot + pendulum spatula; blade height and rod length are set by World each frame. */
  spatula(amp: number): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const H = 6.4;
    const p1 = post(m.darkSteel, 0.22, H, -POST_X, 0);
    const p2 = post(m.darkSteel, 0.22, H, POST_X, 0);
    g.add(p1, p2, box(m.hazard, 0.55, 0.9, 0.55, -POST_X, 1.0, 0), box(m.hazard, 0.55, 0.9, 0.55, POST_X, 1.0, 0));
    const top = addLift(out, g, [p1, p2], H);
    top.add(box(m.darkSteel, POST_X * 2 + 0.6, 0.45, 0.6, 0, H, 0));
    const hub = mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.8, 16).rotateX(Math.PI / 2), m.red);
    hub.position.set(0, H - 0.1, 0);
    top.add(hub);
    out.parts.pivot = hub;
    // pendulum (positioned at the pivot in world space by World; rod scaled to length)
    const pend = new THREE.Group();
    const rod = mesh(CYL, m.red); // red handle
    rod.scale.set(0.12, 1, 0.12); rod.position.y = -0.5;
    pend.add(rod);
    const blade = new THREE.Group();
    blade.add(mesh(new RoundedBoxGeometry(KH.spatula.bladeHalf * 2, 1.0, 0.12, 2, 0.05), this.chrome));
    for (let i = -1; i <= 1; i++) blade.add(box(m.darkSteel, 0.12, 0.55, 0.13, i * 0.38, 0.05, 0, false));
    blade.add(box(m.red, KH.spatula.bladeHalf * 2 + 0.04, 0.14, 0.14, 0, 0.55, 0));
    pend.add(blade);
    g.add(pend);
    out.parts.pend = pend; out.parts.rod = rod; out.parts.blade = blade;
    // belt: sweep arc + moving danger shadow under the blade
    const a = Math.abs(amp);
    const arcMat = glowMat('#ff3b30', 0.16);
    g.add(decal(a * 2 + KH.spatula.bladeHalf * 2, 1.0, arcMat));
    for (const s of [-1, 1]) g.add(at(decal(0.12, 1.0, this.mats.red, 0.018), s * (a + KH.spatula.bladeHalf), 0.018, 0));
    const shadowMat = glowMat('#c0170e', 0.55);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), shadowMat);
    shadow.scale.set(KH.spatula.bladeHalf + 0.2, 1, 0.55);
    shadow.position.y = 0.02;
    shadow.renderOrder = 2;
    g.add(shadow);
    out.parts.shadow = shadow;
    return out;
  }

  /** Diner counter(s) with gloved hands on sleeves that reach over the belt edges. */
  hands(side: -1 | 0 | 1): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const sides = side === 0 ? [-1, 1] : [side];
    for (const s of sides) {
      // counter (cherry/teal diner block) just outside the rail
      g.add(box(this.teal, 1.3, 1.3, 2.4, s * 4.75, 0.25, 0));
      g.add(box(this.chrome, 1.4, 0.12, 2.5, s * 4.75, 0.95, 0));
      g.add(box(this.cherry, 1.32, 0.3, 2.42, s * 4.75, -0.2, 0));
      // danger zone on the belt: |x| >= reach on this side
      const zw = 3.6 - KH.hands.reach;
      const zm = glowMat('#ff3b30', 0.12);
      const zone = decal(zw, 1.6, zm);
      zone.position.x = s * (KH.hands.reach + zw / 2);
      g.add(zone);
      const edge = decal(0.1, 1.6, this.mats.red, 0.019);
      edge.position.x = s * KH.hands.reach;
      g.add(edge);
      out.fx[`zone${s}`] = zm;
      // arm: sleeve (cherry) + glove; World sets reach (x) and height
      const arm = new THREE.Group();
      const sleeve = mesh(CYL, this.cherry);
      sleeve.rotation.z = Math.PI / 2;
      sleeve.scale.set(0.24, 1, 0.24);
      arm.add(sleeve);
      const hand = new THREE.Group();
      hand.add(scaled(mesh(SPHERE, this.glove), 0.36, 0.22, 0.34));
      for (let f = 0; f < 4; f++) {
        const fing = mesh(new THREE.CapsuleGeometry(0.07, 0.3, 3, 8), this.glove);
        fing.rotation.z = Math.PI / 2;
        fing.position.set(-s * 0.38, 0, (f - 1.5) * 0.15);
        hand.add(fing);
      }
      const cuff = mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 16).rotateY(Math.PI / 2), this.glove);
      cuff.position.x = s * 0.3;
      hand.add(cuff);
      arm.add(hand);
      g.add(arm);
      out.parts[`arm${s}`] = arm;
      out.parts[`sleeve${s}`] = sleeve;
      out.parts[`hand${s}`] = hand;
    }
    const sg = sign(signTexture('HANDS!', '🙌', '#e5322b'), 1.3, 0.65);
    sg.position.set(sides[0] * 4.75, 2.0, 0);
    g.add(sg);
    return out;
  }

  /** Copper ring burners in a lane: pilot flames (telegraph) and a tall flame column (active). */
  flambe(w: number, len: number): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    g.add(box(this.black, w, 0.06, len, 0, 0.03, -len / 2, false));
    const t = 0.18;
    g.add(box(m.hazard, w + t * 2, 0.08, t, 0, 0.04, 0, false));
    g.add(box(m.hazard, w + t * 2, 0.08, t, 0, 0.04, -len, false));
    g.add(box(m.hazard, t, 0.08, len, -w / 2 - t / 2, 0.04, -len / 2, false));
    g.add(box(m.hazard, t, 0.08, len, w / 2 + t / 2, 0.04, -len / 2, false));
    const pilotMat = glowMat('#4fa3ff', 0.9, true);
    const flameMat = glowMat('#ff8a1a', 0.85, true);
    const coreMat = glowMat('#7ab8ff', 0.8, true);
    const pilots = new THREE.Group();
    const flames = new THREE.Group();
    const cols = Math.max(1, Math.round(w / 1.6));
    const rows = Math.max(1, Math.round(len / 1.5));
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = (c - (cols - 1) / 2) * (w / cols);
      const zz = -(r + 0.5) * (len / rows);
      const ring = mesh(new THREE.TorusGeometry(0.42, 0.08, 8, 24).rotateX(Math.PI / 2), this.copper, false);
      ring.position.set(x, 0.1, zz);
      g.add(ring);
      const pilot = new THREE.Mesh(CONE, pilotMat);
      pilot.scale.set(0.3, 0.35, 0.3); pilot.position.set(x, 0.28, zz);
      pilots.add(pilot);
      const f = new THREE.Mesh(CONE, flameMat);
      f.scale.set(0.55, 1, 0.55); f.position.set(x, 0.5, zz);
      const core = new THREE.Mesh(CONE, coreMat);
      core.scale.set(0.28, 0.5, 0.28); core.position.set(x, 0.3, zz);
      flames.add(f, core);
    }
    g.add(pilots, flames);
    out.parts.pilots = pilots; out.parts.flames = flames;
    out.fx.pilot = pilotMat; out.fx.flame = flameMat; out.fx.core = coreMat;
    const sg = sign(signTexture('FLAMBÉ', '🔥', '#e5322b'), 1.4, 0.7);
    sg.position.set(w / 2 - 0.3, 1.3, 0);
    g.add(sg, post(m.darkSteel, 0.05, 1.0, w / 2 - 0.3, -0.05));
    return out;
  }

  /** Yellow/black overhead rail with an orange robot claw and a projected red target ring. */
  claw(range: number): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const H = 6.6;
    const p1 = post(m.darkSteel, 0.24, H, -POST_X, 0);
    const p2 = post(m.darkSteel, 0.24, H, POST_X, 0);
    g.add(p1, p2);
    const top = addLift(out, g, [p1, p2], H);
    top.add(box(m.hazard, POST_X * 2 + 0.6, 0.5, 0.7, 0, H, 0));
    const carriage = new THREE.Group();
    carriage.position.y = H - 0.45;
    carriage.add(mesh(new RoundedBoxGeometry(1.0, 0.5, 0.9, 2, 0.1), this.robot));
    top.add(carriage);
    out.parts.carriage = carriage;
    const rod = mesh(CYL, m.steel);
    rod.scale.set(0.12, 1, 0.12);
    g.add(rod);
    out.parts.rod = rod;
    const head = new THREE.Group();
    head.add(mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.4, 16), this.robot));
    head.add(at(scaled(mesh(SPHERE, this.black), 0.18, 0.18, 0.18), 0, -0.25, 0));
    const fingers = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group();
      arm.rotation.y = (i / 3) * Math.PI * 2;
      const f1 = box(m.darkSteel, 0.12, 0.6, 0.12, 0.36, -0.45, 0);
      f1.rotation.z = 0.45;
      const f2 = box(this.robot, 0.11, 0.45, 0.11, 0.42, -0.9, 0);
      f2.rotation.z = -0.35;
      arm.add(f1, f2);
      fingers.add(arm);
    }
    head.add(fingers);
    g.add(head);
    out.parts.head = head; out.parts.fingers = fingers;
    const ringMat = glowMat('#ff2a1a', 0.75);
    const ring = new THREE.Mesh(new THREE.RingGeometry(KH.claw.ring - 0.16, KH.claw.ring, 36).rotateX(-Math.PI / 2), ringMat);
    ring.position.y = 0.022;
    ring.renderOrder = 2;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(KH.claw.ring - 0.16, 28).rotateX(-Math.PI / 2), glowMat('#ff2a1a', 0.22));
    dot.position.y = 0.02;
    ring.add(dot);
    g.add(ring);
    out.parts.ring = ring;
    out.fx.ring = ringMat;
    // the rail's reach on the belt
    g.add(decal(range * 2 + KH.claw.ring * 2, 0.12, glowMat('#ffc400', 0.5)));
    return out;
  }

  /** Chrome posts with a magenta beam at height h; dotted beam = telegraph. Never red/green. */
  laser(w: number, h: number): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const half = w / 2 + 0.25;
    for (const s of [-1, 1]) {
      g.add(post(this.chrome, 0.16, h + 1.0, s * half, 0));
      const em = box(m.darkSteel, 0.42, 0.42, 0.42, s * half, h, 0);
      g.add(em);
      const lens = mesh(SPHERE, this.magenta, false);
      lens.scale.setScalar(0.13);
      lens.position.set(s * (half - 0.22), h, 0);
      g.add(lens);
    }
    const beamMat = glowMat('#ff4dff', 0.95, true);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w + 0.3, 10).rotateZ(Math.PI / 2), beamMat);
    beam.position.y = h;
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, w + 0.3, 12, 1, true).rotateZ(Math.PI / 2), glowMat('#d500f9', 0.35, true));
    beam.add(glow);
    g.add(beam);
    out.parts.beam = beam;
    out.fx.beam = beamMat;
    const dotMat = new THREE.MeshBasicMaterial({ map: this.dotted, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.dotted.repeat.set((w + 0.3) / 1.0, 1);
    const dots = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.3, 0.14), dotMat);
    dots.position.set(0, h, 0.02);
    const dots2 = dots.clone(); dots2.rotation.x = Math.PI / 2; dots2.position.set(0, h, 0);
    g.add(dots, dots2);
    out.parts.dots = dots; out.parts.dots2 = dots2;
    out.fx.dots = dotMat;
    // floor line under the beam + a height marker sign
    g.add(decal(w, 0.14, glowMat('#d500f9', 0.6)));
    const sg = sign(signTexture('LASER', '⚡', '#8e24aa'), 1.2, 0.6);
    sg.position.set(half, h + 1.45, 0);
    g.add(sg);
    return out;
  }
}
