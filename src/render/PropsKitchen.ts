// Visuals for the v0.2 stations and the kitchen obstacles. Static parts are merged kit geometry
// (cached per size); animated parts are named in `parts` / `fx` and driven by World
// (updateKitchenStation / updateKitchenHazard). Hazards keep the red / hazard-stripe danger language;
// positive stations use their own colour, a big sign and the telescopic arch from propKit.

import * as THREE from 'three';
import { KITCHEN_HAZARDS as KH } from '../config/balance';
import type { StationType } from '../config/segments';
import { F, type Kit } from './kit';
import { canvasTexture } from './geo';
import type { Materials } from './Materials';
import type { PropHandles } from './Props';
import { addKit, arch, kitGeo, signMesh, signTex, warnPost } from './propKit';
import { glbStation } from './StationModels';
import { HZ, HazardModels, LASER_SIGN_DY, hzAdd, hzClawGantry, hzUnit } from './HazardModels';
import { TALL } from '../config/towerMode';

export interface KitchenHandles extends PropHandles {
  /** Named animated parts (see World.updateKitchenProps). */
  parts: Record<string, THREE.Object3D>;
  /** Per-instance materials whose opacity/colour animates. */
  fx: Record<string, THREE.MeshBasicMaterial>;
  /** Spatula: hinge-to-tip arm length and its blade part (see spatula()). */
  armLength?: number;
  bladeLength?: number;
}

const PI = Math.PI;
const POST_X = 4.15; // outside the belt (half width 3.6 + rails)
const CHROME = '#eef2f6', STEEL = '#c9d3de', DARK = '#2b2f37';
const stripes = (s = 0.4) => (x: number, y: number, z: number) => ((Math.floor((x + y + z + 50) / s) & 1) ? '#24262b' : '#ffcc1a');

