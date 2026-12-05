// v0.3 minimal run track (Coin Run simplicity, lead brief 2026-12-05): a clean conveyor platform on a calm, flat
// ground under a soft sky gradient. Replaces the kitchen environment on the run (Environment / EnvKitchens /
// DecorModels stay in the repo but are no longer used by the run: no decor GLB is fetched any more).
// - Belt: the kitchen's belt texture (EnvKitchens.KITCHEN_ART[k].belt), scrolling with the camera.
// - Conveyor: one procedural module (kit geometry, rails + caps + a side skirt down to the ground), instanced in a
//   window around the camera (<= ~36 instances); a rounded end bumper where the belt ends.
// - Ground: one large plane at GROUND_Y that follows the camera in whole tiles (soft two-tone checker, no noise);
//   everything props hang below the belt (telescopic poles, pedestals, crane jibs) ends under it.
// - Sky: a vertical gradient background texture; the fog colour = the horizon colour, so the far track and the
//   ground fade into the horizon. Hemisphere/sun tint per kitchen as before (the sun direction is Game's, fixed).

import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import type { KitchenId } from '../config/content';
import { canvasTexture, uploadInstances } from './geo';
import { F, Kit, type Col } from './kit';
import { KITCHEN_ART } from './EnvKitchens';
import type { Materials } from './Materials';

/** Ground plane height: every prop part that reaches below the belt (pedestals at -1.9, poles) ends under it. */
export const GROUND_Y = -1.93;
/** Conveyor module length (u) and the first module edge behind the start. */
const MOD = 6;
const BEHIND = 30;
/** Instance window around the camera (z offsets) and the re-lay step. */
const WIN_BACK = 26, WIN_AHEAD = 190, WIN_STEP = MOD;
/** Belt surface speed as a fraction of the camera speed (reads as a running belt). */
const BELT_SCROLL = 0.3;
/** Ground plane size and tile (u); the plane is moved in whole texture periods so the pattern never swims. */
const GROUND_SIZE = 420, GROUND_TILE = 9, GROUND_PERIOD = GROUND_TILE * 2;

interface TrackTheme {
  /** Sky gradient top / middle and the horizon (= fog colour). */
  skyTop: string; skyMid: string; horizon: string;
  /** Ground checker (two close tints) and a soft lighter band along the track. */
  ground: [string, string];
  /** Conveyor: rail (steel), cap strip, side skirt, accent stripe, foot. */
  rail: Col; cap: Col; capGlow?: boolean; skirt: Col; skirtF?: { r: number; m: number }; accent: Col; foot: Col;
}

/** Calm palettes per kitchen (bright, saturated accents on the conveyor; pastel ground and sky). */
const THEMES: Record<KitchenId, TrackTheme> = {
  classic: {
    skyTop: '#5fbff7', skyMid: '#a9defb', horizon: '#e4f5ff', ground: ['#ffe7c4', '#fde0b5'],
    rail: '#dfe5ec', cap: '#ffc21c', skirt: '#ef4a32', accent: '#ffd35a', foot: '#b8321f',
  },
  diner: {
    skyTop: '#ff8fb8', skyMid: '#ffc2d8', horizon: '#ffeef4', ground: ['#c9f1ea', '#b9eae1'],
    rail: '#eef2f6', cap: '#ff1744', skirt: '#14b8a6', skirtF: F.gloss, accent: '#ffffff', foot: '#0b7671',
  },
  premium: {
    skyTop: '#f0a35e', skyMid: '#f8cf98', horizon: '#fff0da', ground: ['#f5e2c8', '#efd8ba'],
    rail: '#e9dcc3', cap: '#d8ab45', skirt: '#6b3f25', skirtF: F.wood, accent: '#d8ab45', foot: '#3e2414',
  },
  factory: {
    skyTop: '#7fa9d6', skyMid: '#b5cde6', horizon: '#e9f0f7', ground: ['#dfe5ec', '#d5dce5'],
    rail: '#d6dde6', cap: '#ffc21c', skirt: '#3b4552', accent: '#ffc21c', foot: '#24262b',
  },
  future: {
    skyTop: '#6a58e8', skyMid: '#a99cf6', horizon: '#e7e3ff', ground: ['#dcd7ff', '#d1cbfb'],
    rail: '#f4f6ff', cap: '#2fe6ff', capGlow: true, skirt: '#f4f6ff', skirtF: F.gloss, accent: '#ff4fd8', foot: '#4a3a8a',
  },
};

