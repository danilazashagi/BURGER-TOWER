// The conveyor kitchen: belt, conveyor frame, counters, floor, walls and themed decor per kitchen
// (art in EnvKitchens.ts). Every repeated prop is one InstancedMesh per material; instances are
// kept only inside a window around the camera (re-laid when the camera has moved a few units), so
// long levels cost no more than short ones. The belt texture scrolls with the camera (running belt).

import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { FEEL } from '../config/feel';
import type { KitchenId } from '../config/content';
import { canvasTexture, uploadInstances } from './geo';
import { Kit } from './kit';
import { CONV_M, COUNTER_Y, FLOOR_Y, KITCHEN_ART, WALL_X, type KitchenArt, type Placer } from './EnvKitchens';
import { decorReady, loadDecor, onDecorLoaded } from './DecorModels';
import type { Materials } from './Materials';

const BEHIND = 30;
const AHEAD = 60;
/** Instance window around the camera (z offsets) and the re-lay step. */
const WIN_BACK = 26, WIN_AHEAD = 180, WIN_STEP = 6;
/** Beyond this distance ahead of the camera, sets with a lite version use it (LOD). */
const LOD_D = 80;
/** Belt surface speed as a fraction of the camera speed (reads as a running belt). */
const BELT_SCROLL = 0.3;
const TOP_X0 = 5.12, TOP_X1 = 10.9;

interface Inst { z: number; m: THREE.Matrix4 }
interface DecorSet { meshes: THREE.InstancedMesh[]; list: Inst[]; lite?: DecorSet; n: number; need: number }

interface KitchenRuntime {
  art: KitchenArt;
  group: THREE.Group;
  sets: Map<string, DecorSet>;
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  beltTex: THREE.CanvasTexture;
  belt: THREE.MeshStandardMaterial;
  top: THREE.MeshStandardMaterial | null;
  sky: THREE.Color;
  /** Decor sets come from decor_<kitchen>.glb (false = procedural kit sets, swapped at the next build once it loads). */
  glb: boolean;
}

/** Order in which the lazily loaded kitchen decor GLBs are fetched in the background after the first build. */
const DECOR_ORDER: KitchenId[] = ['classic', 'diner', 'premium', 'factory', 'future'];

const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();

export class Environment {
  readonly group = new THREE.Group();
  private belt: THREE.Mesh;
  private floor: THREE.Mesh;
  private walls: THREE.Mesh[] = [];
  /** Textured counter-top strips (left, right). */
  private tops: THREE.Mesh[] = [];
  private kitchens = new Map<KitchenId, KitchenRuntime>();
  private cur: KitchenRuntime | null = null;
  private kitMat: THREE.MeshStandardMaterial;
  private glowMat: THREE.MeshBasicMaterial;
  /** Hologram material as an explicit back-face + front-face pair (see constructor). */
  private holoBack: THREE.MeshBasicMaterial;
  private holoFront: THREE.MeshBasicMaterial;
  private blobs: DecorSet;
  private winZ = Infinity;
  private hemi: THREE.HemisphereLight | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private baseLight: { sky: THREE.Color; ground: THREE.Color; hemi: number; sun: THREE.Color; sunI: number } | null = null;
  private preloadStarted = false;