function glowMat(color: string, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}
/** Unit-height mesh (y from -0.5 to 0.5) for parts World stretches along y. */
function unitMesh(parent: THREE.Object3D, mats: Materials, key: string, build: (k: Kit) => void): THREE.Mesh {
  const g = kitGeo(key, build);
  const m = new THREE.Mesh(g.lit!, mats.kit);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Emoji shown on dispenser signs per ingredient kind. */
export const KIND_EMOJI: Record<string, string> = {
  patty: '🥩', cheese: '🧀', lettuce: '🥬', tomato: '🍅', pickle: '🥒', bacon: '🥓', onion: '🧅', chicken: '🍗',
  egg: '🍳', swiss: '🧀', jalapeno: '🌶️', wagyu: '🥩', mushroom: '🍄', clubBun: '🍞', plant: '🌱',
};

/** Classic telescopic gantry for hazards: posts at ±POST_X, beam at H (lift contract with posts = []). */
function gantry(out: PropHandles, g: THREE.Group, mats: Materials, H: number, key: string, beam: (k: Kit) => void): THREE.Group {
  addKit(g, mats, kitGeo(`gantryBase|${H}|${key}`, (k) => {
    for (const s of [-1, 1]) {
      const x = s * POST_X;
      k.rbox(1.0, 0.18, 1.0, 0.06, x, 0, 0, { c: DARK, ...F.steel });
      k.rbox(0.6, 2.6, 0.6, 0.12, x, 0.18, 0, { c: stripes(0.45), ...F.paint });
      k.rbox(0.66, 0.14, 0.66, 0.05, x, 2.75, 0, { c: CHROME, ...F.chrome, ao: 0 });
    }
  }));
  const lift = new THREE.Group();
  g.add(lift);
  out.lift = lift; out.posts = []; out.baseH = H; out.liftNow = 0;
  addKit(lift, mats, kitGeo(`gantryTop|${H}|${key}`, (k) => {
    for (const s of [-1, 1]) k.cyl(0.2, 0.2, 70 + H, s * POST_X, -70, 0, { c: '#3a404b', ...F.steel, ao: 0 }, 12);
    beam(k);
  }));
  return lift;
}

export class PropsKitchen {
  private dotted: THREE.CanvasTexture;
  private grillMat: THREE.MeshStandardMaterial;
  private flameMat = glowMat('#ff8a1a', 0.9, true);
  private flameInner = glowMat('#ffd060', 0.9, true);

  constructor(private mats: Materials) {
    this.dotted = canvasTexture(256, 16, (ctx) => {
      ctx.clearRect(0, 0, 256, 16);
      ctx.fillStyle = '#ff6bff';
      for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 3, 18, 10);
    });
    this.dotted.wrapS = THREE.RepeatWrapping;
    const t = canvasTexture(128, 128, (ctx) => {
      ctx.fillStyle = '#3a1406'; ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 40; i++) {
        const x = (i * 37) % 128, y = (i * 71) % 128, r = 6 + (i % 5) * 3;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, '#ffd060'); g.addColorStop(0.5, '#ff7a1a'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    this.grillMat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.0, roughness: 0.8 });
  }

  private handles(g: THREE.Group): KitchenHandles {
    return { group: g, parts: {}, fx: {} };
  }

  // ---------------------------------------------------------------- stations
  station(type: StationType, w: number, len: number, opt: { kind?: string; n?: number } = {}): KitchenHandles {
    const glb = glbStation(type, w, len, opt, { coal: this.grillMat }); // stations.glb
    if (glb) return glb;
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const z = -len / 2;
    switch (type) {
      case 'dispenser':
      case 'megaDispenser': {
        const mega = type === 'megaDispenser';
        const icon = KIND_EMOJI[opt.kind ?? 'patty'] ?? '🍔';
        const col = mega ? '#1f6fe0' : '#22a447';
        const H = 4.6;
        const top = arch(out, g, m, w, z, {
          color: col, h: H, key: type, light: '#eafff0', sleeve: mega ? '#24262b' : '#3a404b',
          sign: signTex(`x${opt.n ?? 4}`, icon, mega ? '#1f6fe0' : '#1fa34a', { sub: mega ? 'MEGA DROP' : 'FREE FOOD' }),
        }, len);
        const hopper = new THREE.Group();
        hopper.position.set(0, H - 0.85, z);
        const bw = Math.min(w * 0.82, mega ? 6.4 : 2.8);
        addKit(hopper, m, kitGeo(`hopper|${bw}|${mega}`, (k) => {
          k.rbox(bw, 1.25, 1.6, 0.22, 0, -0.45, 0, { c: mega ? '#ffcc1a' : '#ffffff', ...F.gloss }, 0, 0, 0, 2);
          k.rbox(bw + 0.06, 0.22, 1.66, 0.08, 0, -0.5, 0, { c: col, ...F.gloss, ao: 0 });
          if (mega) for (let i = -2; i <= 2; i++) k.box(0.22, 1.0, 0.02, i * bw * 0.2, -0.3, 0.81, { c: '#24262b', ...F.paint, ao: 0 });
          // glass window frame
          k.rbox(1.06, 0.96, 0.08, 0.1, 0, -0.33, 0.78, { c: CHROME, ...F.chrome, ao: 0 });
          const chutes = mega ? 4 : 1;
          for (let i = 0; i < chutes; i++) {
            const cx = chutes === 1 ? 0 : (i / (chutes - 1) - 0.5) * bw * 0.75;
            k.cyl(0.42, 0.22, 0.55, cx, -1.0, 0, { c: STEEL, ...F.steel }, 14);
            k.cyl(0.24, 0.24, 0.5, cx, -1.5, 0, { c: '#bfe8ff', ...F.glass, ao: 0 }, 12);
            k.torus(0.25, 0.04, cx, -1.48, 0, { c: col, ...F.gloss, ao: 0 }, PI / 2, 0, 0, 12, 4);
          }
          for (const s of [-1, 1]) k.sphere(0.09, s * (bw / 2 - 0.25), 0.55, 0.65, { c: '#43ff7a', glow: true }, 1, 1, 1, 6, 4);
        }));
        const badge = signMesh(signTex('', icon, '#ffffff', { w: 256, h: 256 }), 0.92, 0.92);
        badge.position.set(0, -0.33, 0.83);
        hopper.add(badge);
        top.add(hopper);
        out.parts.hopper = hopper;
        break;
      }
      case 'recipeDispenser': {
        const H = 4.4;
        const top = arch(out, g, m, w, z, {
          color: '#00acc1', trim: '#eef3fb', h: H, key: 'kit', light: '#9ffcff', sleeve: '#eef3fb',
          sign: signTex('RECIPE KIT', '🍔', '#00a5c4', { sub: 'PRINT A RECIPE' }),
          base: (k) => {
            k.add(new THREE.RingGeometry(0.7, 0.86, 40).rotateX(-PI / 2).translate(0, 0.02, z), { c: '#2ff3ff', glow: true });
            k.add(new THREE.RingGeometry(0.3, 0.38, 32).rotateX(-PI / 2).translate(0, 0.02, z), { c: '#ff3fd2', glow: true });
            for (const s of [-1, 1]) k.box(0.06, 2.0, 0.06, s * (w / 2 + 0.24), 0.3, z + 0.32, { c: '#2ff3ff', glow: true });
          },
          top: (k) => {
            k.lathe([[0, 0], [0.72, 0], [0.6, 0.45], [0.2, 0.6], [0, 0.6]], 0, H - 0.55, z, { c: '#eef3fb', ...F.gloss }, 18, 1, 1, 1, PI);
            k.torus(0.6, 0.05, 0, H - 0.95, z, { c: '#2ff3ff', glow: true }, PI / 2, 0, 0, 18, 4);
            k.cyl(0.2, 0.2, 0.06, 0, H - 1.17, z, { c: '#ff3fd2', glow: true }, 12);
          },
        }, len);
        void top;
        const panelMat = glowMat('#00e5ff', 0.16);
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, 3.6), panelMat);
        panel.position.set(0, 1.9, z);
        g.add(panel);
        const scan = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, 0.08), glowMat('#b8ffff', 0.9, true));
        scan.position.set(0, 1, z + 0.02);
        g.add(scan);
        out.parts.scan = scan;
        out.fx.panel = panelMat;
        break;
      }
      case 'doubleGrill': {
        addKit(g, m, kitGeo(`dgrill|${w}|${len}`, (k) => grillBase(k, w, len, '#ff9800')), false);
        const coals = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, len).rotateX(-PI / 2), this.grillMat);
        coals.position.set(0, 0.1, z);
        g.add(coals);
        const H = 4.6;
        const top = arch(out, g, m, w, z, { color: '#ff9800', h: H, key: 'dgrill', light: '#ffc070', sign: signTex('x2 GRILL', '🔥', '#f08400', { sub: '+1 PATTY EACH' }) }, len);
        const lid = new THREE.Group();
        lid.position.set(0, 3.55, z);
        addKit(lid, m, kitGeo(`dgrillLid|${w}|${len}`, (k) => {
          k.rbox(w - 0.1, 0.42, len, 0.16, 0, -0.2, 0, { c: '#3a3f48', ...F.steel }, 0, 0, 0, 2);
          k.rbox(w - 0.4, 0.16, len - 0.3, 0.06, 0, 0.18, 0, { c: '#ff9800', ...F.gloss, ao: 0 });
          k.box(w - 0.5, 0.03, len - 0.4, 0, -0.23, 0, { c: '#ff7a1a', glow: true });
          k.bar(0.07, w - 1.0, 0, 0.0, len / 2 + 0.16, { c: CHROME, ...F.chrome, ao: 0 }, 'x', 8);
          for (const s of [-1, 1]) k.box(0.1, 0.24, 0.2, s * (w / 2 - 0.8), -0.06, len / 2 + 0.06, { c: CHROME, ...F.chrome, ao: 0 });
        }));
        top.add(lid);
        out.parts.lid = lid;
        break;
      }
      case 'toaster': {
        const H = 4.4;
        addKit(g, m, kitGeo(`toastBase|${w}|${len}`, (k) => {
          k.rbox(w + 0.1, 0.08, len + 0.3, 0.03, 0, 0, z, { c: '#3a3f48', ...F.steel });
          for (let i = 0; i < 6; i++) k.box(w - 0.6, 0.03, 0.08, 0, 0.08, -0.4 - i * (len - 0.8) / 5, { c: '#ff4a12', glow: true });
        }), false);
        const top = arch(out, g, m, w, z, { color: '#e21e3c', trim: '#eef2f6', h: H, key: 'toast', light: '#ff7a3a', sleeve: '#dfe6ee', sign: signTex('TOASTER', '🍞', '#e21e3c', { sub: '+15% BUNS' }) }, len);
        void top;
        const roof = new THREE.Group();
        out.lift!.add(roof);
        addKit(roof, m, kitGeo(`toastRoof|${w}|${len}`, (k) => {
          // chrome toaster tunnel with slots and a lever
          k.rbox(w + 0.4, 1.1, len + 0.3, 0.42, 0, H - 1.0, z, { c: '#e9eef3', ...F.chrome, ao: 0.15 }, 0, 0, 0, 2);
          for (const s of [-1, 1]) k.rbox(w * 0.32, 0.06, len - 0.6, 0.03, s * w * 0.2, H + 0.1, z, { c: '#1a1d22', r: 0.8, ao: 0 });
          k.box(w + 0.44, 0.16, len + 0.34, 0, H - 0.75, z, { c: '#e21e3c', ...F.gloss, ao: 0 });
          for (let i = 0; i < 6; i++) k.box(w - 0.3, 0.05, 0.1, 0, H - 1.04, z + len / 2 - 0.3 - i * (len - 0.6) / 5, { c: '#ff5a1a', glow: true });
          k.rbox(0.25, 0.5, 0.3, 0.08, w / 2 + 0.3, H - 0.4, z + len / 2 - 0.3, { c: '#24262b', ...F.gloss });
        }));
        out.parts.roof = roof;
        break;
      }
      case 'slicer': {
        const H = 4.6;
        const top = arch(out, g, m, w, z, {
          color: '#22a447', h: H, key: 'slicer', light: '#d8ffd8', sign: signTex('SLICER', '🥬', '#1f9a44', { sub: 'VEGGIES x2' }),
          top: (k) => {
            k.rbox(w + 0.3, 1.55, len * 0.8, 0.3, 0, H - 1.1, z, { c: '#f4f7fa', ...F.gloss }, 0, 0, 0, 2);
            k.box(w + 0.34, 0.22, len * 0.8 + 0.04, 0, H - 1.12, z, { c: '#22a447', ...F.gloss, ao: 0 });
            k.rbox(1.25, 1.0, 0.08, 0.2, 0, H - 0.85, z + len * 0.4, { c: '#9fd8ff', ...F.glass, ao: 0 });
            k.torus(0.55, 0.05, 0, H - 0.35, z + len * 0.4 + 0.04, { c: '#22a447', ...F.gloss, ao: 0 }, 0, 0, 0, 20, 5);
            for (const s of [-1, 1]) k.sphere(0.1, s * (w / 2 - 0.1), H + 0.2, z + len * 0.4, { c: '#43ff7a', glow: true }, 1, 1, 1, 6, 4);
          },
        }, len);
        const disc = new THREE.Group();
        disc.position.set(0, H - 0.35, z + len * 0.4 - 0.08);
        addKit(disc, m, kitGeo('slicerDisc', (k) => {
          k.cyl(0.46, 0.46, 0.05, 0, -0.025, 0, { c: '#f4f8fc', ...F.chrome, ao: 0 }, 24, PI / 2);
          k.cyl(0.12, 0.12, 0.1, 0, -0.05, 0, { c: '#22a447', ...F.gloss, ao: 0 }, 10, PI / 2);
          for (let i = 0; i < 3; i++) k.box(0.8, 0.06, 0.07, 0, 0, 0.03, { c: '#5a6470', ...F.steel, ao: 0 }, 0, 0, (i / 3) * PI);
        }), false);
        top.add(disc);
        out.parts.disc = disc;
        break;
      }
      case 'bbq': {
        const H = 4.4;
        const dw = Math.min(w, 3.4);
        const top = arch(out, g, m, w, z, {
          color: '#5a2a1a', trim: '#24262b', h: H, key: 'bbq', light: '#ff8a3a', sleeve: '#24262b', board: false,
          top: (k) => {
            k.bar(0.92, dw, 0, H - 0.45, z, { c: '#1e1f22', ...F.steel }, 'x', 24);
            for (const s of [-1, 1]) k.bar(0.97, 0.12, s * dw / 2, H - 0.45, z, { c: '#7a3218', ...F.gloss, ao: 0 }, 'x', 24);
            k.bar(0.06, dw * 0.6, 0, H + 0.62, z + 0.5, { c: CHROME, ...F.chrome, ao: 0 }, 'x', 8);
            k.cyl(0.24, 0.26, 1.25, -0.8, H + 0.1, z, { c: '#1e1f22', ...F.steel }, 12);
            k.cyl(0.34, 0.34, 0.1, -0.8, H + 1.32, z, { c: '#1e1f22', ...F.steel }, 12);
            k.cyl(0.2, 0.2, 0.1, 0.6, H + 0.15, z + 0.78, { c: '#f4f4f4', ...F.gloss, ao: 0 }, 12, PI / 2);
            k.cone(0.22, 0.5, 0, H - 1.38, z, { c: '#3a3f48', ...F.steel }, 12, PI);
            k.box(dw * 0.7, 0.04, 0.5, 0, H - 1.38, z, { c: '#ff5a1a', glow: true });
          },
        }, len);
        const sg = signMesh(signTex('BBQ SMOKER', '🍖', '#7a3218', { sub: '+12% SAUCE' }), 2.9, 1.45);
        sg.position.set(0, H - 0.45, z + 0.96);
        top.add(sg);
        const chimney = new THREE.Object3D();
        chimney.position.set(-0.8, H + 1.3, z);
        top.add(chimney);
        out.parts.chimney = chimney;
        const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 1, 10).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: '#5a2412', roughness: 0.2 }));
        stream.scale.y = H - 2.6;
        stream.position.set(0, H - 1.88, z);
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
  /**
   * Barrier spatula (2026-12-04): a long-handled kitchen spatula hinged on a hazard-striped post just outside
   * one belt edge; the hinge axis runs along the track (z), so the arm swings in the x-y plane.
   *
   * Handle contract (World.updateKitchenHazard drives it; a Blender GLB may replace the placeholder if it keeps
   * this contract — `public/models/hazards.glb`, node `hz_spatula` with child empties `hz_spatula_pivot` and
   * `hz_spatula_tip`):
   * - The group origin is on the belt-top plane (y = 0) at the hinge x (World places it at x = side * hingeX).
   * - The model is built for side -1 (post on the left, arm pointing +x toward the belt when down). Right-side
   *   instances mirror the `mount` child with scale.x = -1, so the model must carry no text.
   * - `parts.pivot`: Object3D at the hinge (local (0, KH.spatula.hingeY, 0)). World animates only rotation.z:
   *   0 = arm flat over its half of the belt (the blade lies just above the belt), PI/2 = straight up; raised is
   *   ~1.78 (up and slightly back), the wind-up ~2.12.
   * - `parts.blade`: the blade group (child of the pivot, origin on the handle axis where the blade starts);
   *   World scales it for the impact squash. The blade is a flat slotted turner lying in the swing plane, so
   *   its face looks at the gameplay camera in every pose; its bottom edge is ~0.08 above the belt when flat.
   * - `armLength`: hinge to blade tip along the arm (= hingeX + tipPastCentre, so the tip stops 0.2 past the
   *   centre line); `bladeLength`: the blade part of it. The hit depth along the track is KH.spatula.depth.
   */
  spatula(side: -1 | 1): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const SP = KH.spatula;
    const HY = SP.hingeY;
    const L = SP.hingeX + SP.tipPastCentre;
    const BL = 1.7; // blade length along the arm
    const BH = 1.1, BT = 0.08; // blade height (swing plane) and thickness (z)
    const B0 = -(HY - 0.08); // blade bottom edge below the handle axis (just above the belt when flat)
    const RED = '#e5322b';
    const mount = new THREE.Group();
    mount.scale.x = side < 0 ? 1 : -1;
    g.add(mount);
    // TALL (experimental): the post rides `postLift` (World: postLift.y = hingeY - SP.hingeY, pivot.y = hingeY) with a
    // telescopic extension pole below it, so the hinge can follow a tall drawn tower
    if (TALL && HZ.spatulaPostTall()) {
      const postLift = new THREE.Group();
      mount.add(postLift);
      hzAdd(postLift, HZ.spatulaPostTall());
      out.parts.postLift = postLift;
    } else if (!hzAdd(mount, HZ.spatulaPost())) addKit(mount, m, kitGeo('spatPost', (k) => { // hazards.glb
      k.rbox(1.1, 0.16, 1.1, 0.05, 0, 0, -0.55, { c: DARK, ...F.steel });
      k.rbox(0.52, HY + 0.42, 0.52, 0.1, 0, 0.16, -0.55, { c: stripes(0.4), ...F.paint });
      k.rbox(0.62, 0.12, 0.62, 0.04, 0, HY + 0.58, -0.55, { c: CHROME, ...F.chrome, ao: 0 });
      k.rbox(0.78, 0.78, 0.5, 0.14, 0, HY - 0.39, -0.32, { c: '#3a404b', ...F.paint });
      k.bar(0.11, 0.78, 0, HY, -0.12, { c: CHROME, ...F.chrome, ao: 0 }, 'z', 12);
      k.sphere(0.15, 0, HY + 0.82, -0.55, { c: '#ff3b30', glow: true }, 1, 1, 1, 10, 8);
    }));
    const pivot = new THREE.Group();
    pivot.position.set(0, HY, 0);
    const rig = HZ.spatulaRig(); // hazards.glb: pivot / blade / tip from the model (same contract)
    if (rig) pivot.position.copy(rig.pivot);
    mount.add(pivot);
    // arm: striped counterweight behind the hinge, hub, long red handle with a black grip and a chrome ferrule
    const h1 = L - BL - 0.12;
    if (!hzAdd(pivot, HZ.spatulaArm())) addKit(pivot, m, kitGeo('spatArm', (k) => {
      k.rbox(0.8, 0.6, 0.52, 0.12, -0.64, -0.3, 0, { c: (x) => ((Math.floor((x + 10) / 0.22) & 1) ? '#24262b' : '#ffcc1a'), ...F.paint });
      k.cyl(0.28, 0.28, 0.44, 0, 0, -0.22, { c: DARK, ...F.steel }, 16, PI / 2);
      k.cyl(0.13, 0.13, 0.48, 0, 0, -0.24, { c: CHROME, ...F.chrome, ao: 0 }, 12, PI / 2);
      k.bar(0.14, h1 - 0.25, (0.25 + h1) / 2, 0, 0, { c: RED, ...F.gloss, ao: 0 }, 'x', 14);
      for (let i = 0; i < 4; i++) k.bar(0.155, 0.08, 0.5 + i * 0.17, 0, 0, { c: '#24262b', ...F.rubber, ao: 0 }, 'x', 14);
      k.bar(0.16, 0.34, h1 - 0.1, 0, 0, { c: CHROME, ...F.chrome, ao: 0 }, 'x', 14);
    }));
    // blade: a big slotted stainless turner in the swing plane (its face looks at the camera in every pose),
    // bottom edge just above the belt when the arm is flat, red safety edge on the tip
    const blade = new THREE.Group();
    blade.position.set(L - BL, 0, 0);
    if (rig) blade.position.copy(rig.blade);
    if (!hzAdd(blade, HZ.spatulaBlade())) addKit(blade, m, kitGeo('spatBladeBarrier', (k) => {
      k.rbox(BL, BH, BT, 0.07, BL / 2, B0, 0, { c: (_x, y) => (y > B0 + BH - 0.12 ? '#dfe5ec' : '#eef2f6'), ...F.chrome, ao: 0.12 }, 0, 0, 0, 2);
      for (let i = 0; i < 4; i++) k.rbox(0.11, BH * 0.56, BT + 0.012, 0.04, 0.42 + i * 0.3, B0 + BH * 0.2, 0, { c: '#30343b', r: 0.6, ao: 0 });
      k.rbox(0.5, 0.36, BT + 0.08, 0.05, 0.12, -0.2, 0, { c: STEEL, ...F.chrome, ao: 0 }); // rivet plate on the tang
      for (const x of [0, 0.24]) k.bolt(x, -0.02, (BT + 0.08) / 2, 0.05, { c: DARK, ...F.steel });
      k.box(0.08, BH - 0.1, BT + 0.02, BL - 0.05, B0 + 0.05, 0, { c: '#ff3b30', glow: true });
    }));
    pivot.add(blade);
    out.parts.mount = mount; out.parts.pivot = pivot; out.parts.blade = blade;
    out.armLength = L; out.bladeLength = BL;
    if (rig) { out.armLength = rig.armLength; out.bladeLength = rig.bladeLength; }
    // no belt markings or sign on the belt: the arm and its real sun shadow carry the read
    return out;
  }

  /** Diner counter(s) with cartoon gloved hands on sleeves that reach over the belt edges. */
  hands(side: -1 | 0 | 1): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const sides = side === 0 ? [-1, 1] : [side];
    const glb = hzAdd(g, HZ.handsStatic(sides)); // hazards.glb: counters + sign board
    for (const s of sides) {
      if (!glb) addKit(g, m, kitGeo(`handsCounter|${s}`, (k) => {
        const x = s * 4.85;
        k.rbox(1.5, 1.4, 2.6, 0.12, x, -0.45, 0, { c: '#14b8a6', ...F.gloss });
        k.box(1.56, 0.3, 2.66, x, -0.45, 0, { c: '#e21e3c', ...F.gloss, ao: 0 });
        for (let i = 0; i < 3; i++) k.box(0.04, 0.08, 2.62, x - s * 0.76, 0.1 + i * 0.25, 0, { c: CHROME, ...F.chrome, ao: 0 });
        k.rbox(1.66, 0.16, 2.76, 0.06, x, 0.95, 0, { c: CHROME, ...F.chrome, ao: 0 });
        // service hatch the arms come out of
        k.rbox(0.9, 1.1, 0.12, 0.1, x + s * 0.1, 1.1, -0.9, { c: '#e21e3c', ...F.gloss });
        k.rbox(0.9, 1.1, 0.12, 0.1, x + s * 0.1, 1.1, 0.9, { c: '#e21e3c', ...F.gloss });
        k.box(0.95, 0.1, 1.9, x + s * 0.1, 2.15, 0, { c: '#ffcc1a', ...F.gloss, ao: 0 });
        k.sphere(0.14, x + s * 0.1, 2.35, 0, { c: '#ff3b30', glow: true }, 1, 1, 1, 8, 6);
      }));
      // arm: sleeve (cherry) + glove; World sets reach (x) and height
      const arm = new THREE.Group();
      const sleeve = (glb && hzUnit(arm, 'hz_hands_sleeve')) || unitMesh(arm, m, 'handSleeve', (k) => {
        k.cyl(0.26, 0.26, 1, 0, -0.5, 0, { c: '#e21e3c', ...F.gloss, ao: 0 }, 14);
      });
      sleeve.rotation.z = PI / 2;
      const hand = new THREE.Group();
      if (!hzAdd(hand, HZ.glove(s))) addKit(hand, m, kitGeo(`glove|${s}`, (k) => glove(k, s)));
      arm.add(hand);
      g.add(arm);
      out.parts[`arm${s}`] = arm;
      out.parts[`sleeve${s}`] = sleeve;
      out.parts[`hand${s}`] = hand;
    }
    if (TALL && glb) {
      // TALL: vertical telescopic masts at the hatches the sleeves ride up on (both in one mesh, unit height from
      // y 2.2; World: mast.scale.y = sleeveY - 2.2, visible only while sleeveY > 2.3), behind the sign plane
      const mast = new THREE.Group();
      mast.position.set(0, 2.2, -0.35);
      hzAdd(mast, HZ.handsMasts(sides));
      mast.visible = false;
      g.add(mast);
      out.parts.mast = mast;
    }
    const sg = signMesh(signTex('HANDS!', '🙌', '#e5322b', { style: 'warn' }), 2.2, 1.1);
    sg.position.set(sides[0] * 4.85, 3.05, 0);
    g.add(sg);
    return out;
  }

  /** Copper ring burners in a lane: blue pilot flames (telegraph) and a tall flame column (active). */
  flambe(w: number, len: number): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const cols = Math.max(1, Math.round(w / 1.6));
    const rows = Math.max(1, Math.round(len / 1.5));
    const spots: Array<[number, number]> = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) spots.push([(c - (cols - 1) / 2) * (w / cols), -(r + 0.5) * (len / rows)]);
    if (!hzAdd(g, HZ.flambe(w, len, spots), false)) addKit(g, m, kitGeo(`flambe|${w}|${len}`, (k) => { // hazards.glb
      k.rbox(w, 0.1, len, 0.04, 0, 0, -len / 2, { c: '#1c1d21', ...F.steel });
      for (const [x, zz] of spots) {
        k.torus(0.44, 0.09, x, 0.12, zz, { c: '#c8743a', ...F.brass }, PI / 2, 0, 0, 24, 8);
        k.cyl(0.36, 0.36, 0.05, x, 0.08, zz, { c: '#2a1a12', ...F.steel, ao: 0 }, 18);
        for (let i = 0; i < 8; i++) k.box(0.05, 0.04, 0.05, x + Math.cos(i * 0.785) * 0.44, 0.2, zz + Math.sin(i * 0.785) * 0.44, { c: '#4fa3ff', glow: true });
      }
      // gas line + valve at the side
      k.bar(0.07, len, w / 2 + 0.3, 0.1, -len / 2, { c: '#c8743a', ...F.brass, ao: 0 }, 'z', 8);
      k.torus(0.18, 0.04, w / 2 + 0.3, 0.32, -0.2, { c: '#e5322b', ...F.gloss, ao: 0 }, PI / 2, 0, 0, 12, 4);
      warnPost(k, -w / 2 - 0.05, 0.25, 1.5);
    }), false);
    const pilotMat = glowMat('#4fa3ff', 0.9, true);
    const pilots = new THREE.Group();
    const flames = new THREE.Group();
    const flameGeo = new THREE.LatheGeometry([[0.001, 0], [0.42, 0.08], [0.5, 0.25], [0.38, 0.55], [0.18, 0.82], [0.001, 1.0]].map(([a, b]) => new THREE.Vector2(a, b)), 12);
    const coreGeo = new THREE.LatheGeometry([[0.001, 0], [0.26, 0.06], [0.28, 0.2], [0.14, 0.5], [0.001, 0.62]].map(([a, b]) => new THREE.Vector2(a, b)), 10);
    const pilotGeo = new THREE.LatheGeometry([[0.001, 0], [0.16, 0.05], [0.1, 0.22], [0.001, 0.34]].map(([a, b]) => new THREE.Vector2(a, b)), 8);
    for (const [x, zz] of spots) {
      const p = new THREE.Mesh(pilotGeo, pilotMat);
      p.position.set(x, 0.12, zz);
      pilots.add(p);
      const f = new THREE.Mesh(flameGeo, this.flameMat);
      f.position.set(x, 0.1, zz);
      const core = new THREE.Mesh(coreGeo, this.flameInner);
      core.position.set(x, 0.1, zz);
      const blue = new THREE.Mesh(pilotGeo, pilotMat);
      blue.scale.set(1.6, 0.6, 1.6); blue.position.set(x, 0.1, zz);
      flames.add(f, core, blue);
    }
    g.add(pilots, flames);
    out.parts.pilots = pilots; out.parts.flames = flames;
    out.fx.pilot = pilotMat; out.fx.flame = this.flameMat; out.fx.core = this.flameInner;
    const sg = signMesh(signTex('FLAMBÉ!', '🔥', '#e5322b', { style: 'warn' }), 2.2, 1.1);
    sg.position.set(-w / 2 - 0.05, 2.1, 0.27);
    g.add(sg);
    return out;
  }

  /** Yellow/black overhead rail with an orange robot claw (it reads through the arm and its real shadow). */
  claw(): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const H = 6.6;
    const top = hzClawGantry(out, g, H) ?? gantry(out, g, m, H, 'claw', (k) => { // hazards.glb
      k.rbox(POST_X * 2 + 0.9, 0.62, 0.8, 0.14, 0, H - 0.3, 0, { c: stripes(0.55), ...F.paint }, 0, 0, 0, 2);
      for (const s of [-1, 1]) k.bar(0.06, POST_X * 2, 0, H - 0.36, s * 0.42, { c: CHROME, ...F.chrome, ao: 0 }, 'x', 8);
      for (const s of [-1, 1]) k.rbox(0.5, 0.9, 0.9, 0.12, s * POST_X, H - 0.45, 0, { c: '#ff6d00', ...F.gloss });
    });
    const carriage = new THREE.Group();
    carriage.position.y = H - 0.5;
    if (!hzAdd(carriage, HZ.clawCarriage())) addKit(carriage, m, kitGeo('clawCarriage', (k) => {
      k.rbox(1.2, 0.62, 1.1, 0.18, 0, -0.35, 0, { c: '#ff6d00', ...F.gloss }, 0, 0, 0, 2);
      k.cyl(0.26, 0.26, 0.5, 0, 0.2, -0.35, { c: '#3a404b', ...F.steel }, 12, PI / 2);
      for (const s of [-1, 1]) k.cyl(0.14, 0.14, 0.12, s * 0.4, 0.15, 0.56, { c: '#24262b', ...F.paint, ao: 0 }, 10, PI / 2);
      k.sphere(0.1, 0, 0.0, 0.56, { c: '#ff3b30', glow: true }, 1, 1, 1, 6, 4);
    }));
    top.add(carriage);
    out.parts.carriage = carriage;
    const rod = hzUnit(g, 'hz_claw_rod') ?? unitMesh(g, m, 'clawRod', (k) => {
      k.cyl(0.11, 0.11, 1, 0, -0.5, 0, { c: CHROME, ...F.chrome, ao: 0 }, 12);
    });
    out.parts.rod = rod;
    const head = new THREE.Group();
    if (!hzAdd(head, HZ.clawHead())) addKit(head, m, kitGeo('clawHead', (k) => {
      k.cyl(0.5, 0.36, 0.5, 0, -0.15, 0, { c: '#ff6d00', ...F.gloss }, 18);
      k.cyl(0.52, 0.52, 0.1, 0, 0.3, 0, { c: '#24262b', ...F.paint, ao: 0 }, 18);
      k.sphere(0.2, 0, -0.28, 0, { c: '#3a404b', ...F.steel }, 1, 1, 1, 10, 6);
      k.sphere(0.08, 0, -0.1, 0.48, { c: '#ff3b30', glow: true }, 1, 1, 1, 6, 4);
    }));
    const fingers = new THREE.Group();
    if (!hzAdd(fingers, HZ.clawFingers())) addKit(fingers, m, kitGeo('clawFingers', (k) => {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        // upper link, knuckle, curved claw tip
        k.rbox(0.16, 0.62, 0.16, 0.06, c * 0.38, -0.82, -s * 0.38, { c: '#3a404b', ...F.steel }, 0, a, 0.4);
        k.sphere(0.11, c * 0.5, -0.82, -s * 0.5, { c: '#24262b', ...F.steel, ao: 0 }, 1, 1, 1, 8, 6);
        k.add(new THREE.TorusGeometry(0.32, 0.07, 6, 10, PI * 0.6).rotateZ(PI * 0.95), { c: '#ff6d00', ...F.gloss, ao: 0 }, new THREE.Matrix4().makeRotationY(a).setPosition(c * 0.78, -1.0, -s * 0.78));
      }
    }));
    head.add(fingers);
    g.add(head);
    out.parts.head = head; out.parts.fingers = fingers;
    out.lift!.userData.follow = [rod, head];
    const sg = signMesh(signTex('ROBOT CLAW', '!', '#e5322b', { style: 'warn' }), 2.8, 1.4);
    sg.position.set(POST_X, 3.55, 0.34);
    g.add(sg);
    return out;
  }

  /** Chrome posts with a magenta beam at height h; dotted beam = telegraph. Never red/green. */
  laser(w: number, h: number): KitchenHandles {
    const g = new THREE.Group();
    const out = this.handles(g);
    const m = this.mats;
    const half = w / 2 + 0.25;
    // TALL: the sign mast goes on the OUTER post (belt-edge side, picked once World has placed the group), so it
    // never stands over the free lane; posts stay at h + 0.9 (≤ 3.2)
    const tallMast = TALL && HZ.laserTall(w, h, 1) ? new THREE.Group() : null;
    if (tallMast) {
      g.add(tallMast); // filled once the outer side is known (posts + emitters + mast: one geometry)
    } else if (!hzAdd(g, HZ.laser(w, h))) addKit(g, m, kitGeo(`laser|${w}|${h}`, (k) => { // hazards.glb
      for (const s of [-1, 1]) {
        const x = s * half;
        k.rbox(0.8, 0.14, 0.8, 0.06, x, 0, 0, { c: '#eef3fb', ...F.gloss });
        k.cyl(0.14, 0.18, h + 0.9, x, 0.14, 0, { c: '#e6edf5', ...F.chrome }, 14);
        k.rbox(0.5, 0.56, 0.5, 0.14, x, h - 0.28, 0, { c: '#1d2550', ...F.gloss });
        k.cyl(0.13, 0.13, 0.1, x - s * 0.27, h, 0, { c: '#ff4dff', glow: true }, 12, 0, 0, PI / 2);
        k.torus(0.16, 0.04, x - s * 0.27, h, 0, { c: '#e6edf5', ...F.chrome, ao: 0 }, 0, PI / 2, 0, 12, 4);
        k.sphere(0.1, x, h + 1.1, 0, { c: '#ff4dff', glow: true }, 1, 1, 1, 8, 6);
        for (let i = 0; i < 4; i++) k.box(0.06, 0.25, 0.04, x - s * 0.2, 0.5 + i * 0.35, 0.18, { c: '#2ff3ff', glow: true });
      }
    }));
    const beamMat = glowMat('#ff4dff', 0.95, true);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, w + 0.3, 10).rotateZ(PI / 2), beamMat);
    beam.position.y = h;
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, w + 0.3, 6).rotateZ(PI / 2), glowMat('#ffffff', 1));
    beam.add(core);
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, w + 0.3, 12, 1, true).rotateZ(PI / 2), glowMat('#d500f9', 0.32, true));
    beam.add(glow);
    g.add(beam);
    out.parts.beam = beam;
    out.fx.beam = beamMat;
    const dotMat = new THREE.MeshBasicMaterial({ map: this.dotted, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.dotted.repeat.set((w + 0.3) / 1.0, 1);
    const dots = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.3, 0.14), dotMat);
    dots.position.set(0, h, 0.02);
    const dots2 = dots.clone(); dots2.rotation.x = PI / 2; dots2.position.set(0, h, 0);
    g.add(dots, dots2);
    out.parts.dots = dots; out.parts.dots2 = dots2;
    out.fx.dots = dotMat;
    const sg = signMesh(signTex('LASER', '⚡', '#8e24aa', { style: 'warn' }), 2.1, 1.05);
    sg.position.set(half, h + (HazardModels.ready ? LASER_SIGN_DY : 1.65), 0);
    g.add(sg);
    if (tallMast) {
      let placed = false;
      const orig = g.updateMatrixWorld.bind(g);
      g.updateMatrixWorld = (force?: boolean) => {
        if (!placed) {
          placed = true;
          const outer = g.position.x < 0 ? -1 : 1;
          hzAdd(tallMast, HZ.laserTall(w, h, outer));
          sg.position.x = outer * half;
        }
        orig(force);
      };
    }
    return out;
  }
}

