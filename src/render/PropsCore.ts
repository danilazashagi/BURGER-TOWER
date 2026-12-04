// Visuals for the v0.1 stations (grill, hot grill, cheese, ketchup), gates, hazards (knife, hot plate,
// press, spoiled marker), dividers and the finish arch. Props.ts delegates to this class.
// Static parts are merged kit geometry (1 lit + 1 glow draw call, cached per size); animated parts
// keep the PropHandles contract used by World (rotor, ram, stream, panel, shadow, lift).

import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import type { StationType } from '../config/segments';
import { F, T, type Kit, roundRect } from './kit';
import { canvasTexture } from './geo';
import type { Materials } from './Materials';
import type { PropHandles } from './Props';
import { SIGN_FONT, addKit, arch, kitGeo, signMesh, signTex, warnPost } from './propKit';
import { glbDivider, glbFinishArch, glbGate, glbStation } from './StationModels';
import { HZ, hzAdd } from './HazardModels';
import { TALL } from '../config/towerMode';

const PI = Math.PI;
const IRON = '#2a2d33', STEEL = '#c9d3de', CHROME = '#eef2f6';

function rtex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const t = canvasTexture(w, h, draw);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Glowing coal bed / heating element texture (emissive). */
function coals(hot: boolean): THREE.MeshStandardMaterial {
  const draw = (ctx: CanvasRenderingContext2D, emit: boolean) => {
    ctx.fillStyle = emit ? '#000000' : (hot ? '#3a0804' : '#2a1208'); ctx.fillRect(0, 0, 256, 256);
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 70; i++) {
      const x = rnd() * 256, y = rnd() * 256, r = 10 + rnd() * 22;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = hot ? ['#ffd060', '#ff4a12', '#8a1004'] : ['#ffc04a', '#ff7a1a', '#7a2a08'];
      g.addColorStop(0, emit ? c[0] : c[1]); g.addColorStop(0.5, emit ? c[1] : c[2]); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, PI * 2); ctx.fill();
    }
    ctx.strokeStyle = emit ? (hot ? '#ff8a3a' : '#ffb050') : '#1a0a04'; ctx.lineWidth = 3;
    for (let i = 0; i < 30; i++) { ctx.beginPath(); const x = rnd() * 256, y = rnd() * 256; ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 50, y + (rnd() - 0.5) * 50); ctx.stroke(); }
  };
  const map = rtex(256, 256, (c) => draw(c, false));
  const em = rtex(256, 256, (c) => draw(c, true));
  return new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: new THREE.Color('#ffffff'), emissiveIntensity: hot ? 1.25 : 1.0, roughness: 0.8 });
}

/** Spiral heating-coil plate (hot plate hazard). */
function coilPlate(): THREE.MeshStandardMaterial {
  const draw = (ctx: CanvasRenderingContext2D, emit: boolean) => {
    ctx.fillStyle = emit ? '#000' : '#2b0c08'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = emit ? '#ff5a1a' : '#7a1a0c'; ctx.lineWidth = 14; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let a = 0; a < PI * 9; a += 0.1) { const r = 8 + a * 4.1; const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r; if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    if (emit) { ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 4; ctx.stroke(); }
  };
  const map = rtex(256, 256, (c) => draw(c, false));
  const em = rtex(256, 256, (c) => draw(c, true));
  return new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.3, roughness: 0.6 });
}

export class PropsCore {
  private coal = coals(false);
  private coalHot = coals(true);
  private coil = coilPlate();
  private sauceMat = new THREE.MeshStandardMaterial({ color: '#d9261a', roughness: 0.2 });
  private gateGood: THREE.MeshBasicMaterial;
  private gateBad: THREE.MeshBasicMaterial;
  private cutPlane = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  private finishMat: THREE.MeshBasicMaterial;
  private checkerMat: THREE.MeshStandardMaterial;