  constructor(private scene: THREE.Scene, mats: Materials) {
    scene.add(this.group);
    // Own copies (same look, same programs) for the instanced decor: a material drawn by both InstancedMesh and
    // Mesh objects (the props use mats.kit) flips three's program selection on every switch, re-deriving the
    // program parameters + cache key per draw (~300 KB of garbage per frame measured in L100).
    this.kitMat = mats.kit.clone();
    this.glowMat = mats.kitGlow.clone();
    // Transparent DoubleSide = three's two-pass draw (back faces, then front faces), which flips the material's
    // side + needsUpdate twice per frame and re-derives its program each time. Same result, no churn: two
    // meshes per hologram set, a BackSide one created (and therefore sorted) right before a FrontSide one.
    const holo = { vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false } as const;
    this.holoBack = new THREE.MeshBasicMaterial({ ...holo, side: THREE.BackSide });
    this.holoFront = new THREE.MeshBasicMaterial({ ...holo, side: THREE.FrontSide });

    this.belt = new THREE.Mesh(new THREE.PlaneGeometry(BALANCE.track.width, 1).rotateX(-Math.PI / 2), mats.belt);
    this.belt.receiveShadow = true;
    this.group.add(this.belt);

    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mats.floor);
    this.floor.position.y = FLOOR_Y;
    this.floor.receiveShadow = true;
    this.group.add(this.floor);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mats.wall);
      w.rotation.y = -s * Math.PI / 2;
      w.userData.side = s;
      this.walls.push(w); this.group.add(w);
    }

    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mats.floor);
      t.receiveShadow = true; t.userData.side = s;
      this.tops.push(t); this.group.add(t);
    }
    // soft contact shadows under decor (one instanced quad for everything)
    const blobTex = canvasTexture(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.55, 'rgba(0,0,0,0.38)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    });
    const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, color: '#20160e', opacity: 0.55 });
    const blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), blobMat, 64);
    blob.frustumCulled = false; blob.count = 0; blob.renderOrder = -1;
    this.group.add(blob);
    this.blobs = { meshes: [blob], list: [], n: 0, need: 0 };

    // a kitchen whose decor GLB arrives while it is prepared but not shown is rebuilt from the GLB on next use
    onDecorLoaded((k) => {
      const r = this.kitchens.get(k);
      if (r && !r.glb && r !== this.cur && decorReady(k)) this.dropRuntime(k, r);
    });

    // instance window + belt scroll follow the camera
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

  private runtime(k: KitchenId): KitchenRuntime {
    let r = this.kitchens.get(k);
    if (r) return r;
    const art = KITCHEN_ART[k] ?? KITCHEN_ART.classic!;
    const group = new THREE.Group();
    group.visible = false;
    this.group.add(group);
    const beltTex = art.belt();
    const belt = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.5, metalness: 0.02 });
    const dec = decorReady(k) ?? null;
    r = { art, group, sets: new Map(), floor: art.floor(), wall: art.wall(), beltTex, belt, top: art.counterTop?.() ?? null, sky: new THREE.Color(art.sky), glb: !!dec };
    const kit = new Kit();
    const addSet = (name: string, build: (k: Kit) => void, holo: boolean) => {
      // Blender set (same footprint/space as the kit builder) when the kitchen's decor GLB has it
      const d = !holo ? dec?.sets.get(name) : undefined;
      let g: { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null };
      if (d) g = d;
      else { build(kit); g = kit.build(); }
      const litMat = d ? dec!.lit : this.kitMat, glowMat = d ? dec!.glow : this.glowMat;
      const meshes: THREE.InstancedMesh[] = [];
      const mk = (geo: THREE.BufferGeometry | null, mat: THREE.Material) => {
        if (!geo) return;
        const m = new THREE.InstancedMesh(geo, mat, 16);
        m.count = 0; m.frustumCulled = false; m.receiveShadow = !holo;
        m.name = name;
        group.add(m); meshes.push(m);
      };
      mk(g.lit, litMat);
      if (holo) { mk(g.glow, this.holoBack); mk(g.glow, this.holoFront); } else mk(g.glow, glowMat);
      if (d) for (const m of meshes) m.userData.glb = true;
      r!.sets.set(name, { meshes, list: [], n: 0, need: 0 });
    };
    for (const [name, b] of Object.entries(art.props)) addSet(name, b, false);
    for (const [name, b] of Object.entries(art.holo ?? {})) addSet(`holo:${name}`, b, true);
    if (art.signs?.length) this.signAtlas(art, group, r.sets);
    for (const [name, lite] of Object.entries(art.lod ?? {})) {
      const a = r.sets.get(name), b = r.sets.get(lite);
      if (a && b) a.lite = b;
    }
    this.kitchens.set(k, r);
    return r;
  }

  /** Packs the kitchen's signs into one canvas atlas; each sign is an instanced quad set 'sign:<id>'. */
  private signAtlas(art: KitchenArt, group: THREE.Group, sets: Map<string, DecorSet>): void {
    const S = 1024, PPU = 64; // pixels per world unit
    const cells: Array<{ x: number; y: number; w: number; h: number }> = [];
    let x = 0, y = 0, row = 0;
    for (const d of art.signs!) {
      const w = Math.min(S, Math.round(d.w * PPU)), h = Math.round(d.h * PPU);
      if (x + w > S) { x = 0; y += row; row = 0; }
      cells.push({ x, y, w, h });
      x += w; row = Math.max(row, h);
    }
    const draw = (ctx: CanvasRenderingContext2D) => {
      ctx.clearRect(0, 0, S, S);
      art.signs!.forEach((d, i) => {
        const c = cells[i];
        ctx.save(); ctx.beginPath(); ctx.rect(c.x, c.y, c.w, c.h); ctx.clip(); ctx.translate(c.x, c.y);
        d.draw(ctx, c.w, c.h);
        ctx.restore();
      });
    };
    const tex = canvasTexture(S, S, draw);
    tex.anisotropy = 8;
    const FONT = '900 40px "Nunito UI"';
    if (!document.fonts.check(FONT)) {
      void document.fonts.load(FONT).then(() => { draw((tex.image as HTMLCanvasElement).getContext('2d')!); tex.needsUpdate = true; }).catch(() => undefined);
    }
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, alphaTest: 0.02 });
    art.signs!.forEach((d, i) => {
      const c = cells[i];
      const geo = new THREE.PlaneGeometry(d.w, d.h);
      const uv = geo.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (c.x + uv.getX(k) * c.w) / S, 1 - (c.y + (1 - uv.getY(k)) * c.h) / S);
      const m = new THREE.InstancedMesh(geo, mat, 16);
      m.count = 0; m.frustumCulled = false; m.name = `sign:${d.id}`;
      group.add(m);
      sets.set(`sign:${d.id}`, { meshes: [m], list: [], n: 0, need: 0 });
    });
  }

  /**
   * Builds a kitchen's decor sets, materials and canvas textures ahead of time (idle time on the results
   * screen) so the next level load only lays it out. Returns its textures for an early GPU upload.
   */
  prepare(kitchen: KitchenId): THREE.Texture[] {
    void loadDecor(kitchen);
    const r = this.runtime(kitchen);
    const out = new Set<THREE.Texture>();
    const add = (m: THREE.Material | null) => { const map = (m as THREE.MeshStandardMaterial | null)?.map; if (map) out.add(map); };
    add(r.floor); add(r.wall); add(r.belt); add(r.top);
    r.group.traverse((o) => { const m = (o as THREE.Mesh).material; if (m && !Array.isArray(m)) add(m); });
    return [...out];
  }

  /** Lays out the kitchen for a level of length L (track distance). The belt and its conveyor frame end at track
   *  distance `beltEnd` (the finish pickup counter; must be a conveyor module edge, see Environment.beltEndAfter). */
  build(L: number, kitchen: KitchenId = 'classic', beltEnd = L + AHEAD): void {
    this.findLights();
    this.preloadDecor(kitchen);
    const old = this.kitchens.get(kitchen);
    if (old && !old.glb && decorReady(kitchen)) this.dropRuntime(kitchen, old); // the GLB arrived: swap at this load
    const r = this.runtime(kitchen);
    if (this.cur && this.cur !== r) this.cur.group.visible = false;
    this.cur = r;
    r.group.visible = true;
    const art = r.art;

    // palette + lighting
    this.floor.material = r.floor;
    for (const w of this.walls) w.material = r.wall;
    this.belt.material = r.belt;
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(r.sky);
    if (this.scene.fog) this.scene.fog.color.copy(r.sky);
    if (this.hemi && this.sun && this.baseLight) {
      const b = this.baseLight, l = art.light;
      this.hemi.color.set(l ? l.sky : b.sky); this.hemi.groundColor.set(l ? l.ground : b.ground);
      this.hemi.intensity = l ? l.hemi : b.hemi;
      this.sun.color.set(l ? l.sun : b.sun); this.sun.intensity = l ? l.sunI : b.sunI;
    }

    const W = BALANCE.track.width;
    const z0 = BEHIND, z1 = -(L + AHEAD);
    const len = z0 - z1, zc = (z0 + z1) / 2;
    const bz1 = Math.max(z1, -beltEnd), blen = z0 - bz1;
    this.belt.position.set(0, 0, (z0 + bz1) / 2);
    this.belt.scale.set(1, 1, blen);
    r.beltTex.repeat.set(1, blen / 2.4);
    void W;
    this.floor.scale.set(WALL_X * 2 + 2, 1, len + 80);
    this.floor.position.z = zc;
    (r.floor.map as THREE.Texture).repeat.set((WALL_X * 2 + 2) / art.floorTile, (len + 80) / art.floorTile);
    // the counter-top strips end under the finish deck, like the counter modules
    const tz1 = Math.max(z1, bz1 + FEEL.finish.deckFront - 2), tlen = z0 - tz1;
    for (const t of this.tops) {
      t.visible = !!r.top;
      if (!r.top) continue;
      t.material = r.top;
      t.scale.set(TOP_X1 - TOP_X0, 1, tlen);
      t.position.set(t.userData.side * (TOP_X0 + TOP_X1) / 2, COUNTER_Y + 0.004, (z0 + tz1) / 2);
    }
    if (r.top?.map) r.top.map.repeat.set((TOP_X1 - TOP_X0) / art.topTile, tlen / art.topTile);
    for (const w of this.walls) {
      w.scale.set(len + 80, 50, 1);
      w.position.set(w.userData.side * WALL_X, FLOOR_Y + 25, zc);
    }
    (r.wall.map as THREE.Texture).repeat.set((len + 80) / art.wallTile, 50 / art.wallTile);

    for (const s of r.sets.values()) s.list.length = 0;
    this.blobs.list.length = 0;
    let seed = 1234567 + Math.round(L * 7);
    const placer: Placer = {
      z0, z1, zBelt: bz1, zDeck: bz1 + FEEL.finish.deckFront,
      rnd: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; },
      put: (name, x, y, z, ry = 0, s = 1) => {
        const set = r.sets.get(name);
        if (!set) return;
        set.list.push({ z, m: new THREE.Matrix4().compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(0, ry, 0)), tmpS.set(s, s, s)) });
      },
      blob: (x, y, z, sx, sz) => {
        this.blobs.list.push({ z, m: new THREE.Matrix4().compose(tmpP.set(x, y + 0.03, z), tmpQ.identity(), tmpS.set(sx, 1, sz)) });
      },
    };
    art.layout(placer);
    const all = [...r.sets.values(), this.blobs];
    for (const s of all) {
      s.list.sort((a, b) => b.z - a.z);
      // the most instances any window can hold
      let need = 0;
      for (let i = 0, j = 0; i < s.list.length; i++) {
        while (s.list[j].z - s.list[i].z > WIN_BACK + WIN_AHEAD + WIN_STEP) j++;
        need = Math.max(need, i - j + 1);
      }
      s.need = need;
    }
    for (const s of all) if (s.lite) s.lite.need += s.need;
    for (const s of all) {
      for (let k = 0; k < s.meshes.length; k++) {
        const m = s.meshes[k];
        if (m.instanceMatrix.count < s.need) {
          const n = new THREE.InstancedMesh(m.geometry, m.material, s.need + 8);
          n.count = 0; n.frustumCulled = false; n.receiveShadow = m.receiveShadow; n.renderOrder = m.renderOrder; n.name = m.name;
          m.parent!.add(n); m.removeFromParent(); m.dispose();
          s.meshes[k] = n;
        }
      }
    }
    this.winZ = Infinity;
    this.follow(BEHIND - 10);
  }

  /** Background-loads the decor GLBs of the other kitchens (current kitchen first), one after another. */
  private preloadDecor(current: KitchenId): void {
    void loadDecor(current);
    if (this.preloadStarted) return;
    this.preloadStarted = true;
    const order = [...DECOR_ORDER.slice(DECOR_ORDER.indexOf(current) + 1), ...DECOR_ORDER];
    setTimeout(() => { void order.reduce((p, k) => p.then(() => loadDecor(k)).then(() => undefined), Promise.resolve()); }, 1500);
  }

  /** Disposes a procedural kitchen runtime (kit geometry, its textures and sign atlas); it is rebuilt on next use. */
  private dropRuntime(k: KitchenId, r: KitchenRuntime): void {
    if (this.cur === r) this.cur = null;
    r.group.removeFromParent();
    const mats = new Set<THREE.Material>([r.floor, r.wall, r.belt]);
    if (r.top) mats.add(r.top);
    r.group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isInstancedMesh) return;
      if (!m.userData.glb) m.geometry.dispose();
      if (m.name.startsWith('sign:')) mats.add(m.material as THREE.Material);
      m.dispose();
    });
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
    this.kitchens.delete(k);
  }

  /** First conveyor module edge at least `d` track units ahead (the belt can end there cleanly). */
  static beltEndAfter(d: number): number {
    const e0 = BEHIND + CONV_M / 2; // module edges sit at z = e0 - k * CONV_M
    return Math.ceil((d + e0) / CONV_M) * CONV_M - e0;
  }

  /** Re-lays instances around the camera and scrolls the belt. */
  private follow(camZ: number): void {
    const r = this.cur;
    if (!r) return;
    r.beltTex.offset.y = (camZ * BELT_SCROLL) / 2.4;
    if (Math.abs(camZ - this.winZ) < WIN_STEP) return;
    this.winZ = camZ;
    const hi = camZ + WIN_BACK, lo = camZ - WIN_AHEAD, far = camZ - LOD_D;
    const all = [...r.sets.values(), this.blobs];
    for (const s of all) s.n = 0;
    for (const s of all) {
      for (const it of s.list) {
        if (it.z > hi) continue;
        if (it.z < lo) break;
        const t = s.lite && it.z < far ? s.lite : s;
        if (!t.meshes.length || t.n >= t.meshes[0].instanceMatrix.count) continue;
        for (const m of t.meshes) m.setMatrixAt(t.n, it.m);
        t.n++;
      }
    }
    for (const s of all) for (const m of s.meshes) { m.count = s.n; m.visible = s.n > 0; if (s.n > 0) uploadInstances(m, s.n); }
  }
}
