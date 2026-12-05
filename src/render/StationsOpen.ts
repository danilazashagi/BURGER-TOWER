// Open-top stations, gates and finish arch for the experimental TALL tower mode (src/config/towerMode.ts).
// Nothing crosses the belt: every station is made of SIDE UNITS that stand outside the belt edge (unit centre at
// |x| = MAST, everything inside the unit stays at |x| >= 3.9), a sign pylon (<= 4 u) and belt-level parts
// (grill grate, toaster plate, printer pad). Telescopic parts (melter lamp posts, printer rail) ride `lift` with
// the usual World contract (lift.position.y = max(0, drawnTop + 1.3 - baseH)).
// Units are built for side +1 (unit at +x, belt toward -x) and placed/mirrored once the group has its world x
// (World sets group.position after building): centre stations (|x| < 0.5) put the machine on the left and the sign
// on the right; lane stations (x = ±1.8) put everything on their outer side. Paired units (grills, melter, toaster,
// mega dispenser) show both sides on a centre station and only the outer one on a lane station.
// Parts come from stations.glb (`open_*` nodes + the shared arch/hopper/ketchup/... parts), so the look, atlas and
// the two materials are the same as the classic stations. Node contract: docs/ART_DIRECTION.md.

import * as THREE from 'three';
import type { StationType } from '../config/segments';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { T } from './kit';
import type { PropHandles } from './Props';
import { iconSignTex, signMesh } from './propKit';
import { stationSign, gateSign, kindPic } from './SignIcons';
import { type Asm, type GlbKitchenHandles, type StationMats, addGeo, fxMat, geo, grillBed } from './StationModels';

const PI = Math.PI;
/** |x| of a side unit's centre (pedestal 0.9 wide: 4.25..5.15, the counters start at 5.12). */
export const MAST = 4.7;
/** Telescopic pole length (a lifted pole still ends inside the sleeve at the max drawn top 12.5 + 1.3). */
const POLE = 10.6;
/** Sign pylon: board scale (icon sign 2.9 x 1.45), board bottom on the sleeve top, board centre 0.6 outward,
 *  tilted back 40° so it faces the high chase camera (board top 3.9 u). Centre stations show it on both sides
 *  (the tower can only hide the side the player steers to); both boards are one merged mesh. */
const SK = 1.1, SIGN_Y = 2.56, SIGN_DX = 0.6, TILT = 40 * Math.PI / 180;

type Role = 'sign' | 'sign2' | 'machine' | 'L' | 'R';
interface Unit { o: THREE.Object3D; role: Role; unmirror: THREE.Object3D[] }

/** Places the units for the station's world x (read once, before the first matrix update after World places it),
 *  then bakes every static mesh (unit content + belt-level parts, not handles) into one lit (+ one non-shadow lit)
 *  and one glow mesh, so an open-top station costs no more draw calls than its classic arch version. */
function orient(g: THREE.Group, units: Unit[], gate = false, key = '', handles: () => Array<THREE.Object3D | undefined> = () => []): void {
  const apply = () => {
    const x = g.position.x;
    const centre = Math.abs(x) < 0.5;
    const outer = x < 0 ? -1 : 1;
    for (const u of units) {
      const side = u.role === 'sign' ? (centre ? 1 : outer) : u.role === 'sign2' ? -1 : u.role === 'machine' ? (centre ? -1 : outer) : u.role === 'L' ? -1 : 1;
      u.o.visible = u.role === 'sign2' ? centre : centre || (u.role !== 'L' && u.role !== 'R') || side === outer;
      if (!gate) u.o.position.x = side * MAST - x;
      u.o.scale.x = side;
      for (const m of u.unmirror) m.scale.x = side;
    }
  };
  apply();
  let done = false;
  const orig = g.updateMatrixWorld.bind(g);
  g.updateMatrixWorld = (force?: boolean) => {
    if (!done) { done = true; apply(); mergeSigns(g); if (key) bake(g, `${key}|${g.position.x.toFixed(2)}`, new Set(handles().filter((o): o is THREE.Object3D => !!o))); }
    orig(force);
  };
}