  constructor(private mats: Materials) {
    // force-field gate panel: soft vertical gradient + scan lines (World animates opacity)
    const field = (c: string) => rtex(64, 256, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, c); g.addColorStop(0.5, 'rgba(255,255,255,0.55)'); g.addColorStop(1, c);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (let y = 0; y < 256; y += 16) ctx.fillRect(0, y, 64, 3);
    });
    this.gateGood = new THREE.MeshBasicMaterial({ color: '#36e05a', map: field('#ffffff'), transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
    this.gateBad = new THREE.MeshBasicMaterial({ color: '#ff3b30', map: field('#ffffff'), transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
    (this.gateGood.map as THREE.Texture).repeat.set(1, 2);
    (this.gateBad.map as THREE.Texture).repeat.set(1, 2);
    const fin = canvasTexture(1024, 192, (ctx) => {
      const s = 48;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 22; x++) { ctx.fillStyle = (x + y) % 2 ? '#15171c' : '#ffffff'; ctx.fillRect(x * s, y * s, s, s); }
      ctx.beginPath(); ctx.roundRect(250, 18, 524, 156, 40); ctx.fillStyle = '#ff3b30'; ctx.fill();
      ctx.lineWidth = 10; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.font = `900 112px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 18; ctx.strokeStyle = '#7a0d08'; ctx.strokeText('FINISH', 512, 102);
      ctx.fillStyle = '#ffffff'; ctx.fillText('FINISH', 512, 98);
    });
    fin.anisotropy = 8;
    void document.fonts?.load(`900 40px "Nunito UI"`).then(() => {
      // redraw the label with the display font once it is available
      const ctx = (fin.image as HTMLCanvasElement).getContext('2d')!;
      ctx.beginPath(); ctx.roundRect(250, 18, 524, 156, 40); ctx.fillStyle = '#ff3b30'; ctx.fill(); ctx.lineWidth = 10; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.font = `900 112px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 18; ctx.strokeStyle = '#7a0d08'; ctx.strokeText('FINISH', 512, 102); ctx.fillStyle = '#ffffff'; ctx.fillText('FINISH', 512, 98);
      fin.needsUpdate = true;
    }).catch(() => undefined);
    this.finishMat = new THREE.MeshBasicMaterial({ map: fin, toneMapped: false, side: THREE.DoubleSide });
    const chk = rtex(128, 128, (ctx) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { ctx.fillStyle = (x + y) % 2 ? '#15171c' : '#ffffff'; ctx.fillRect(x * 32, y * 32, 32, 32); } });
    this.checkerMat = new THREE.MeshStandardMaterial({ map: chk, roughness: 0.4 });
  }

  // ---------------------------------------------------------------- stations
  station(type: StationType, w: number, len: number): PropHandles {
    const glb = glbStation(type, w, len, {}, { coal: this.coal, coalHot: this.coalHot, sauce: this.sauceMat }); // stations.glb
    if (glb) return glb;
    const g = new THREE.Group();
    const out: PropHandles = { group: g };
    const z = -len / 2;
    const m = this.mats;
    if (type === 'grill' || type === 'hotgrill') {
      const hot = type === 'hotgrill';
      const bed = kitGeo(`grillbed|${w}|${len}|${hot}`, (k) => grillBed(k, w, len, hot));
      addKit(g, m, bed, false);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, len).rotateX(-PI / 2), hot ? this.coalHot : this.coal);
      plane.position.set(0, 0.1, z); plane.receiveShadow = true;
      g.add(plane);
      arch(out, g, m, w, z, {
        color: hot ? '#e8231a' : '#ff8a1f', h: 4.3, light: hot ? '#ff9a6a' : '#ffc070', key: hot ? 'hot' : 'grill',
        sign: hot ? signTex('HOT GRILL!', '🔥', '#e8231a', { sub: 'COOKS & BURNS' }) : signTex('GRILL', '🔥', '#ff8a1f'),
        top: (k) => hood(k, w, z, 4.3, hot ? '#b8160f' : '#d96a0c'),
      }, len);
    } else if (type === 'cheese') {
      const top = arch(out, g, m, w, z, {
        color: '#f6b40e', h: 4.2, light: '#ffd08a', key: 'cheese', sign: signTex('CHEESE', '🧀', '#f2a900'),
        top: (k) => cheeseMelter(k, w, z, 4.2),
      }, len);
      void top;
    } else {
      const H = 4.2;
      const top = arch(out, g, m, w, z, {
        color: '#e03222', h: H, light: null, key: 'sauce', board: false,
        top: (k) => ketchupBottle(k, z, H),
      }, len);
      const sg = signMesh(signTex('KETCHUP', '🍅', '#e03222', { sub: '+12% VALUE' }), 2.3, 1.15);
      sg.position.set(0, H + 1.55, z + 0.97);
      top.add(sg);
      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 1, 10).translate(0, -0.5, 0), this.sauceMat);
      stream.scale.y = H - 1.4; stream.position.set(0, H - 1.0, z);
      stream.visible = false;
      top.add(stream);
      out.stream = stream;
    }
    return out;
  }

  // ---------------------------------------------------------------- gates
  private tallFields: THREE.MeshBasicMaterial[] = [];
  /** TALL mode: open-top force field (3.5 u) that fades out upward, so its top never reads as an edge on the tower. */
  private tallField(good: boolean): THREE.MeshBasicMaterial {
    if (!this.tallFields.length) {
      const tex = rtex(64, 256, (ctx) => {
        const g = ctx.createLinearGradient(0, 0, 0, 256);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
        g.addColorStop(0.8, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0.75)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 256);
        for (let y = 40; y < 256; y += 18) { ctx.fillStyle = `rgba(255,255,255,${(0.6 * y) / 256})`; ctx.fillRect(0, y, 64, 3); }
      });
      tex.wrapT = THREE.ClampToEdgeWrapping;
      for (const c of ['#36e05a', '#ff3b30']) this.tallFields.push(new THREE.MeshBasicMaterial({ color: c, map: tex, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
    }
    return this.tallFields[good ? 0 : 1];
  }

  gate(info: { good: boolean; label: string; icon: string }, w: number): PropHandles {
    const glb = glbGate(info, w, TALL ? this.tallField(info.good) : info.good ? this.gateGood : this.gateBad); // stations.glb
    if (glb) return glb;
    const g = new THREE.Group();
    const out: PropHandles = { group: g };
    const h = 3.3;
    const good = info.good;
    const col = good ? '#22c55e' : '#ef3b2c';
    const px = w / 2 - 0.18;
    const base = kitGeo(`gate|${w}|${good}`, (k) => {
      for (const s of [-1, 1]) {
        const x = s * px;
        k.rbox(0.7, 0.14, 0.8, 0.05, x, 0, 0, { c: '#2b2f37', ...F.steel });
        k.rbox(0.38, h - 0.1, 0.5, 0.12, x, 0.1, 0, { c: good ? col : ((_x: number, y: number) => (Math.floor(y / 0.42) & 1 ? '#24262b' : col)), ...F.gloss, ao: 0.15 });
        k.rbox(0.44, 0.16, 0.56, 0.05, x, h - 0.12, 0, { c: CHROME, ...F.chrome, ao: 0 });
        // marquee bulbs on the inner face
        for (let y = 0.5; y < h - 0.3; y += 0.45) k.sphere(0.075, x - s * 0.2, y, 0.12, { c: good ? '#eaffd0' : '#ffe0a0', glow: true }, 1, 1, 1, 6, 4);
      }
    });
    addKit(g, this.mats, base);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.36, 1), good ? this.gateGood : this.gateBad);
    panel.scale.y = h - 0.1;
    panel.position.set(0, h / 2, 0);
    panel.userData.h = h - 0.1;
    g.add(panel);
    out.panel = panel;
    const lift = new THREE.Group();
    g.add(lift);
    out.lift = lift; out.posts = []; out.baseH = h; out.liftNow = 0;
    const top = kitGeo(`gateTop|${w}|${good}`, (k) => {
      for (const s of [-1, 1]) k.cyl(0.12, 0.12, 70, s * px, h - 70, 0, { c: CHROME, ...F.chrome, ao: 0 }, 10);
      k.rbox(w + 0.1, 0.42, 0.56, 0.16, 0, h - 0.05, 0, { c: col, ...F.gloss, ao: 0.15 }, 0, 0, 0, 2);
      k.bar(0.05, w - 0.2, 0, h + 0.33, 0.29, { c: CHROME, ...F.chrome, ao: 0 }, 'x', 8);
      for (let x = -w / 2 + 0.35; x < w / 2 - 0.2; x += 0.42) k.sphere(0.07, x, h + 0.16, 0.29, { c: good ? '#eaffd0' : '#ffe0a0', glow: true }, 1, 1, 1, 6, 4);
    });
    addKit(lift, this.mats, top);
    const tex = signTex(info.label, info.icon, good ? '#1fb847' : '#e5322b', { style: good ? 'gate' : 'warn' });
    const sw = Math.min(w * 0.86, 3.4), sh = sw * 0.5;
    const s = signMesh(tex, sw, sh);
    s.position.set(0, h - sh / 2 - 0.12, 0.08);
    lift.add(s);
    return out;
  }

  // ---------------------------------------------------------------- hazards
  knife(r: number, x: number): PropHandles {
    const g = new THREE.Group();
    const h = BALANCE.obstacles.knifeCutHeight;
    const side = x >= 0 ? 1 : -1;
    const px = side * 4.2 - x;
    const frame = () => kitGeo(`knife|${r}|${px.toFixed(2)}`, (k) => {
      k.rbox(1.0, 0.18, 1.0, 0.06, px, 0, 0, { c: '#2b2f37', ...F.steel });
      k.cyl(0.3, 0.34, h + 0.55, px, 0.18, 0, { c: (_x, y) => (y < 1.6 ? ((Math.floor((y * 2.5)) & 1) ? '#24262b' : '#ffcc1a') : '#3a404b'), ...F.paint }, 14);
      // arm + motor housing over the blade
      k.rbox(Math.abs(px) + 0.4, 0.34, 0.42, 0.12, px / 2, h + 0.42, 0, { c: '#3a404b', ...F.paint });
      k.cyl(0.38, 0.42, 0.55, 0, h + 0.3, 0, { c: '#e5322b', ...F.gloss }, 16);
      k.cyl(0.42, 0.42, 0.08, 0, h + 0.82, 0, { c: CHROME, ...F.chrome, ao: 0 }, 16);
      for (let i = 0; i < 6; i++) k.bolt(Math.cos(i * 1.05) * 0.3, h + 0.88, Math.sin(i * 1.05) * 0.3, 0.05, { c: STEEL, ...F.steel }, 0);
      k.sphere(0.14, px, h + 0.85, 0, { c: '#ff3b30', glow: true }, 1, 1, 1, 8, 6);
    });
    if (!hzAdd(g, HZ.knifeFrame(h, px))) addKit(g, this.mats, frame()); // hazards.glb
    // no floor marker: the spinning rotor reads through its model and its real shadow on the belt
    const rotor = new THREE.Group();
    rotor.position.set(0, h, 0);
    const blades = () => kitGeo(`knifeRotor|${r}`, (k) => {
      k.cyl(0.24, 0.24, 0.3, 0, -0.15, 0, { c: '#2b2f37', ...F.steel }, 14);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2;
        const s = new THREE.Shape();
        const L = r * 0.98;
        s.moveTo(0.15, -0.16); s.lineTo(L * 0.7, -0.24); s.quadraticCurveTo(L * 0.98, -0.2, L, 0.0); s.quadraticCurveTo(L * 0.8, 0.1, L * 0.45, 0.14); s.lineTo(0.15, 0.14);
        k.shape(s, 0.03, 0, 0, 0, { c: (_x, _y, _z, _nx, ny) => (Math.abs(ny) > 0.5 ? '#f4f8fc' : '#9aa6b4'), ...F.chrome, ao: 0 }, PI / 2, a, 0, 0.012);
        k.box(0.5, 0.06, 0.3, Math.cos(a) * 0.45, -0.03, -Math.sin(a) * 0.45, { c: '#e5322b', ...F.gloss, ao: 0 }, 0, a);
      }
    });
    if (!hzAdd(rotor, HZ.knifeRotor(r))) addKit(rotor, this.mats, blades());
    const plane = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateX(-PI / 2), this.cutPlane);
    rotor.add(plane);
    g.add(rotor);
    return { group: g, rotor };
  }

  hotplate(w: number, len: number): PropHandles {
    const g = new THREE.Group();
    if (!hzAdd(g, HZ.hotplate(w, len), false)) { // hazards.glb
      const frame = kitGeo(`hotplate|${w}|${len}`, (k) => {
        k.rbox(w + 0.1, 0.1, len + 0.1, 0.04, 0, 0, -len / 2, { c: '#1d1f24', ...F.steel });
        warnPost(k, w / 2 + 0.05, 0.25, 1.5);
      });
      addKit(g, this.mats, frame, false);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, len - 0.1).rotateX(-PI / 2), this.coil);
      plate.position.set(0, 0.105, -len / 2);
      (this.coil.map as THREE.Texture).repeat.set(1, 1);
      g.add(plate);
    }
    const s = signMesh(signTex('HOT!', '!', '#e5322b', { style: 'warn' }), 2.1, 1.05);
    s.position.set(w / 2 + 0.05, 2.1, 0.27);
    g.add(s);
    return { group: g };
  }

  /** Press frame + ram. `side` != 0: side press flush to that belt edge (2026-12-04), so only the outer post
   *  stands (outside the belt) and a brace carries the beam; no post ever stands in the free lane. */
  press(w: number, side = 0): PropHandles {
    const g = new THREE.Group();
    const H = 6.2;
    const frame = () => kitGeo(`press|${w}|${side}`, (k) => {
      if (side) {
        const x = side * (w / 2 + 0.35);
        k.rbox(1.0, 6.0, 0.4, 0.1, x + side * 0.05, 0.2, -0.45, { c: '#3a404b', ...F.paint }); // back web
        k.add(new THREE.CylinderGeometry(0.13, 0.13, 2.9, 10), { c: '#3a404b', ...F.steel }, T(x - side * 0.85, H - 0.85, 0, 0, 0, side * 0.82));
      }
      for (const s of [-1, 1]) {
        if (side && s !== side) continue;
        const x = s * (w / 2 + 0.35);
        k.rbox(1.0, 0.2, 1.1, 0.06, x, 0, 0, { c: '#2b2f37', ...F.steel });
        k.rbox(0.5, H, 0.6, 0.12, x, 0.2, 0, { c: (_x, y) => (y < 2.4 ? ((Math.floor((y + _x * 0.3) / 0.4) & 1) ? '#24262b' : '#ffcc1a') : '#3a404b'), ...F.paint });
        k.bar(0.08, H - 2.8, x - s * 0.3, 2.4 + (H - 2.8) / 2, 0.2, { c: CHROME, ...F.chrome, ao: 0 }, 'y', 8);
      }
      k.rbox(w + 1.5, 1.0, 1.3, 0.2, 0, H, 0, { c: '#3a404b', ...F.paint }, 0, 0, 0, 2);
      k.box(w + 1.52, 0.22, 1.32, 0, H + 0.2, 0, { c: (x) => ((Math.floor((x + 10) / 0.4) & 1) ? '#24262b' : '#ffcc1a'), ...F.paint, ao: 0 });
      k.cyl(0.55, 0.6, 0.7, 0, H - 0.6, 0, { c: '#8a96a6', ...F.steel }, 16);
      k.dome(0.3, -w / 2, H + 1.0, 0, { c: '#ff2a12', glow: true }, 1.1, 12);
      k.dome(0.3, w / 2, H + 1.0, 0, { c: '#ff2a12', glow: true }, 1.1, 12);
    });
    // TALL (experimental): the frame rides `lift` (telescopic column: an extension pole slides out below it) so
    // the ram can rest above a tall drawn tower; the TALL programmer sets lift.position.y (no World liftOf for presses)
    const tallLift = TALL && side && HZ.pressFrameTall(w, side) ? new THREE.Group() : null;
    if (tallLift) {
      g.add(tallLift);
      hzAdd(tallLift, HZ.pressFrameTall(w, side));
    } else if (!(side && hzAdd(g, HZ.pressFrame(w, side)))) addKit(g, this.mats, frame()); // hazards.glb
    const ram = new THREE.Group();
    const ramGeo = () => kitGeo(`pressRam|${w}`, (k) => {
      k.rbox(w, 1.0, 1.7, 0.14, 0, -0.5, 0, { c: (_x, _y, _z, _nx, _ny, nz) => (nz > 0.7 ? '#ffcc1a' : '#9aa6b4'), ...F.steel, ao: 0.25 }, 0, 0, 0, 2);
      k.box(w - 0.3, 0.42, 0.04, 0, -0.21, 0.86, { c: (x) => ((Math.floor((x + 10) / 0.35) & 1) ? '#24262b' : '#ffcc1a'), ...F.paint, ao: 0 });
      for (const s of [-1, 1]) for (const y of [-0.25, 0.25]) k.bolt(s * (w / 2 - 0.2), y, 0.86, 0.07, { c: STEEL, ...F.steel });
      k.rbox(w - 0.4, 0.15, 1.5, 0.05, 0, -0.62, 0, { c: '#5a6470', ...F.steel, ao: 0 });
      k.cyl(0.28, 0.28, 6.5, 0, 0.5, 0, { c: CHROME, ...F.chrome, ao: 0 }, 14);
      k.cyl(0.45, 0.45, 0.3, 0, 0.5, 0, { c: '#3a404b', ...F.paint }, 14);
    });
    if (!(side && hzAdd(ram, HZ.pressRam(w, side)))) addKit(ram, this.mats, ramGeo());
    g.add(ram); // the ram casts the real sun shadow onto the belt (no painted floor zone)
    return tallLift ? { group: g, ram, lift: tallLift, posts: [], baseH: 5.4, liftNow: 0 } : { group: g, ram };
  }

  spoiledMarker(): PropHandles {
    const g = new THREE.Group();
    // the spoiled food itself (World.render) + its stink carry the read; no puddle or ring on the belt
    if (!hzAdd(g, HZ.spoiled())) addKit(g, this.mats, kitGeo('spoiled', (k) => warnPost(k, 0, -0.05, 1.05))); // hazards.glb
    const s = signMesh(signTex('YUCK!', '🤢', '#5f8a1a'), 1.3, 0.65);
    s.position.set(0, 1.45, 0);
    g.add(s);
    return { group: g };
  }

  divider(len: number): PropHandles {
    const glb = glbDivider(len); // stations.glb
    if (glb) return glb;
    const g = new THREE.Group();
    const geo = kitGeo(`divider|${len}`, (k) => {
      k.rbox(0.56, 0.62, len, 0.18, 0, 0, -len / 2, { c: (x, y, z) => ((Math.floor((z - y * 1.2) / 0.6) & 1) ? '#ffffff' : '#e5322b'), ...F.gloss, ao: 0.2 }, 0, 0, 0, 2);
      k.bar(0.07, len - 0.2, 0, 0.66, -len / 2, { c: CHROME, ...F.chrome, ao: 0 }, 'z', 8);
      for (let z = -0.4; z > -len + 0.3; z -= 1.2) for (const s of [-1, 1]) k.box(0.02, 0.24, 0.36, s * 0.29, 0.2, z, { c: '#ffcc1a', glow: true });
      const nose = new THREE.Shape();
      nose.moveTo(-0.28, 0); nose.lineTo(0.28, 0); nose.lineTo(0, 1.1); nose.closePath();
      k.shape(nose, 0.6, 0, 0.31, 0.02, { c: '#e5322b', ...F.gloss, ao: 0 }, -PI / 2, 0, 0, 0.08);
      k.sphere(0.12, 0, 0.75, 0.6, { c: '#ffcc1a', glow: true }, 1, 1, 1, 8, 6);
    });
    addKit(g, this.mats, geo);
    return { group: g };
  }

  // ---------------------------------------------------------------- finish
  finishArch(): PropHandles {
    const glb = glbFinishArch(this.checkerMat, this.finishMat); // stations.glb
    if (glb) return glb;
    const g = new THREE.Group();
    const out: PropHandles = { group: g };
    const W = BALANCE.track.width;
    const H = 5.5, px = W / 2 + 0.5;
    const base = kitGeo('finishBase', (k) => {
      for (const s of [-1, 1]) {
        const x = s * px;
        k.rbox(1.3, 0.25, 1.3, 0.08, x, 0, 0, { c: '#2b2f37', ...F.steel });
        k.cyl(0.38, 0.42, 3.0, x, 0.25, 0, { c: (_x, y, z) => ((Math.floor((y * 1.6 + Math.atan2(z, _x - x) * 0.6)) & 1) ? '#ffffff' : '#e5322b'), ...F.gloss }, 18);
        k.cyl(0.46, 0.46, 0.18, x, 3.2, 0, { c: '#ffcc1a', ...F.gloss, ao: 0 }, 18);
      }
    });
    addKit(g, this.mats, base);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.4).rotateX(-PI / 2), this.checkerMat);
    (this.checkerMat.map as THREE.Texture).repeat.set(W / 1.4 * 2, 2);
    strip.position.set(0, 0.012, 0);
    strip.receiveShadow = true;
    g.add(strip);
    const lift = new THREE.Group();
    g.add(lift);
    out.lift = lift; out.posts = []; out.baseH = H; out.liftNow = 0;
    const top = kitGeo('finishTop', (k) => {
      for (const s of [-1, 1]) k.cyl(0.24, 0.24, 70, s * px, H - 70, 0, { c: CHROME, ...F.chrome, ao: 0 }, 12);
      const bw = W + 2.4;
      k.rbox(bw, 1.9, 0.5, 0.25, 0, H - 0.5, -0.05, { c: '#e5322b', ...F.gloss, ao: 0.1 }, 0, 0, 0, 2);
      for (let x = -bw / 2 + 0.3; x <= bw / 2 - 0.3; x += 0.42) for (const y of [H - 0.34, H + 1.24]) k.sphere(0.08, x, y, 0.22, { c: '#fff4c8', glow: true }, 1, 1, 1, 6, 4);
      // star flags on top
      for (const s of [-1, 1]) {
        k.cyl(0.05, 0.05, 1.4, s * (bw / 2 - 0.3), H + 1.4, 0, { c: CHROME, ...F.chrome, ao: 0 }, 6);
        k.add(new THREE.ShapeGeometry(roundRect(0.9, 0.55, 0.08)), { c: s > 0 ? '#ffcc1a' : '#22c55e', ...F.paint, ao: 0 }, new THREE.Matrix4().makeTranslation(s * (bw / 2 - 0.3) + s * 0.47, H + 2.5, 0));
      }
    });
    addKit(lift, this.mats, top);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(W + 2.0, 1.5), this.finishMat);
    banner.position.set(0, H + 0.45, 0.21);
    lift.add(banner);
    return out;
  }
}