/** One conveyor module, CONV-length, centred on z = 0 (both sides). */
function conveyorModule(k: Kit, t: TrackTheme): void {
  const M = MOD;
  const skirtH = -0.24 - GROUND_Y;
  for (const s of [-1, 1]) {
    k.rbox(0.4, 0.66, M, 0.1, s * 3.8, -0.24, 0, { c: t.rail, ...F.steel });
    k.box(0.44, 0.07, M, s * 3.8, 0.4, 0, { c: t.cap, glow: t.capGlow, ...F.gloss, ao: 0 });
    // side skirt from the ground up to the rail, with an accent stripe and soft roller hubs
    k.rbox(0.9, skirtH, M - 0.02, 0.05, s * 4.05, GROUND_Y, 0, { c: t.skirt, ...(t.skirtF ?? F.paint), ao: 0.35 });
    k.box(0.04, 0.14, M, s * 4.51, -0.62, 0, { c: t.accent, ...F.gloss, ao: 0 });
    for (let z = -M / 2 + 0.75; z < M / 2; z += 1.5) k.bar(0.13, 0.08, s * 4.52, -1.12, z, { c: t.rail, ...F.steel, ao: 0 }, 'x', 10);
    for (const z of [-M / 2 + 0.25, M / 2 - 0.25]) k.bolt(s * 4.51, -0.4, z, 0.06, { c: t.rail, ...F.steel }, 0, 0, -s * Math.PI / 2);
    k.box(1.05, 0.1, M, s * 4.05, GROUND_Y, 0, { c: t.foot, ...F.paint, ao: 0 });
  }
}

/** Rounded bumper closing the conveyor where the belt ends (its inner face at z = 0, extends toward -z). */
function endBumper(k: Kit, t: TrackTheme): void {
  k.rbox(8.9, 0.47 - GROUND_Y, 0.5, 0.12, 0, GROUND_Y, -0.25, { c: t.skirt, ...(t.skirtF ?? F.paint), ao: 0.3 });
  k.rbox(8.6, 0.12, 0.56, 0.05, 0, 0.42, -0.25, { c: t.cap, glow: t.capGlow, ...F.gloss, ao: 0 });
  k.box(7.0, 0.14, 0.04, 0, -0.62, 0.01, { c: t.accent, ...F.gloss, ao: 0 });
}

interface Runtime {
  theme: TrackTheme;
  belt: THREE.MeshStandardMaterial;
  beltTex: THREE.CanvasTexture;
  ground: THREE.MeshStandardMaterial;
  sky: THREE.CanvasTexture;
  conv: THREE.InstancedMesh[];
  bumper: THREE.Mesh[];
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);
const tmpP = new THREE.Vector3();
const FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

export class RunTrack {
  readonly group = new THREE.Group();
  private belt: THREE.Mesh;
  private ground: THREE.Mesh;
  private kitchens = new Map<KitchenId, Runtime>();
  private cur: Runtime | null = null;
  private kitMat: THREE.MeshStandardMaterial;
  private glowMat: THREE.MeshBasicMaterial;
  private bumperMat: THREE.Material;
  private bumperGlow: THREE.Material;
  private hemi: THREE.HemisphereLight | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private baseLight: { sky: THREE.Color; ground: THREE.Color; hemi: number; sun: THREE.Color; sunI: number } | null = null;
  private beltEnd = 0;
  private winZ = Infinity;