/** Merges the visible sign quads (userData.signQuad) under g that share a material into one mesh (draw calls stay
 *  one per sign texture, whatever the number of boards). */
function mergeSigns(g: THREE.Group): void {
  const found: Array<{ m: THREE.Mesh; mat: THREE.Matrix4 }> = [];
  const walk = (o: THREE.Object3D, mat: THREE.Matrix4) => {
    for (const c of o.children) {
      if (!c.visible) continue;
      c.updateMatrix();
      const cm = mat.clone().multiply(c.matrix);
      if ((c as THREE.Mesh).isMesh && c.userData.signQuad) found.push({ m: c as THREE.Mesh, mat: cm });
      else walk(c, cm);
    }
  };
  walk(g, new THREE.Matrix4());
  if (found.length < 2) return;
  const mat = found[0].m.material as THREE.Material;
  const geos = found.filter((f) => f.m.material === mat).map((f) => {
    const q = f.m.geometry.clone().applyMatrix4(f.mat);
    f.m.removeFromParent();
    return q;
  });
  const merged = mergeGeometries(geos, false);
  if (!merged) return;
  const m = new THREE.Mesh(merged, mat);
  m.userData.signQuad = true;
  g.add(m);
}

const baked = new Map<string, Array<{ g: THREE.BufferGeometry; mat: THREE.Material; cast: boolean }>>();
const tmpM = new THREE.Matrix4();
const isStationMat = (m: THREE.Mesh) => !Array.isArray(m.material) && ((m.material as THREE.Material).name === 'stations' || (m.material as THREE.Material).name === 'stationsGlow');

/** Bakes g and every handle group (each relative to itself; handles are skipped inside other roots). */
function bake(g: THREE.Group, key: string, keep: Set<THREE.Object3D>): void {
  bakeRoot(g, `${key}|r`, keep);
  let i = 0;
  for (const k of keep) if (!(k as THREE.Mesh).isMesh) bakeRoot(k, `${key}|${i++}`, keep);
}

/** Merges the station-material meshes under `root` (not inside other handles) into one lit (shadow casting),
 *  one lit (no shadow) and one glow mesh. Hidden meshes are dropped. Cached per key (the result depends on the
 *  station's x, which is part of the key). */