// ---------------------------------------------------------------- parts
function grillBase(k: Kit, w: number, len: number, accent: string): void {
  const z = -len / 2;
  k.rbox(w + 0.2, 0.12, len + 0.3, 0.04, 0, 0, z, { c: '#2a2d33', ...F.steel });
  for (const s of [-1, 1]) {
    k.rbox(0.24, 0.3, len + 0.3, 0.08, s * (w / 2 + 0.02), 0, z, { c: '#3a3f48', ...F.steel });
    k.cyl(0.11, 0.11, 0.12, s * (w / 2 + 0.02), 0.15, 0.18, { c: accent, ...F.gloss, ao: 0 }, 10, PI / 2);
  }
  for (let zz = -0.22; zz > -len; zz -= 0.38) k.bar(0.055, w - 0.2, 0, 0.19, zz, { c: (_x, y) => (y > 0.22 ? '#6a6f78' : '#25282e'), ...F.steel, ao: 0 }, 'x', 6);
}
/** Cartoon glove: puffy palm, four fingers pointing to the belt (−s·x), thumb, back lines and a cuff. */
function glove(k: Kit, s: number): void {
  const W = '#ffffff';
  k.sphere(0.36, 0, 0, 0, { c: W, ...F.matte, ao: 0.2 }, 1.05, 0.55, 1.0, 14, 10);
  for (let f = 0; f < 4; f++) {
    const z = (f - 1.5) * 0.17;
    k.add(new THREE.CapsuleGeometry(0.085, 0.3 - Math.abs(f - 1.5) * 0.04, 4, 10).rotateZ(PI / 2), { c: W, ...F.matte, ao: 0.1 }, new THREE.Matrix4().makeTranslation(-s * 0.48, -0.02, z));
  }
  k.add(new THREE.CapsuleGeometry(0.08, 0.2, 4, 8).rotateZ(PI / 2).rotateY(0.9 * s), { c: W, ...F.matte, ao: 0.1 }, new THREE.Matrix4().makeTranslation(-s * 0.15, -0.05, 0.38));
  for (let i = -1; i <= 1; i++) k.box(0.26, 0.02, 0.03, s * 0.02, 0.2, i * 0.12, { c: '#2b2f37', ao: 0 });
  k.torus(0.26, 0.09, s * 0.33, 0, 0, { c: W, ...F.matte, ao: 0 }, 0, PI / 2, 0, 16, 8);
}