  constructor(private scene: THREE.Scene, mats: Materials) {
    scene.add(this.group);
    // own copies for the instanced modules: a material drawn by both InstancedMesh and Mesh flips three's program
    // selection on every switch (see Environment); the bumper (plain Mesh) uses the shared prop materials
    this.kitMat = mats.kit.clone();
    this.glowMat = mats.kitGlow.clone();
    this.bumperMat = mats.kit;
    this.bumperGlow = mats.kitGlow;
    this.belt = new THREE.Mesh(new THREE.PlaneGeometry(BALANCE.track.width, 1).rotateX(-Math.PI / 2), mats.belt);
    this.belt.receiveShadow = true;
    this.group.add(this.belt);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE).rotateX(-Math.PI / 2), mats.floor);
    this.ground.position.y = GROUND_Y;
    this.ground.receiveShadow = true;
    this.group.add(this.ground);
    // the conveyor window and the belt scroll follow the camera
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      prev.apply(scene, args);
      this.follow(args[2].position.z);
    };
  }

  private findLights(): void {
    if (this.baseLight) return;
    for (const o of this.scene.children) {
      if ((o as THREE.HemisphereLight).isHemisphereLight) this.hemi = o as THREE.HemisphereLight;
      else if ((o as THREE.DirectionalLight).isDirectionalLight && (o as THREE.DirectionalLight).castShadow) this.sun = o as THREE.DirectionalLight;
    }
    if (this.hemi && this.sun) {
      this.baseLight = { sky: this.hemi.color.clone(), ground: this.hemi.groundColor.clone(), hemi: this.hemi.intensity, sun: this.sun.color.clone(), sunI: this.sun.intensity };
    }
  }

  private runtime(k: KitchenId): Runtime {
    let r = this.kitchens.get(k);
    if (r) return r;
    const t = THEMES[k] ?? THEMES.classic;
    const art = KITCHEN_ART[k] ?? KITCHEN_ART.classic!;
    const beltTex = art.belt();
    const belt = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.5, metalness: 0.02 });
    const gt = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = t.ground[0]; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = t.ground[1]; ctx.fillRect(128, 0, 128, 128); ctx.fillRect(0, 128, 128, 128);
    });
    gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
    gt.repeat.set(GROUND_SIZE / GROUND_PERIOD, GROUND_SIZE / GROUND_PERIOD);
    gt.anisotropy = 8;
    const ground = new THREE.MeshStandardMaterial({ map: gt, roughness: 0.92, metalness: 0 });
    const sky = canvasTexture(4, 256, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, t.skyTop); g.addColorStop(0.42, t.skyMid); g.addColorStop(0.72, t.horizon); g.addColorStop(1, t.horizon);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 4, 256);
    });
    sky.colorSpace = THREE.SRGBColorSpace;
    // conveyor module (instanced) + end bumper (plain meshes)
    const kit = new Kit();
    conveyorModule(kit, t);
    const g = kit.build();
    const conv: THREE.InstancedMesh[] = [];
    for (const [geo, mat] of [[g.lit, this.kitMat], [g.glow, this.glowMat]] as const) {
      if (!geo) continue;
      const m = new THREE.InstancedMesh(geo, mat, Math.ceil((WIN_BACK + WIN_AHEAD) / MOD) + 4);
      m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false;
      m.visible = false;
      this.group.add(m);
      conv.push(m);
    }
    const kb = new Kit();
    endBumper(kb, t);
    const bg = kb.build();
    const bumper: THREE.Mesh[] = [];
    for (const [geo, mat] of [[bg.lit, this.bumperMat], [bg.glow, this.bumperGlow]] as const) {
      if (!geo) continue;
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true; m.castShadow = true; m.visible = false;
      this.group.add(m);
      bumper.push(m);
    }
    r = { theme: t, belt, beltTex, ground, sky, conv, bumper };
    this.kitchens.set(k, r);
    return r;
  }

  /** Builds a kitchen's track materials and geometry ahead of time (results idle time); returns its textures for
   *  an early GPU upload. */
  prepare(kitchen: KitchenId): THREE.Texture[] {
    const r = this.runtime(kitchen);
    return [r.beltTex, r.ground.map!, r.sky];
  }

  /** Lays out the track for a level of length L; the belt and the conveyor end at track distance `beltEnd` (a module
   *  edge, see beltEndAfter). */
  build(L: number, kitchen: KitchenId = 'classic', beltEnd = L + 40): void {
    this.findLights();
    const r = this.runtime(kitchen);
    if (this.cur && this.cur !== r) for (const m of [...this.cur.conv, ...this.cur.bumper]) m.visible = false;
    this.cur = r;
    const t = r.theme;
    this.belt.material = r.belt;
    this.ground.material = r.ground;
    this.scene.background = r.sky;
    if (this.scene.fog) this.scene.fog.color.set(t.horizon);
    const art = KITCHEN_ART[kitchen] ?? KITCHEN_ART.classic!;
    if (this.hemi && this.sun && this.baseLight) {
      const b = this.baseLight, l = art.light;
      this.hemi.color.set(l ? l.sky : b.sky); this.hemi.groundColor.set(l ? l.ground : b.ground);
      this.hemi.intensity = l ? Math.max(0.95, l.hemi) : b.hemi;
      this.sun.color.set(l ? l.sun : b.sun); this.sun.intensity = l ? l.sunI : b.sunI;
    }
    this.beltEnd = beltEnd;
    const z0 = BEHIND, bz1 = -beltEnd, blen = z0 - bz1;
    this.belt.position.set(0, 0, (z0 + bz1) / 2);
    this.belt.scale.set(1, 1, blen);
    r.beltTex.repeat.set(1, blen / 2.4);
    for (const m of r.bumper) { m.position.set(0, 0, bz1); m.visible = true; }
    void L;
    this.winZ = Infinity;
    this.follow(BEHIND - 10);
  }

  /** First conveyor module edge at least `d` track units ahead (the belt can end there cleanly). */
  static beltEndAfter(d: number): number {
    const e0 = BEHIND + MOD / 2; // module edges sit at z = e0 - k * MOD
    return Math.ceil((d + e0) / MOD) * MOD - e0;
  }

  /** Re-lays the conveyor modules around the camera, moves the ground under it and scrolls the belt. */
  private follow(camZ: number): void {
    const r = this.cur;
    if (!r) return;
    r.beltTex.offset.y = (camZ * BELT_SCROLL) / 2.4;
    if (Math.abs(camZ - this.winZ) < WIN_STEP) return;
    this.winZ = camZ;
    // ground centred ahead of the camera, snapped to the texture period (no swimming)
    this.ground.position.z = Math.round((camZ - GROUND_SIZE * 0.3) / GROUND_PERIOD) * GROUND_PERIOD;
    const hi = camZ + WIN_BACK, lo = camZ - WIN_AHEAD;
    let n = 0;
    const cap = r.conv[0]?.instanceMatrix.count ?? 0;
    for (let k = 0, z = BEHIND; z - MOD / 2 > -this.beltEnd - 0.01 && n < cap; k++, z -= MOD) {
      if (z - MOD / 2 > hi) continue;
      if (z + MOD / 2 < lo) break;
      // every other module turned 180 deg (the hubs/bolts alternate like the old modules)
      tmpM.compose(tmpP.set(0, 0, z), k % 2 ? FLIP : tmpQ.identity(), ONE);
      for (const m of r.conv) m.setMatrixAt(n, tmpM);
      n++;
    }
    for (const m of r.conv) { m.count = n; m.visible = n > 0; if (n > 0) uploadInstances(m, n); }
  }
}