function bakeRoot(root: THREE.Object3D, key: string, keep: Set<THREE.Object3D>): void {
  const found: Array<{ m: THREE.Mesh; vis: boolean; mat: THREE.Matrix4 }> = [];
  const walk = (o: THREE.Object3D, vis: boolean, mat: THREE.Matrix4) => {
    for (const c of o.children) {
      if (keep.has(c)) continue;
      c.updateMatrix();
      const cm = mat.clone().multiply(c.matrix);
      const v = vis && c.visible;
      const m = c as THREE.Mesh;
      if (m.isMesh) { if (isStationMat(m)) found.push({ m, vis: v, mat: cm }); continue; }
      walk(c, v, cm);
    }
  };
  walk(root, true, new THREE.Matrix4());
  if (found.length < 2) return;
  let list = baked.get(key);
  if (!list) {
    const groups = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
    for (const f of found) {
      if (!f.vis) continue;
      const mat = f.m.material as THREE.Material;
      const cast = mat.name === 'stations' && f.m.castShadow;
      const k = `${mat.uuid}|${cast}`;
      let e = groups.get(k);
      if (!e) { e = { mat, cast, geos: [] }; groups.set(k, e); }
      tmpM.copy(f.mat);
      const geo2 = f.m.geometry.clone().applyMatrix4(tmpM);
      if (tmpM.determinant() < 0 && geo2.index) {
        const ix = geo2.index.array;
        for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      }
      e.geos.push(geo2);
    }
    list = [];
    for (const e of groups.values()) {
      const mg = e.geos.length === 1 ? e.geos[0] : mergeGeometries(e.geos, false);
      if (!mg) return; // incompatible attributes: keep the separate meshes
      mg.computeBoundingBox(); mg.computeBoundingSphere();
      list.push({ g: mg, mat: e.mat, cast: e.cast });
    }
    baked.set(key, list);
  }
  for (const f of found) f.m.removeFromParent();
  for (const b of list) {
    const m = new THREE.Mesh(b.g, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.mat.name === 'stations';
    root.add(m);
  }
}

function unit(parent: THREE.Object3D, units: Unit[], role: Role): Unit {
  const o = new THREE.Group();
  parent.add(o);
  const u: Unit = { o, role, unmirror: [] };
  units.push(u);
  return u;
}

/** Chrome / dark rod between two points in the xy plane (unit rod part, radius r). */
function rod(a: Asm, name: 'rod' | 'rod_dark', x0: number, y0: number, x1: number, y1: number, z: number, r: number): void {
  const dx = x1 - x0, dy = y1 - y0;
  a.add(name, T((x0 + x1) / 2, (y0 + y1) / 2, z, 0, 0, Math.atan2(dy, dx), Math.hypot(dx, dy), r, r));
}

/** Pedestal + arch foot + sleeve + collar at (0, z) of a unit. */
function mast(a: Asm, z: number, collar: string, sleeve = '#3a404b'): void {
  a.add('open_pedestal', T(0, 0, z)).add('arch_foot', T(0, 0, z)).add('arch_sleeve', T(0, 0, z), { tint: sleeve }).add('arch_collar', T(0, 0, z), { tint: collar });
}

/** Sign pylon units behind the machine (z = zs), board top <= 4.0 u: role 'sign' (outer / +x side) and, on a
 *  centre station, its mirror 'sign2' on -x. */
function signPylon(g: THREE.Group, units: Unit[], tex: THREE.CanvasTexture, color: string, zs: number, lensGlow = true): void {
  const sg = geo(`opSign|${color}|${zs}`, (a) => {
    mast(a, zs, color);
    a.add('arch_board', T(SIGN_DX, SIGN_Y, zs, -TILT, 0, 0, SK, SK, 1));
  });
  const sw = 2.64 * SK, sh = sw * 0.5;
  const oy = 0.15 * SK + sh / 2, oz = 0.115;
  for (const role of ['sign', 'sign2'] as const) {
    const u = unit(g, units, role);
    // lensGlow false: the board's two tiny lamp lenses stay unlit (saves the glow draw call where a lifted part
    // already needs its own lit + glow pair, e.g. the melter)
    addGeo(u.o, lensGlow ? sg : { lit: sg.lit, glow: null });
    const s = signMesh(tex, sw, sh);
    s.position.set(SIGN_DX, SIGN_Y + oy * Math.cos(TILT) + oz * Math.sin(TILT), zs - oy * Math.sin(TILT) + oz * Math.cos(TILT));
    s.rotation.x = -TILT;
    s.userData.signQuad = true;
    u.o.add(s);
    u.unmirror.push(s);
  }
}

/** Lifted telescopic pole (bottom inside the sleeve at any lift) + its top clamp at y h. */
function liftPole(a: Asm, h: number, z: number): void {
  a.add('arch_pole', T(0, h - POLE, z, 0, 0, 0, 1, POLE + 0.05, 1)).add('arch_pole_top', T(0, h, z));
}

/** Open-top station (all 11 types). Same handles as the classic GLB station (lift/baseH where a part rises,
 *  stream, parts.lid/hopper/disc/scan/roof/chimney, fx.panel); new handles are listed per type. */
export function openStation(type: StationType, w: number, len: number, opt: { kind?: string; n?: number }, mats: StationMats): GlbKitchenHandles {
  const g = new THREE.Group();
  const out: GlbKitchenHandles = { group: g, parts: {}, fx: {} };
  const units: Unit[] = [];
  const z = -len / 2;
  const zs = -len - 0.75; // sign pylon behind the machine (seen above it from the chase camera)
  switch (type) {
    case 'grill':
    case 'hotgrill':
    case 'doubleGrill': {
      const hot = type === 'hotgrill', dbl = type === 'doubleGrill';
      const accent = hot ? '#ff3b30' : dbl ? '#ff9800' : '#ff8a1f';
      addGeo(g, geo(`gbed|${type}|${w}|${len}`, (a) => grillBed(a, w, len, accent, dbl ? 0 : hot ? 9 : 5, hot)), false);
      const coal = hot ? mats.coalHot : mats.coal;
      if (coal) {
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, len).rotateX(-PI / 2), coal);
        plane.position.set(0, 0.1, z); plane.receiveShadow = true;
        g.add(plane);
      }
      // low side burner walls (top 0.96 u) with flames on their grate
      const nf = hot ? 7 : 4;
      const burner = geo(`opBurner|${type}|${len}`, (a) => {
        a.add('open_burner', T(0, 0, z), { sz: len / 2 }).add('open_burner_band', T(0, 0, z), { sz: len / 2, tint: accent });
        a.add('open_burner_glow', T(0, 0, z), { sz: len / 2, glow: hot ? '#ff4a1a' : '#ff9a3a' });
        for (const kx of [-0.2, 0.2]) a.add('knob', T(kx, 0.25, 0.03), { tint: accent });
        if (hot) a.add('stripe_panel', T(0, 0.78, 0.04, 0, 0, 0, 0.8, 0.22, 1));
        if (!dbl) {
          for (let i = 0; i < nf; i++) {
            const zz = -0.35 - (i + 0.5) * (len - 0.7) / nf, sc = hot ? 1.15 : 0.9, fx = ((i * 0.618) % 1 - 0.5) * 0.36;
            a.add('flame', T(fx, 0.98, zz, 0, i, 0, sc, sc, sc), { glow: hot ? '#ff6a1a' : '#ffa030' });
            a.add('flame_core', T(fx, 0.98, zz + 0.02, 0, i, 0, sc, sc, sc), { glow: '#ffe27a' });
          }
        }
      });
      for (const role of ['L', 'R'] as const) {
        const u = unit(g, units, role);
        addGeo(u.o, burner);
        if (dbl) {
          // clamshell hood half, hinged on the cabinet's outer top edge; rest = standing open (rotation.z -1.2).
          // It only ever closes over its own cabinet (rotation.z -> 0), never over the belt.
          const hinge = new THREE.Group();
          hinge.position.set(0.45, 0.98, z);
          hinge.rotation.z = -1.2;
          addGeo(hinge, geo(`opClam|${len}`, (a) => {
            const o = { sx: 0.5, sz: len / 2 - 0.05 };
            a.add('dg_lid', T(-0.5, 0.42, 0), o).add('dg_panel', T(-0.5, 0.42, 0), { ...o, tint: '#ff9800' }); // lit only (the burner's heat window carries the glow): 1 call per moving half
          }));
          u.o.add(hinge);
          out.parts[role === 'L' ? 'lidL' : 'lidR'] = hinge;
        }
      }
      if (dbl) out.parts.lid = new THREE.Object3D(); // classic handle (World moves its y); the halves are lidL/lidR
      signPylon(g, units, dbl ? iconSignTex(stationSign('doubleGrill'))
        : hot ? iconSignTex(stationSign('hotgrill')) : iconSignTex(stationSign('grill')), accent, zs);
      break;
    }
    case 'cheese': {
      // two heat-lamp heads on telescopic side posts; the heads ride at drawn top - 0.5 (baseH = H0 + 1.8)
      const H0 = 2.9;
      const lift = new THREE.Group();
      g.add(lift);
      out.lift = lift; out.posts = []; out.baseH = H0 + 1.8; out.liftNow = 0;
      const base = geo(`opMeltBase|${len}`, (a) => mast(a, z, '#f6b40e'));
      const top = geo(`opMeltTop|${len}`, (a) => { liftPole(a, H0, z); a.add('open_lamp_head', T(0, H0, z)); });
      for (const role of ['L', 'R'] as const) {
        addGeo(unit(g, units, role).o, base);
        addGeo(unit(lift, units, role).o, top);
      }
      signPylon(g, units, iconSignTex(stationSign('cheese')), '#f6b40e', zs, false);
      break;
    }
    case 'sauce': {
      const u = unit(g, units, 'machine');
      // arm pivot on the unit; the nozzle points down/inward at |x| = MAST - 0.75 (3.95), outside the belt
      const arm = new THREE.Group();
      const NX = -0.75;
      addGeo(u.o, geo(`opSauceBase|${len}`, (a) => { mast(a, z, '#e03222'); a.add('arch_pole', T(0, 2.4, z, 0, 0, 0, 1, 0.5, 1)); }));
      arm.position.set(0, 2.9, z);
      addGeo(arm, geo('opSauceArm', (a) => {
        const k = 0.55, ang = -40 * PI / 180;
        a.add('ketchup_bottle', T(NX, 0, 0, 0, 0, ang, k, k, k));
        const dx = -Math.sin(ang), dy = Math.cos(ang);
        rod(a, 'rod_dark', 0, 0, NX + dx * 0.47 * k * 1.0, dy * 0.47 * k, 0, 0.07);
        a.add('arch_pole_top', T(0, 0.08, 0));
      }));
      u.o.add(arm); // static (baked); the stream starts at parts.nozzle
      const nozzle = new THREE.Object3D();
      nozzle.position.set(NX, 0, 0);
      arm.add(nozzle);
      out.parts.nozzle = nozzle;
      // stream: unit cylinder hanging from the nozzle (Game scales y; the TALL programmer aims it at the drawn top)
      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 1, 10).translate(0, -0.5, 0),
        mats.sauce ?? new THREE.MeshStandardMaterial({ color: '#d9261a', roughness: 0.2 }));
      stream.scale.y = 1;
      stream.visible = false;
      nozzle.add(stream);
      out.stream = stream;
      signPylon(g, units, iconSignTex(stationSign('sauce')), '#e03222', zs);
      break;
    }
    case 'dispenser':
    case 'megaDispenser': {
      const mega = type === 'megaDispenser';
      const col = mega ? '#1f6fe0' : '#22a447';
      const bw = 1.6;
      const hopperGeo = geo(`opHopper|${mega}`, (a) => {
        const o = { sx: bw / 2 };
        a.add('hopper_body', T(), { ...o, tint: mega ? '#ffcc1a' : '#ffffff' }).add('hopper_band', T(), { ...o, tint: col }).add('hopper_trim', T(), o);
        a.add('hopper_window', T(0, 0.15, 0.8));
        // chute tilted 25° toward the belt: mouth at unit x -0.72 (|x| 3.98), 1.55 below the hopper origin
        a.add('hopper_chute', T(-0.1, 0, 0, 0, 0, -25 * PI / 180)).add('hopper_ring', T(-0.1, 0, 0, 0, 0, -25 * PI / 180), { tint: col });
        a.add('lamp_dome', T(bw / 2 - 0.25, 0.55, 0.8), { glow: '#43ff7a' });
        if (mega) a.add('stripe_panel', T(0.45, 0.62, 0.81, 0, 0, 0, 0.42, 0.62, 1));
      });
      const base = geo(`opHopBase|${len}|${mega}`, (a) => { mast(a, z, col, mega ? '#24262b' : '#3a404b'); a.add('arch_pole', T(0, 2.4, z, 0, 0, 0, 1, 0.4, 1)); });
      const roles: Role[] = mega ? ['L', 'R'] : ['machine'];
      roles.forEach((role, i) => {
        const u = unit(g, units, role);
        addGeo(u.o, base);
        const hopper = new THREE.Group();
        hopper.position.set(0.05, 3.3, z);
        addGeo(hopper, hopperGeo);
        const badge = signMesh(iconSignTex({ bg: '#ffffff', style: 'station', pics: [{ ref: kindPic(opt.kind), x: 0, y: 0, s: 1.15 }] }, 256, 256), 0.5, 0.5);
        badge.position.set(-0.45, 0.4, 0.86);
        hopper.add(badge);
        u.unmirror.push(badge);
        const spout = new THREE.Object3D();
        spout.position.set(-0.1 - Math.sin(25 * PI / 180) * 1.5, -Math.cos(25 * PI / 180) * 1.5, 0);
        hopper.add(spout);
        u.o.add(hopper);
        if (!i) out.parts.hopper = hopper; // mega: the second hopper is static (baked) and only marks spout2
        out.parts[i ? 'spout2' : 'spout'] = spout;
      });
      signPylon(g, units, iconSignTex(stationSign(mega ? 'megaDispenser' : 'dispenser', opt.kind, opt.n ?? 4)), col, zs);
      break;
    }
    case 'toaster': {
      addGeo(g, geo(`gtoastBase|${w}|${len}`, (a) => {
        a.add('toaster_base', T(0, 0, z), { sx: (w + 0.1) / 2, sz: (len + 0.3) / 2 });
        for (let i = 0; i < 6; i++) a.add('toaster_coil', T(0, 0.07, -0.4 - i * (len - 0.8) / 5, 0, 0, 0, w - 0.6, 1, 1), { glow: '#ff4a12' });
      }), false);
      // two vertical coil panels at the sides (top 2.56 u), coils on the inner face
      const heater = geo(`opHeater|${len}`, (a) => {
        a.add('open_heater', T(0.05, 0, z), { sz: len / 2 });
        const n = Math.max(3, Math.round(len / 0.8));
        for (let i = 0; i < n; i++) a.add('toaster_coil', T(-0.32, 0.9, z - len / 2 + 0.5 + i * (len - 1.0) / (n - 1), 0, 0, PI / 2, 1.5, 1, 1), { glow: '#ff5a1a' });
      });
      for (const role of ['L', 'R'] as const) addGeo(unit(g, units, role).o, heater);
      out.parts.roof = new THREE.Object3D();
      g.add(out.parts.roof);
      signPylon(g, units, iconSignTex(stationSign('toaster')), '#e21e3c', zs);
      break;
    }
    case 'slicer': {
      // side cabinet with the green port + the cutting disc in a round head on a short side arm
      const u = unit(g, units, 'machine');
      const zf = z + 0.9;
      addGeo(u.o, geo(`opSlicer|${len}`, (a) => {
        a.add('open_pedestal', T(0, 0, z)).add('slicer_box', T(0.1, 0, z), { sx: 0.6, sz: 0.9 }).add('slicer_chute', T(0.1, 1.57, z - 0.3));
        a.add('open_disc_head', T(-0.05, 0.95, zf + 0.36)).add('slicer_port', T(-0.05, 0.95, zf + 0.62));
      }));
      const disc = new THREE.Group();
      disc.position.set(-0.05, 0.95, zf + 0.54);
      addGeo(disc, geo('gslicerDisc', (a) => { a.add('slicer_disc', T()); }), false);
      u.o.add(disc);
      out.parts.disc = disc;
      signPylon(g, units, iconSignTex(stationSign('slicer')), '#22a447', zs);
      break;
    }
    case 'recipeDispenser': {
      // print head on a telescopic side rail, riding at the drawn top (baseH = H0 + 1.3); a scan wall along the
      // belt edge grows with it (out.panel: World scales it with the lift, like a gate field)
      const H0 = 3.0;
      const lift = new THREE.Group();
      g.add(lift);
      out.lift = lift; out.posts = []; out.baseH = H0 + 1.3; out.liftNow = 0;
      const u = unit(g, units, 'machine');
      addGeo(u.o, geo(`opPrintBase|${len}`, (a) => { mast(a, z, '#00acc1', '#eef3fb'); a.add('printer_led', T(0, 0.3, z + 0.32)); }));
      addGeo(unit(lift, units, 'machine').o, geo(`opPrintTop|${len}`, (a) => {
        liftPole(a, H0, z);
        a.add('printer_head', T(0.12, H0, z, 0, 0, -50 * PI / 180));
      }));
      addGeo(g, geo('opPrintPad', (a) => { a.add('printer_pad', T(0, 0, z)); }));
      const panelMat = fxMat('#00e5ff', 0.16);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(len + 0.6, 1).rotateY(PI / 2), panelMat);
      panel.userData.h = H0 - 0.5;
      panel.scale.y = H0 - 0.5; panel.position.set(-0.78, (H0 - 0.5) / 2, z);
      u.o.add(panel);
      out.panel = panel;
      const scan = new THREE.Mesh(new THREE.PlaneGeometry(len + 0.6, 0.08).rotateY(PI / 2), fxMat('#b8ffff', 0.9, true));
      scan.position.set(-0.79, 1, z);
      u.o.add(scan);
      out.parts.scan = scan;
      out.fx.panel = panelMat;
      signPylon(g, units, iconSignTex(stationSign('recipeDispenser')), '#00acc1', zs);
      break;
    }
    default: break;
  }
  orient(g, units, false, `st|${type}|${w}|${len}|${opt.kind ?? ''}|${opt.n ?? ''}`, () => [...Object.values(out.parts), out.lift, out.panel, out.stream]);
  return out;
}