// ---------------------------------------------------------------- station parts
function grillBed(k: Kit, w: number, len: number, hot: boolean): void {
  const z = -len / 2;
  k.rbox(w + 0.2, 0.12, len + 0.3, 0.04, 0, 0, z, { c: IRON, ...F.steel });
  for (const s of [-1, 1]) {
    k.rbox(0.24, 0.3, len + 0.3, 0.08, s * (w / 2 + 0.02), 0, z, { c: '#3a3f48', ...F.steel });
    // control knobs at the front
    k.cyl(0.11, 0.11, 0.12, s * (w / 2 + 0.02), 0.15, 0.18, { c: hot ? '#ff3b30' : '#ff8a1f', ...F.gloss, ao: 0 }, 10, PI / 2);
  }
  // raised cast-iron grates across the belt
  for (let zz = -0.22; zz > -len; zz -= 0.38) k.bar(0.055, w - 0.2, 0, 0.19, zz, { c: (_x, y) => (y > 0.22 ? '#6a6f78' : '#25282e'), ...F.steel, ao: 0 }, 'x', 6);
  for (const x of [-w / 4, w / 4]) k.box(0.1, 0.08, len, x, 0.1, z, { c: '#25282e', ...F.steel, ao: 0 });
  // flame licks between the grates
  const n = hot ? 9 : 5;
  for (let i = 0; i < n; i++) {
    const fx = ((i * 0.618) % 1 - 0.5) * (w - 0.8), fz = -(((i * 0.381) % 1) * (len - 0.6) + 0.3);
    k.cone(hot ? 0.16 : 0.12, hot ? 0.45 : 0.3, fx, 0.1, fz, { c: hot ? '#ff6a1a' : '#ffa030', glow: true }, 6);
    k.cone(0.07, hot ? 0.3 : 0.2, fx, 0.1, fz + 0.02, { c: '#ffe27a', glow: true }, 5);
  }
}
function hood(k: Kit, w: number, z: number, h: number, dark: string): void {
  for (let i = 0; i < Math.floor(w / 0.5); i++) k.box(0.22, 0.3, 0.05, -w / 2 + 0.4 + i * 0.5, h + 0.2, z + 0.44, { c: dark, ...F.paint, ao: 0 });
}
function cheeseMelter(k: Kit, w: number, z: number, h: number): void {
  k.rbox(w + 0.3, 0.55, 1.7, 0.16, 0, h - 0.5, z, { c: '#ffc21f', ...F.gloss }, 0, 0, 0, 2);
  const n = Math.max(2, Math.round(w / 1.2));
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (w / n);
    k.cyl(0.34, 0.26, 0.2, x, h - 0.66, z, { c: '#3a3f48', ...F.steel }, 12);
    k.cyl(0.24, 0.24, 0.03, x, h - 0.68, z, { c: '#ff9a3a', glow: true }, 12);
    k.add(new THREE.CapsuleGeometry(0.07, 0.25 + (i % 2) * 0.15, 3, 8), { c: '#ffcf33', ...F.gloss, ao: 0 }, new THREE.Matrix4().makeTranslation(x + 0.25, h - 0.95 - (i % 2) * 0.08, z + 0.5));
  }
  // cheese wedge mascot with holes on the roof
  const s = new THREE.Shape();
  s.moveTo(-0.8, 0); s.lineTo(0.8, 0); s.lineTo(0.8, 0.5); s.closePath();
  k.shape(s, 0.9, 0, h + 0.72 + 1.6, z - 0.1, { c: '#ffcc2e', ...F.gloss }, 0, 0, 0, 0.06);
  for (const [x, y] of [[0.3, 0.2], [0.55, 0.12], [0.1, 0.08]]) k.sphere(0.08, x, h + 2.32 + y, z + 0.37, { c: '#e09a10', ...F.matte, ao: 0 }, 1, 1, 0.4, 8, 5);
}
function ketchupBottle(k: Kit, z: number, h: number): void {
  // giant upside-down squeeze bottle through the header; nozzle tip 1.0 below the header (lift clearance)
  const y0 = h - 1.0;
  k.add(new THREE.ConeGeometry(0.14, 0.42, 12).rotateX(PI).translate(0, 0.21, 0), { c: '#ffffff', ...F.gloss, ao: 0 }, new THREE.Matrix4().makeTranslation(0, y0, z));
  k.cyl(0.4, 0.36, 0.34, 0, y0 + 0.4, z, { c: '#ffffff', ...F.gloss, ao: 0 }, 16);
  k.lathe([[0.42, 0], [0.7, 0.25], [0.86, 0.7], [0.88, 2.5], [0.78, 2.85], [0, 2.95]], 0, y0 + 0.72, z, { c: '#e3261b', ...F.gloss, ao: 0.12 }, 22);
  k.torus(0.9, 0.08, 0, h + 0.36, z, { c: CHROME, ...F.chrome, ao: 0 }, PI / 2, 0, 0, 22, 6);
  k.sphere(0.14, 0.35, y0 + 3.4, z + 0.7, { c: '#ff6a5a', ...F.gloss, ao: 0 }, 1, 1, 0.35, 8, 6);
}