/** Open-top gate: the two classic posts, a 3.5 u force field that fades out upward (TALL panel material from
 *  PropsCore) and the sign on the OUTER post top (never over a lane the tower can use). No lift. */
export function openGate(info: { good: boolean; label: string; icon: string; id?: string }, w: number, panelMat: THREE.Material): PropHandles {
  const g = new THREE.Group();
  const out: PropHandles = { group: g };
  const h = 3.3;
  const good = info.good;
  const col = good ? '#22c55e' : '#ef3b2c';
  const bulb = good ? '#eaffd0' : '#ffe0a0';
  const px = w / 2 - 0.18;
  addGeo(g, geo(`opGate|${w}|${good}`, (a) => {
    for (const s of [-1, 1]) {
      a.add('gate_foot', T(s * px, 0, 0));
      a.add(good ? 'gate_post_good' : 'gate_post_bad', T(s * px, 0, 0, 0, 0, 0, s, 1, 1), { tint: good ? col : undefined, glow: bulb });
      a.add('open_beacon', T(s * px, h + 0.02, 0), { glow: good ? '#7dff96' : '#ff6a4a' });
    }
  }));
  const FH = 3.5;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.36, 1), panelMat);
  panel.scale.y = FH;
  panel.position.set(0, FH / 2, 0);
  panel.userData.h = FH;
  g.add(panel);
  out.panel = panel;
  // icon board on the outer post: 3.2 x 1.6, centred 1.3 outward of the post (inner edge 1.2 past the post, outside
  // the tower column of its own lane), tilted back 40° toward the chase camera
  const k = 1.2, sw = 2.64 * k, sh = sw * 0.5, bx = px + 1.3, by = h + 0.33;
  const signU = new THREE.Group();
  g.add(signU);
  addGeo(signU, geo(`opGateSign|${w}`, (a) => {
    a.add('arch_board', T(bx, by, 0, -TILT, 0, 0, k, k, 1));
    a.add('rod_dark', T((px + bx) / 2, h + 0.2, 0, 0, 0, 0, bx - px, 0.07, 0.07));
  }));
  const s = signMesh(iconSignTex(gateSign(info.id ?? '', info.label, good)), sw, sh);
  const oy = 0.15 * k + sh / 2, oz = 0.115;
  s.position.set(bx, by + oy * Math.cos(TILT) + oz * Math.sin(TILT), -oy * Math.sin(TILT) + oz * Math.cos(TILT));
  s.rotation.x = -TILT;
  signU.add(s);
  orient(g, [{ o: signU, role: 'sign', unmirror: [s] }], true, `gate|${w}|${good}`, () => [panel]);
  return out;
}

/** Open-top finish: two striped pillars outside the belt (x ±4.7, inner face ≈ ±4.35) with checker heads + flags
 *  (no banner, no crossbar). The tearing tape between them is World's FinishTape. No lift. */
export function openFinishArch(checker: THREE.Material): PropHandles & { parts: Record<string, THREE.Object3D> } {
  const g = new THREE.Group();
  const out: PropHandles & { parts: Record<string, THREE.Object3D> } = { group: g, parts: {} };
  const px = MAST;
  addGeo(g, geo('opFin', (a) => {
    for (const s of [-1, 1]) {
      a.add('open_pedestal', T(s * px, 0, 0, 0, 0, 0, s, 1, 1)).add('fin_foot', T(s * px, 0, 0)).add('fin_pillar', T(s * px, 0, 0, 0, s * 0.7, 0));
      a.add('open_fin_head', T(s * px, 3.6, 0, 0, 0, 0, s, 1, 1));
    }
  }));
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.4).rotateX(-PI / 2), checker);
  strip.position.set(0, 0.012, 0);
  strip.receiveShadow = true;
  g.add(strip);
  return out;
}
