// Small 3D UI icons (coin, upgrades, businesses, kitchens, stations, obstacles, menu) rendered once from
// simple procedural three.js geometry into cached PNG data URLs. Uses the game's renderer and an
// offscreen render target; rendered lazily on first use (or ahead of time in idle slices via warm()).
// Ingredient icons are NOT made here (render/Icons.ts renders those from the real food models).

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export interface UiIconsOpts {
  /** PMREM environment for glossy reflections (the run scene's RoomEnvironment). */
  environment?: THREE.Texture | null;
  /** Food geometries + atlas material (cloned here) for icons that show real ingredients. */
  food?: { geometries: Partial<Record<string, THREE.BufferGeometry>>; material: THREE.Material };
}

export interface BuildResult {
  /** Camera azimuth / elevation in radians (default 3/4 view from the front-right, slightly above). */
  az?: number;
  el?: number;
  /** Fit padding (1 = bounding sphere touches the frame). */
  pad?: number;
  /** Baked 2D badge in the bottom-right corner (e.g. "x2"). */
  badge?: { text: string; bg: string };
}

type Builder = (g: THREE.Group, k: Kit) => BuildResult | void;

/** Display font for baked badges/coin glyph (self-hosted, see style.css @font-face). */
const FONT = '"Nunito UI", "Arial Rounded MT Bold", "Arial Black", sans-serif';

const C = {
  red: '#ff4a3d', redDark: '#c92a22', orange: '#ff8c1a', yellow: '#ffcc2e', gold: '#ffc21a', goldDark: '#e0920a',
  green: '#37cf5a', greenDark: '#1c9a3d', blue: '#3a8dff', blueDark: '#1f5fd0', navy: '#2c3b6e', white: '#ffffff',
  cream: '#fff1d8', steel: '#c3ccd8', steelDark: '#7d8898', dark: '#353a46', brown: '#8c4a22', wood: '#b9773f',
  pink: '#ff7aa8', purple: '#8e5cff', teal: '#19c2b6', magenta: '#ff3fd2', cyan: '#3fe0ff', lime: '#9be22d', glass: '#7fd0ff',
};

// ------------------------------------------------------------------ 2D shapes
function starShape(n = 5, R = 1, r = 0.5): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / n;
    const rr = i % 2 ? r : R;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}
function shieldShape(w = 1, h = 1.2): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, h * 0.5);
  s.quadraticCurveTo(w * 0.5, h * 0.5, w * 0.5, h * 0.36);
  s.lineTo(w * 0.5, h * 0.02);
  s.quadraticCurveTo(w * 0.48, -h * 0.34, 0, -h * 0.5);
  s.quadraticCurveTo(-w * 0.48, -h * 0.34, -w * 0.5, h * 0.02);
  s.lineTo(-w * 0.5, h * 0.36);
  s.quadraticCurveTo(-w * 0.5, h * 0.5, 0, h * 0.5);
  return s;
}
function flameShape(w = 1, h = 1.4): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -h * 0.5);
  s.bezierCurveTo(w * 0.62, -h * 0.5, w * 0.62, h * 0.02, w * 0.22, h * 0.2);
  s.bezierCurveTo(w * 0.3, h * 0.32, w * 0.12, h * 0.42, 0, h * 0.5);
  s.bezierCurveTo(w * 0.02, h * 0.3, -w * 0.2, h * 0.24, -w * 0.3, h * 0.06);
  s.bezierCurveTo(-w * 0.55, -h * 0.2, -w * 0.5, -h * 0.5, 0, -h * 0.5);
  return s;
}
function gearShape(teeth = 8, R = 1, r = 0.8, hole = 0.34): THREE.Shape {
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts: Array<[number, number]> = [[a, r], [a + step * 0.12, R], [a + step * 0.42, R], [a + step * 0.54, r]];
    pts.forEach(([aa, rr], j) => {
      const x = Math.cos(aa) * rr, y = Math.sin(aa) * rr;
      if (i === 0 && j === 0) s.moveTo(x, y); else s.lineTo(x, y);
    });
    s.absarc(0, 0, r, a + step * 0.54, a + step, false);
  }
  const h = new THREE.Path();
  h.absarc(0, 0, hole, 0, Math.PI * 2, true);
  s.holes.push(h);
  return s;
}
function arrowUpShape(w = 1, h = 1.2): THREE.Shape {
  const s = new THREE.Shape();
  const sw = w * 0.36;
  s.moveTo(0, h * 0.5);
  s.lineTo(w * 0.5, 0);
  s.lineTo(sw / 2, 0);
  s.lineTo(sw / 2, -h * 0.5);
  s.lineTo(-sw / 2, -h * 0.5);
  s.lineTo(-sw / 2, 0);
  s.lineTo(-w * 0.5, 0);
  s.closePath();
  return s;
}
function polyShape(pts: Array<[number, number]>): THREE.Shape {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}
// ------------------------------------------------------------------ kit
class Kit {
  private mats = new Map<string, THREE.Material>();
  private tex = new Map<string, THREE.Texture>();
  readonly geos: THREE.BufferGeometry[] = [];
  constructor(private foodSrc: UiIconsOpts["food"] | undefined, private foodMat: THREE.Material | null) {}

  m(color: string, rough = 0.4, metal = 0, emissive = 0, map?: THREE.Texture): THREE.Material {
    const key = `${color}|${rough}|${metal}|${emissive}|${map?.uuid ?? ''}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: map ? '#ffffff' : color, roughness: rough, metalness: metal, map: map ?? null, envMapIntensity: 1,
        emissive: emissive > 0 ? new THREE.Color(color) : new THREE.Color(0), emissiveIntensity: emissive,
      });
      this.mats.set(key, m);
    }
    return m;
  }
  private keep<T extends THREE.BufferGeometry>(g: T): T { this.geos.push(g); return g; }
  mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  rbox(p: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, r = Math.min(w, h, d) * 0.22): THREE.Mesh {
    return this.mesh(this.keep(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, Math.min(w, h, d) * 0.49))), mat, p, x, y, z);
  }
  cyl(p: THREE.Object3D, rt: number, rb: number, h: number, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, seg = 40): THREE.Mesh {
    return this.mesh(this.keep(new THREE.CylinderGeometry(rt, rb, h, seg)), mat, p, x, y, z);
  }
  sph(p: THREE.Object3D, r: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    return this.mesh(this.keep(new THREE.SphereGeometry(r, 32, 20)), mat, p, x, y, z);
  }
  hemi(p: THREE.Object3D, r: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
    return this.mesh(this.keep(new THREE.SphereGeometry(r, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2)), mat, p, x, y, z);
  }
  tor(p: THREE.Object3D, R: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, arc = Math.PI * 2): THREE.Mesh {
    return this.mesh(this.keep(new THREE.TorusGeometry(R, r, 16, 48, arc)), mat, p, x, y, z);
  }
  cone(p: THREE.Object3D, r: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 32): THREE.Mesh {
    return this.mesh(this.keep(new THREE.ConeGeometry(r, h, seg)), mat, p, x, y, z);
  }
  /** Extruded 2D shape, centered on its bounds, facing +z. */
  ext(p: THREE.Object3D, shape: THREE.Shape, depth: number, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, bevel = depth * 0.35): THREE.Mesh {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 4, curveSegments: 18 });
    g.center();
    return this.mesh(this.keep(g), mat, p, x, y, z);
  }
  /** Canvas texture, cached by key. */
  canvasTex(key: string, size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
    let t = this.tex.get(key);
    if (!t) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = size;
      draw(cv.getContext('2d')!, size);
      t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.tex.set(key, t);
    }
    return t;
  }
  stripes(a: string, b: string, n = 6, diag = true): THREE.Texture {
    return this.canvasTex(`str|${a}|${b}|${n}|${diag}`, 128, (c, s) => {
      c.fillStyle = a; c.fillRect(0, 0, s, s);
      c.fillStyle = b;
      const w = s / n;
      for (let i = -n; i < n * 2; i += 2) {
        c.beginPath();
        if (diag) { c.moveTo(i * w, 0); c.lineTo(i * w + w, 0); c.lineTo(i * w + w - s, s); c.lineTo(i * w - s, s); }
        else { c.rect(i * w, 0, w, s); }
        c.fill();
      }
    });
  }
  coinFace(): THREE.Texture {
    return this.canvasTex('coinface', 256, (c, s) => {
      const g = c.createRadialGradient(s * 0.38, s * 0.32, s * 0.05, s * 0.5, s * 0.5, s * 0.62);
      g.addColorStop(0, '#fff3a6'); g.addColorStop(0.45, '#ffd02a'); g.addColorStop(1, '#f0a20a');
      c.fillStyle = g; c.fillRect(0, 0, s, s);
      c.lineWidth = s * 0.035; c.strokeStyle = '#e8960c';
      c.beginPath(); c.arc(s / 2, s / 2, s * 0.4, 0, Math.PI * 2); c.stroke();
      c.font = `900 ${s * 0.56}px ${FONT}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#fff6c0'; c.fillText('$', s / 2 - s * 0.012, s / 2 + s * 0.02);
      c.fillStyle = '#d98400'; c.fillText('$', s / 2 + s * 0.012, s / 2 + s * 0.05);
    });
  }
  /** Real food layer (atlas model) or a colored disc fallback. */
  food(p: THREE.Object3D, variant: string, y: number, fallback: string, x = 0, z = 0): THREE.Object3D {
    const geo = this.foodSrc?.geometries[variant];
    if (geo && this.foodMat) return this.mesh(geo, this.foodMat, p, x, y, z);
    return this.cyl(p, 0.9, 0.9, 0.22, this.m(fallback), x, y + 0.11, z);
  }
  dispose(): void {
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
  }
  disposeAll(): void {
    this.dispose();
    for (const m of this.mats.values()) m.dispose();
    for (const t of this.tex.values()) t.dispose();
    this.mats.clear(); this.tex.clear();
  }
}

// ------------------------------------------------------------------ builders
const coin = (g: THREE.Object3D, k: Kit, x = 0, y = 0, z = 0, upright = true): THREE.Mesh => {
  const face = k.m('#fff', 0.32, 0.25, 0, k.coinFace());
  const rim = k.m(C.goldDark, 0.3, 0.45);
  const m = k.cyl(g, 1, 1, 0.24, [rim, face, face], x, y, z, 48);
  if (upright) m.rotation.x = Math.PI / 2;
  return m;
};
const burgerStack = (g: THREE.Object3D, k: Kit, s = 1, x = 0, y = 0, z = 0, full = true): THREE.Group => {
  const b = new THREE.Group();
  const seq: Array<[string, number, string]> = full
    ? [['bunBottom', 0, '#f2b45a'], ['pattyCooked', 0.34, '#7a3f1e'], ['cheese', 0.59, '#ffc72a'], ['lettuce', 0.65, '#5bc236'], ['tomato', 0.75, '#ef3b2c'], ['bunTop', 0.86, '#f2b45a']]
    : [['bunBottom', 0, '#f2b45a'], ['pattyCooked', 0.34, '#7a3f1e'], ['cheese', 0.59, '#ffc72a'], ['lettuce', 0.65, '#5bc236']];
  for (const [v, yy, fb] of seq) k.food(b, v, yy, fb);
  b.scale.setScalar(s);
  b.position.set(x, y, z);
  g.add(b);
  return b;
};
const flame = (g: THREE.Object3D, k: Kit, x: number, y: number, z: number, s = 1, hot = false): void => {
  k.ext(g, flameShape(0.7 * s, 1.0 * s), 0.12 * s, k.m(hot ? C.red : C.orange, 0.5, 0, 0.35), x, y, z);
  k.ext(g, flameShape(0.4 * s, 0.6 * s), 0.12 * s, k.m(C.yellow, 0.5, 0, 0.45), x, y - 0.16 * s, z + 0.1 * s);
};
const wheel = (g: THREE.Object3D, k: Kit, x: number, y: number, z: number, r = 0.26): void => {
  const w = k.cyl(g, r, r, 0.2, k.m(C.dark, 0.6), x, y, z, 28);
  w.rotation.x = Math.PI / 2;
  const h = k.cyl(g, r * 0.45, r * 0.45, 0.22, k.m(C.steel, 0.3, 0.3), x, y, z, 20);
  h.rotation.x = Math.PI / 2;
};
const grillBase = (g: THREE.Object3D, k: Kit, body: string): void => {
  k.rbox(g, 2.0, 0.5, 1.4, k.m(body, 0.45), 0, -0.25, 0, 0.12);
  k.rbox(g, 1.8, 0.06, 1.2, k.m('#ff6a1a', 0.6, 0, 0.9), 0, 0.02, 0, 0.02);
  for (let i = -3; i <= 3; i++) k.rbox(g, 0.1, 0.08, 1.25, k.m('#2a2d35', 0.35, 0.4), i * 0.26, 0.09, 0, 0.03);
};

const BUILDERS: Record<string, Builder> = {
  // ---------------- currency
  coin: (g, k) => { const c = coin(g, k); c.rotation.z = 0.0; g.rotation.y = -0.38; return { az: 0.05, el: 0.12, pad: 1.0 }; },
  coins: (g, k) => {
    for (let i = 0; i < 4; i++) { const c = coin(g, k, -0.5, -0.6 + i * 0.25, 0, false); c.rotation.y = i * 0.7; }
    for (let i = 0; i < 2; i++) { const c = coin(g, k, 0.75, -0.6 + i * 0.25, 0.25, false); c.rotation.y = i * 1.1; }
    const a = coin(g, k, 0.25, 0.55, 0.3); a.rotation.set(1.2, 0.45, 0.25);
    const b = coin(g, k, 1.05, -0.05, 0.9); b.rotation.set(1.35, -0.5, 0);
    return { el: 0.4 };
  },
  // ---------------- upgrades
  up_start: (g, k) => {
    burgerStack(g, k, 1, 0, -0.45, 0, false);
    const plus = new THREE.Group();
    k.rbox(plus, 0.8, 0.28, 0.28, k.m(C.green, 0.35), 0, 0, 0, 0.12);
    k.rbox(plus, 0.28, 0.8, 0.28, k.m(C.green, 0.35), 0, 0, 0, 0.12);
    plus.position.set(0.85, 0.7, 0.6);
    g.add(plus);
    return { el: 0.3 };
  },
  up_value: (g, k) => {
    for (let i = 0; i < 4; i++) { const c = coin(g, k, -0.35, -0.7 + i * 0.25, 0, false); c.rotation.y = i * 0.9; }
    const c = coin(g, k, -0.3, 0.55, 0.15); c.rotation.set(1.3, 0.3, 0);
    const a = k.ext(g, arrowUpShape(0.9, 1.15), 0.22, k.m(C.green, 0.35), 0.85, 0.15, 0.2);
    a.rotation.y = -0.3;
    return { el: 0.3 };
  },
  up_mult: (g, k) => {
    for (const [x, z, ry] of [[-0.62, -0.25, 0.3], [0.62, 0.25, -0.5]] as Array<[number, number, number]>) {
      const t = new THREE.Group();
      k.food(t, 'tomato', 0, '#ef3b2c');
      t.rotation.set(1.05, ry, 0);
      t.position.set(x, 0, z);
      g.add(t);
    }
    return { el: 0.25, badge: { text: 'x2', bg: '#ff7a1a' } };
  },
  up_protect: (g, k) => {
    k.ext(g, shieldShape(1.5, 1.8), 0.18, k.m(C.white, 0.35), 0, 0, -0.08);
    k.ext(g, shieldShape(1.18, 1.46), 0.22, k.m(C.blue, 0.3), 0, 0.0, 0.12);
    k.ext(g, starShape(5, 0.36, 0.17), 0.12, k.m(C.yellow, 0.3, 0.1), 0, 0.05, 0.38);
    g.rotation.y = -0.25;
    return { az: 0.1, el: 0.15 };
  },
  up_income: (g, k) => {
    k.rbox(g, 2.1, 0.16, 1.0, k.m(C.cream, 0.5), 0, -0.88, 0, 0.06);
    const hs = [0.6, 1.0, 1.45];
    hs.forEach((h, i) => k.rbox(g, 0.5, h, 0.5, k.m(i === 2 ? C.green : '#5fd97a', 0.4), -0.65 + i * 0.65, -0.8 + h / 2, 0, 0.08));
    const a = k.ext(g, arrowUpShape(0.8, 0.9), 0.18, k.m(C.orange, 0.35), 0.55, 0.65, 0.45);
    a.rotation.z = -0.6;
    return { el: 0.3 };
  },
  // ---------------- businesses
  biz_stand: (g, k) => {
    k.rbox(g, 2.0, 0.9, 1.1, k.m(C.cream, 0.5), 0, -0.45, 0, 0.1);
    k.rbox(g, 2.06, 0.2, 1.16, k.m(C.red, 0.4), 0, -0.2, 0, 0.06);
    for (const x of [-0.9, 0.9]) k.cyl(g, 0.05, 0.05, 0.9, k.m(C.white, 0.4), x, 0.4, 0.45);
    const aw = k.rbox(g, 2.2, 0.12, 1.0, k.m('#fff', 0.5, 0, 0, k.stripes(C.red, '#ffffff', 8, false)), 0, 0.9, 0.2, 0.05);
    aw.rotation.x = 0.35;
    burgerStack(g, k, 0.8, 0, 1.05, -0.1);
    return { el: 0.3 };
  },
  biz_truck: (g, k) => {
    k.rbox(g, 2.0, 1.15, 1.1, k.m(C.yellow, 0.4), -0.25, 0.05, 0, 0.14);
    k.rbox(g, 0.8, 0.85, 1.05, k.m(C.red, 0.4), 1.1, -0.1, 0, 0.14);
    k.rbox(g, 0.1, 0.38, 0.85, k.m(C.glass, 0.15, 0.2), 1.5, 0.08, 0, 0.04);
    k.rbox(g, 1.1, 0.48, 0.06, k.m(C.dark, 0.5), -0.3, 0.15, 0.55, 0.03);
    const aw = k.rbox(g, 1.3, 0.08, 0.45, k.m('#fff', 0.5, 0, 0, k.stripes(C.red, '#fff', 6, false)), -0.3, 0.5, 0.72, 0.03);
    aw.rotation.x = 0.45;
    for (const x of [-0.85, 1.05]) for (const z of [-0.5, 0.5]) wheel(g, k, x, -0.55, z);
    burgerStack(g, k, 0.45, -0.3, 0.63, -0.1);
    return { el: 0.25, az: 0.55 };
  },
  biz_fastFood: (g, k) => {
    const box = k.cyl(g, 0.82, 0.6, 1.3, k.m(C.red, 0.42), 0, -0.25, 0, 4);
    box.rotation.y = Math.PI / 4;
    const cols = ['#ffd23a', '#ffc21a', '#ffdc5a', '#f6b81a'];
    for (let i = 0; i < 11; i++) {
      const x = -0.42 + (i % 6) * 0.17, z = i < 6 ? -0.15 : 0.12;
      const f = k.rbox(g, 0.13, 0.95 + ((i * 37) % 5) * 0.08, 0.13, k.m(cols[i % 4], 0.6), x, 0.65, z, 0.03);
      f.rotation.z = (((i * 53) % 7) - 3) * 0.06;
    }
    k.ext(g, starShape(5, 0.28, 0.13), 0.06, k.m(C.yellow, 0.35), 0, -0.2, 0.6);
    return { el: 0.3 };
  },
  biz_driveThru: (g, k) => {
    k.rbox(g, 1.9, 0.55, 1.0, k.m(C.blue, 0.35), 0, -0.45, 0, 0.18);
    k.rbox(g, 1.05, 0.45, 0.9, k.m(C.blue, 0.35), -0.1, 0.02, 0, 0.16);
    k.rbox(g, 0.9, 0.32, 0.92, k.m(C.glass, 0.12, 0.2), -0.1, 0.03, 0, 0.12);
    for (const x of [-0.6, 0.6]) for (const z of [-0.45, 0.45]) wheel(g, k, x, -0.72, z, 0.24);
    k.cyl(g, 0.05, 0.05, 1.4, k.m(C.steelDark, 0.4, 0.3), 1.25, 0.0, -0.3);
    const sign = k.ext(g, polyShape([[-0.45, 0.2], [0.25, 0.2], [0.5, 0], [0.25, -0.2], [-0.45, -0.2]]), 0.1, k.m(C.orange, 0.35), 1.25, 0.75, -0.3);
    sign.rotation.y = -0.4;
    return { el: 0.3, az: 0.45 };
  },
  biz_premiumHouse: (g, k) => {
    k.rbox(g, 1.8, 1.1, 1.2, k.m('#5a2f1f', 0.5), 0, -0.4, 0, 0.08);
    k.rbox(g, 1.95, 0.14, 1.32, k.m(C.gold, 0.25, 0.6), 0, 0.17, 0, 0.05);
    k.hemi(g, 0.72, k.m(C.gold, 0.22, 0.65), 0, 0.22, 0);
    k.sph(g, 0.12, k.m(C.gold, 0.2, 0.7), 0, 0.98, 0);
    k.rbox(g, 0.45, 0.65, 0.08, k.m(C.dark, 0.4), 0, -0.62, 0.6, 0.06);
    for (const x of [-0.6, 0.6]) k.rbox(g, 0.36, 0.36, 0.06, k.m('#ffe39a', 0.3, 0, 0.6), x, -0.35, 0.6, 0.04);
    return { el: 0.28 };
  },
  biz_factory: (g, k) => {
    k.rbox(g, 2.2, 0.9, 1.2, k.m('#9aa6b6', 0.5), 0, -0.5, 0, 0.06);
    for (let i = 0; i < 3; i++) {
      const t = k.ext(g, polyShape([[0, 0], [0.7, 0], [0.7, 0.45]]), 1.1, k.m(i % 2 ? C.yellow : '#4f6fa8', 0.4), -0.7 + i * 0.72, 0.2, 0, 0.03);
      t.rotation.y = 0;
    }
    k.cyl(g, 0.17, 0.2, 1.4, k.m('#fff', 0.45, 0, 0, k.stripes(C.red, '#ffffff', 4, false)), 0.8, 0.55, -0.35);
    for (const [x, y, r] of [[0.85, 1.4, 0.22], [1.05, 1.62, 0.17], [0.7, 1.68, 0.14]] as Array<[number, number, number]>) k.sph(g, r, k.m('#f2f4f8', 0.8), x, y, -0.35);
    for (const x of [-0.7, -0.1, 0.5]) k.rbox(g, 0.35, 0.3, 0.05, k.m('#ffe39a', 0.3, 0, 0.5), x, -0.45, 0.6, 0.04);
    return { el: 0.3 };
  },
  biz_franchise: (g, k) => {
    k.sph(g, 1, k.m('#2f86ff', 0.3), 0, 0, 0);
    const land = k.m(C.lime, 0.55);
    for (const [x, y, z, s] of [[0.45, 0.45, 0.65, 0.42], [-0.55, 0.1, 0.72, 0.36], [0.1, -0.55, 0.75, 0.33], [0.75, -0.2, 0.45, 0.28], [-0.2, 0.75, 0.45, 0.25]] as Array<[number, number, number, number]>) {
      const b = k.sph(g, s, land, x, y, z);
      b.scale.set(1, 0.85, 0.5);
      b.lookAt(x * 3, y * 3, z * 3);
    }
    const ring = k.tor(g, 1.42, 0.07, k.m(C.gold, 0.25, 0.6), 0, 0, 0);
    ring.rotation.set(1.25, 0.25, 0);
    k.ext(g, starShape(5, 0.24, 0.11), 0.06, k.m(C.yellow, 0.3, 0.2, 0.2), 1.18, 0.55, 0.35);
    return { el: 0.25 };
  },
  // ---------------- kitchens
  k_classic: (g, k) => { burgerStack(g, k, 1.4, 0, -0.7, 0); return { el: 0.35 }; },
  k_diner: (g, k) => {
    k.cyl(g, 0.62, 0.42, 1.5, k.m('#ff9cc0', 0.35), 0, -0.2, 0);
    k.cyl(g, 0.66, 0.66, 0.12, k.m('#fff', 0.45), 0, 0.55, 0);
    for (const [x, y, z, r] of [[0, 0.72, 0, 0.5], [0.25, 0.85, 0.15, 0.32], [-0.25, 0.85, 0.1, 0.3], [0, 1.08, 0, 0.3]] as Array<[number, number, number, number]>) k.sph(g, r, k.m('#fffaf2', 0.7), x, y, z);
    k.sph(g, 0.18, k.m(C.red, 0.2), 0.05, 1.42, 0.05);
    const st = k.cyl(g, 0.06, 0.06, 1.5, k.m('#fff', 0.4, 0, 0, k.stripes(C.red, '#fff', 6)), -0.35, 1.2, -0.1);
    st.rotation.z = 0.45;
    k.cyl(g, 0.5, 0.42, 0.12, k.m(C.teal, 0.35), 0, -1.0, 0);
    return { el: 0.25 };
  },
  k_premium: (g, k) => {
    k.cyl(g, 1.25, 1.1, 0.14, k.m('#ffffff', 0.35), 0, -0.6, 0, 48);
    k.tor(g, 1.18, 0.05, k.m(C.gold, 0.25, 0.6), 0, -0.53, 0).rotation.x = Math.PI / 2;
    k.hemi(g, 1.0, k.m('#dfe6ef', 0.16, 0.85), 0, -0.53, 0);
    k.sph(g, 0.16, k.m(C.gold, 0.2, 0.7), 0, 0.55, 0);
    k.cyl(g, 0.06, 0.08, 0.12, k.m(C.gold, 0.2, 0.7), 0, 0.44, 0);
    return { el: 0.3 };
  },
  k_factory: (g, k) => {
    const a = k.ext(g, gearShape(9, 1, 0.8, 0.32), 0.3, k.m(C.yellow, 0.35, 0.15), -0.25, 0.15, 0);
    a.rotation.z = 0.1;
    k.ext(g, gearShape(7, 0.62, 0.48, 0.2), 0.26, k.m('#4f6fa8', 0.35, 0.2), 0.95, -0.6, -0.15);
    return { az: 0.3, el: 0.25 };
  },
  k_future: (g, k) => {
    const r = new THREE.Group();
    k.cyl(r, 0.45, 0.45, 1.3, k.m('#f4f7ff', 0.3), 0, 0, 0);
    k.cone(r, 0.45, 0.7, k.m(C.magenta, 0.3), 0, 1.0, 0);
    k.sph(r, 0.45, k.m('#f4f7ff', 0.3), 0, -0.65, 0).scale.set(1, 0.4, 1);
    k.cyl(r, 0.2, 0.2, 0.05, k.m(C.cyan, 0.1, 0.2, 0.5), 0, 0.25, 0.44).rotation.x = Math.PI / 2;
    k.tor(r, 0.21, 0.05, k.m(C.steelDark, 0.3, 0.5), 0, 0.25, 0.45);
    for (let i = 0; i < 3; i++) {
      const f = k.ext(r, polyShape([[0, 0.5], [0.45, -0.1], [0.45, -0.35], [0, -0.1]]), 0.08, k.m(C.magenta, 0.35), 0, 0, 0, 0.03);
      const a = (i / 3) * Math.PI * 2 + 0.4;
      f.position.set(Math.sin(a) * 0.55, -0.5, Math.cos(a) * 0.55);
      f.rotation.y = a - Math.PI / 2;
    }
    const fl = k.cone(r, 0.3, 0.7, k.m(C.orange, 0.5, 0, 0.6), 0, -1.15, 0);
    fl.rotation.x = Math.PI;
    r.rotation.z = -0.5;
    g.add(r);
    return { el: 0.25 };
  },
  k_endless: (g, k) => {
    const a = k.tor(g, 0.62, 0.2, k.m(C.purple, 0.3), -0.6, 0, 0);
    a.scale.set(1, 0.85, 1);
    const b = k.tor(g, 0.62, 0.2, k.m(C.magenta, 0.3), 0.6, 0, 0);
    b.scale.set(1, 0.85, 1);
    return { az: 0.15, el: 0.15 };
  },
  // ---------------- stations
  st_grill: (g, k) => { grillBase(g, k, '#4a4f5c'); flame(g, k, -0.5, 0.55, 0.5, 0.6); flame(g, k, 0.45, 0.6, 0.45, 0.7); return { el: 0.45 }; },
  st_hotgrill: (g, k) => { grillBase(g, k, '#b8322a'); flame(g, k, -0.55, 0.7, 0.4, 0.9, true); flame(g, k, 0.1, 0.85, 0.45, 1.1, true); flame(g, k, 0.65, 0.7, 0.4, 0.85, true); return { el: 0.4 }; },
  st_doubleGrill: (g, k) => {
    grillBase(g, k, '#4a4f5c');
    k.food(g, 'pattyCooked', 0.12, '#7a3f1e', -0.45, 0);
    k.food(g, 'pattyCooked', 0.12, '#7a3f1e', 0.5, 0.05);
    return { el: 0.5, badge: { text: 'x2', bg: '#ff7a1a' } };
  },
  st_sauce: (g, k) => {
    const b = new THREE.Group();
    k.cyl(b, 0.55, 0.6, 1.5, k.m(C.red, 0.25), 0, 0, 0);
    k.sph(b, 0.55, k.m(C.red, 0.25), 0, 0.75, 0).scale.set(1, 0.6, 1);
    k.cyl(b, 0.28, 0.32, 0.35, k.m('#fff', 0.35), 0, 1.15, 0);
    k.cone(b, 0.12, 0.4, k.m('#fff', 0.35), 0, 1.5, 0);
    k.cyl(b, 0.57, 0.57, 0.5, k.m('#fff', 0.4), 0, -0.1, 0);
    b.rotation.z = -0.15;
    g.add(b);
    return { el: 0.2 };
  },
  st_cheese: (g, k) => {
    const w = k.ext(g, polyShape([[-1, -0.55], [1, -0.55], [0.15, 0.75]]), 0.62, k.m(C.yellow, 0.38), 0, 0, 0, 0.1);
    w.rotation.x = -Math.PI / 2;
    const hole = k.m('#e6a416', 0.6);
    for (const [x, z, r] of [[-0.3, 0.1, 0.17], [0.35, -0.1, 0.12], [0.05, 0.45, 0.1]] as Array<[number, number, number]>) k.cyl(g, r, r, 0.04, hole, x, 0.4, z, 20);
    for (const [x, y, r] of [[-0.45, -0.05, 0.13], [0.3, 0.1, 0.1]] as Array<[number, number, number]>) {
      const h = k.cyl(g, r, r, 0.04, hole, x, y, 0.58, 20);
      h.rotation.x = Math.PI / 2;
    }
    k.sph(g, 0.12, k.m(C.yellow, 0.3), 0.62, -0.42, 0.55).scale.set(1, 1.6, 1);
    flame(g, k, -0.1, -0.85, 0.5, 0.55);
    return { el: 0.42 };
  },
  st_dispenser: (g, k) => {
    const h = k.cyl(g, 1.0, 0.45, 1.0, k.m(C.blue, 0.35), 0, 0.5, 0, 4);
    h.rotation.y = Math.PI / 4;
    k.rbox(g, 0.5, 0.35, 0.5, k.m(C.blueDark, 0.35), 0, -0.1, 0, 0.06);
    k.food(g, 'tomato', -0.9, '#ef3b2c', 0, 0);
    return { el: 0.35 };
  },
  st_megaDispenser: (g, k) => {
    const h = k.cyl(g, 1.5, 0.7, 1.0, k.m(C.purple, 0.35), 0, 0.5, 0, 4);
    h.rotation.y = Math.PI / 4;
    k.rbox(g, 1.2, 0.3, 0.5, k.m('#5a34c0', 0.35), 0, -0.1, 0, 0.06);
    k.food(g, 'tomato', -0.95, '#ef3b2c', -0.6, 0.1);
    k.food(g, 'cheese', -0.85, '#ffc72a', 0.05, 0.2);
    k.food(g, 'lettuce', -0.95, '#5bc236', 0.65, 0.05);
    return { el: 0.35 };
  },
  st_toaster: (g, k) => {
    k.rbox(g, 1.7, 1.1, 1.0, k.m('#e7ecf3', 0.18, 0.55), 0, -0.3, 0, 0.3);
    for (const x of [-0.35, 0.35]) k.rbox(g, 0.5, 0.75, 0.22, k.m('#e3a24f', 0.7), x, 0.35, 0, 0.12);
    k.rbox(g, 0.12, 0.3, 0.12, k.m(C.red, 0.4), 0.92, -0.2, 0, 0.04);
    return { el: 0.3 };
  },
  st_slicer: (g, k) => {
    k.rbox(g, 1.6, 1.2, 1.0, k.m(C.green, 0.4), 0, 0, -0.2, 0.18);
    const blade = k.ext(g, gearShape(16, 0.75, 0.66, 0.15), 0.06, k.m('#e8edf4', 0.15, 0.8), 0, 0.05, 0.38, 0.02);
    blade.rotation.z = 0.2;
    k.cyl(g, 0.16, 0.16, 0.14, k.m(C.dark, 0.4), 0, 0.05, 0.42).rotation.x = Math.PI / 2;
    k.food(g, 'tomato', -0.95, '#ef3b2c', 0.0, 0.55);
    return { az: 0.3, el: 0.25 };
  },
  st_recipeDispenser: (g, k) => {
    k.rbox(g, 1.8, 0.9, 1.1, k.m(C.teal, 0.35), 0, -0.4, 0, 0.16);
    k.rbox(g, 1.2, 0.08, 0.3, k.m(C.dark, 0.4), 0, 0.06, 0.1, 0.03);
    const paperTex = k.canvasTex('paper', 128, (c, s) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, s, s);
      c.fillStyle = '#ff6a3d'; c.fillRect(s * 0.15, s * 0.14, s * 0.7, s * 0.1);
      c.fillStyle = '#c9d1dc';
      for (let i = 0; i < 4; i++) c.fillRect(s * 0.15, s * (0.36 + i * 0.14), s * (0.7 - (i % 2) * 0.2), s * 0.06);
    });
    const p = k.rbox(g, 1.0, 1.1, 0.05, [k.m('#fff', 0.6), k.m('#fff', 0.6), k.m('#fff', 0.6), k.m('#fff', 0.6), k.m('#fff', 0.6, 0, 0, paperTex), k.m('#fff', 0.6)], 0, 0.55, 0.1, 0.02);
    p.rotation.x = -0.15;
    return { el: 0.25 };
  },
  // ---------------- hazards
  hz_knife: (g, k) => {
    const blade = polyShape([[-0.1, -0.28], [1.6, -0.28], [1.95, 0.05], [1.75, 0.3], [-0.1, 0.3]]);
    k.ext(g, blade, 0.06, k.m('#e9eef5', 0.12, 0.85), 0.75, 0, 0, 0.02);
    k.rbox(g, 1.1, 0.42, 0.26, k.m('#3a2a22', 0.5), -0.75, -0.02, 0, 0.12);
    for (const x of [-1.0, -0.55]) k.cyl(g, 0.06, 0.06, 0.3, k.m(C.steel, 0.3, 0.6), x, -0.02, 0).rotation.x = Math.PI / 2;
    g.rotation.z = 0.55;
    return { az: 0.15, el: 0.2 };
  },
  hz_spoiled: (g, k) => {
    const m1 = k.m('#8fb04a', 0.75), m2 = k.m('#6d8f3a', 0.8);
    k.sph(g, 0.8, m1, 0, -0.15, 0).scale.set(1.25, 0.7, 1.1);
    k.sph(g, 0.45, m2, 0.45, 0.15, 0.2);
    k.sph(g, 0.4, m1, -0.4, 0.12, 0.25);
    for (const [x, y, z] of [[0.2, 0.25, 0.65], [-0.5, -0.1, 0.75], [0.7, -0.2, 0.6]] as Array<[number, number, number]>) k.sph(g, 0.1, k.m('#4a5e2a', 0.9), x, y, z);
    for (const [x, y] of [[-0.6, 1.0], [0.6, 1.25]] as Array<[number, number]>) {
      k.sph(g, 0.1, k.m(C.dark, 0.5), x, y, 0.3);
      for (const s of [-1, 1]) { const w = k.sph(g, 0.1, k.m('#dfefff', 0.3), x + s * 0.12, y + 0.1, 0.3); w.scale.set(1.2, 0.5, 0.6); }
    }
    return { el: 0.35 };
  },
  hz_hotplate: (g, k) => {
    k.cyl(g, 1.2, 1.25, 0.25, k.m('#3a3d46', 0.5, 0.3), 0, 0, 0, 48);
    for (const [r, e] of [[0.95, 0.7], [0.62, 0.9], [0.3, 1.0]] as Array<[number, number]>) k.tor(g, r, 0.07, k.m('#ff4a1a', 0.5, 0, e), 0, 0.14, 0).rotation.x = Math.PI / 2;
    for (const x of [-0.45, 0, 0.45]) {
      const w = k.ext(g, polyShape([[0, 0], [0.12, 0.25], [0, 0.5], [0.12, 0.75], [0.04, 0.78], [-0.08, 0.5], [0.04, 0.25], [-0.08, 0.03]]), 0.05, k.m(C.orange, 0.5, 0, 0.5), x, 0.75, 0, 0.02);
      w.scale.setScalar(1.1);
    }
    return { el: 0.45 };
  },
  hz_press: (g, k) => {
    k.rbox(g, 1.9, 0.6, 1.1, k.m('#fff', 0.45, 0, 0, k.stripes('#ffc21a', '#2a2a2e', 7)), 0, 0.85, 0, 0.1);
    k.cyl(g, 0.22, 0.22, 0.9, k.m(C.steel, 0.2, 0.7), 0, 0.15, 0);
    k.rbox(g, 1.6, 0.3, 1.0, k.m(C.red, 0.4), 0, -0.4, 0, 0.08);
    k.rbox(g, 2.0, 0.12, 1.2, k.m('#5a6070', 0.5), 0, -0.85, 0, 0.04);
    return { el: 0.25 };
  },
  hz_spatula: (g, k) => {
    const head = k.rbox(g, 1.0, 1.1, 0.1, k.m(C.red, 0.35), 0.0, 0.55, 0, 0.05);
    for (const x of [-0.25, 0, 0.25]) k.rbox(head, 0.1, 0.65, 0.14, k.m('#7a1a14', 0.5), x, 0.05, 0, 0.04);
    k.rbox(g, 0.22, 0.4, 0.12, k.m(C.red, 0.35), 0, -0.15, 0, 0.05);
    k.cyl(g, 0.11, 0.11, 1.2, k.m(C.dark, 0.45), 0, -0.9, 0);
    g.rotation.z = -0.6;
    return { az: 0.2, el: 0.15 };
  },
  hz_hands: (g, k) => {
    const glove = new THREE.Shape();
    glove.moveTo(-0.55, -1);
    glove.lineTo(-0.55, 0.3);
    glove.quadraticCurveTo(-0.55, 0.55, -0.4, 0.55);
    glove.lineTo(-0.4, 0.95); glove.quadraticCurveTo(-0.4, 1.12, -0.24, 1.12); glove.quadraticCurveTo(-0.1, 1.12, -0.1, 0.95);
    glove.lineTo(-0.1, 1.05); glove.quadraticCurveTo(-0.1, 1.22, 0.06, 1.22); glove.quadraticCurveTo(0.2, 1.22, 0.2, 1.05);
    glove.lineTo(0.2, 0.98); glove.quadraticCurveTo(0.2, 1.14, 0.36, 1.14); glove.quadraticCurveTo(0.5, 1.14, 0.5, 0.98);
    glove.lineTo(0.5, 0.2);
    glove.lineTo(0.78, 0.45); glove.quadraticCurveTo(0.95, 0.55, 1.02, 0.4); glove.quadraticCurveTo(1.05, 0.28, 0.92, 0.15);
    glove.lineTo(0.5, -0.4);
    glove.lineTo(0.5, -1);
    glove.closePath();
    k.ext(g, glove, 0.3, k.m(C.yellow, 0.45), 0, 0, 0, 0.12);
    k.rbox(g, 1.25, 0.35, 0.5, k.m(C.orange, 0.45), -0.02, -0.95, 0, 0.12);
    g.rotation.z = 0.15;
    return { az: 0.25, el: 0.15 };
  },
  hz_flambe: (g, k) => {
    k.tor(g, 0.8, 0.14, k.m('#c87a3a', 0.25, 0.7), 0, -0.9, 0).rotation.x = Math.PI / 2;
    k.tor(g, 0.55, 0.07, k.m('#3a7bff', 0.4, 0, 0.8), 0, -0.82, 0).rotation.x = Math.PI / 2;
    k.ext(g, flameShape(1.3, 1.9), 0.2, k.m(C.orange, 0.5, 0, 0.45), 0, 0.2, 0);
    k.ext(g, flameShape(0.85, 1.2), 0.2, k.m(C.yellow, 0.5, 0, 0.5), 0, -0.1, 0.18);
    k.ext(g, flameShape(0.4, 0.55), 0.2, k.m('#5aa0ff', 0.5, 0, 0.6), 0, -0.45, 0.32);
    return { az: 0.2, el: 0.2 };
  },
  hz_claw: (g, k) => {
    k.rbox(g, 2.2, 0.28, 0.5, k.m('#fff', 0.45, 0, 0, k.stripes('#ffc21a', '#2a2a2e', 8)), 0, 1.0, 0, 0.06);
    k.rbox(g, 0.5, 0.35, 0.6, k.m(C.dark, 0.4), 0, 0.7, 0, 0.08);
    k.cyl(g, 0.12, 0.12, 0.8, k.m(C.orange, 0.35), 0, 0.15, 0);
    k.sph(g, 0.3, k.m(C.orange, 0.35), 0, -0.3, 0);
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Group();
      k.rbox(f, 0.14, 0.6, 0.14, k.m(C.steelDark, 0.3, 0.6), 0, -0.3, 0, 0.05);
      k.rbox(f, 0.14, 0.35, 0.14, k.m(C.steelDark, 0.3, 0.6), 0.12, -0.68, 0, 0.05).rotation.z = 0.6;
      const a = (i / 3) * Math.PI * 2;
      f.position.set(Math.sin(a) * 0.22, -0.35, Math.cos(a) * 0.22);
      f.rotation.y = a + Math.PI / 2;
      f.rotateZ(-0.45);
      g.add(f);
    }
    k.tor(g, 0.55, 0.06, k.m(C.red, 0.4, 0, 0.6), 0, -1.35, 0).rotation.x = Math.PI / 2;
    return { el: 0.3 };
  },
  hz_laser: (g, k) => {
    for (const x of [-1.05, 1.05]) {
      k.cyl(g, 0.16, 0.2, 1.8, k.m('#e2e8f0', 0.15, 0.85), x, 0, 0);
      k.sph(g, 0.2, k.m(C.magenta, 0.3, 0, 0.9), x, 0.35, 0);
      k.cyl(g, 0.3, 0.3, 0.12, k.m(C.dark, 0.4), x, -0.92, 0);
    }
    const beam = k.cyl(g, 0.07, 0.07, 2.1, k.m(C.magenta, 0.2, 0, 1.4), 0, 0.35, 0);
    beam.rotation.z = Math.PI / 2;
    const glow = k.cyl(g, 0.15, 0.15, 2.1, k.m('#ff9cf0', 0.4, 0, 0.6), 0, 0.35, -0.02);
    glow.rotation.z = Math.PI / 2;
    glow.scale.set(1, 1, 0.3);
    return { el: 0.2 };
  },
  // ---------------- tips / misc
  gate: (g, k) => {
    for (const x of [-1, 1]) k.rbox(g, 0.24, 1.8, 0.3, k.m(C.green, 0.35), x, 0, 0, 0.08);
    k.rbox(g, 2.3, 0.5, 0.32, k.m(C.green, 0.35), 0, 0.9, 0, 0.12);
    k.rbox(g, 0.5, 0.14, 0.1, k.m('#fff', 0.4), 0, 0.92, 0.18, 0.05);
    k.rbox(g, 0.14, 0.5, 0.1, k.m('#fff', 0.4), 0, 0.92, 0.18, 0.05);
    return { el: 0.2 };
  },
  fork: (g, k) => {
    const a = k.ext(g, arrowUpShape(0.8, 1.4), 0.2, k.m(C.blue, 0.35), -0.55, 0.1, 0);
    a.rotation.z = 0.5;
    const b = k.ext(g, arrowUpShape(0.8, 1.4), 0.2, k.m(C.orange, 0.35), 0.55, 0.1, 0);
    b.rotation.z = -0.5;
    return { az: 0.15, el: 0.2 };
  },
  star: (g, k) => { k.ext(g, starShape(5, 1, 0.5), 0.3, k.m(C.gold, 0.25, 0.35)); g.rotation.y = -0.3; return { az: 0.1, el: 0.15 }; },
  crown: (g, k) => {
    k.cyl(g, 1, 1, 0.5, k.m(C.gold, 0.22, 0.6), 0, -0.4, 0, 40);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const x = Math.sin(a) * 0.9, z = Math.cos(a) * 0.9;
      k.cone(g, 0.3, 0.8, k.m(C.gold, 0.22, 0.6), x, 0.2, z, 20);
      k.sph(g, 0.12, k.m(C.gold, 0.22, 0.6), x, 0.62, z);
    }
    for (const a of [0, 0.75, -0.75]) k.sph(g, 0.14, k.m(a ? C.blue : C.red, 0.15, 0.1), Math.sin(a) * 1.0, -0.4, Math.cos(a) * 1.0);
    return { el: 0.3 };
  },
  lock: (g, k) => {
    k.rbox(g, 1.5, 1.2, 0.6, k.m(C.gold, 0.25, 0.5), 0, -0.35, 0, 0.18);
    k.tor(g, 0.5, 0.13, k.m(C.steel, 0.2, 0.75), 0, 0.3, 0, Math.PI);
    for (const x of [-0.5, 0.5]) k.cyl(g, 0.13, 0.13, 0.3, k.m(C.steel, 0.2, 0.75), x, 0.18, 0);
    k.cyl(g, 0.14, 0.14, 0.1, k.m('#7a5a10', 0.5), 0, -0.25, 0.31).rotation.x = Math.PI / 2;
    k.rbox(g, 0.1, 0.3, 0.1, k.m('#7a5a10', 0.5), 0, -0.45, 0.31, 0.03);
    return { az: 0.3, el: 0.15 };
  },
  clock: (g, k) => {
    const body = k.cyl(g, 1, 1, 0.35, [k.m(C.red, 0.35), k.m('#fff', 0.4), k.m('#fff', 0.4)], 0, 0, 0, 48);
    body.rotation.x = Math.PI / 2;
    const h1 = k.rbox(g, 0.12, 0.6, 0.08, k.m(C.dark, 0.4), 0, 0.25, 0.22, 0.04);
    h1.geometry.translate(0, 0, 0);
    const h2 = k.rbox(g, 0.1, 0.5, 0.08, k.m(C.dark, 0.4), 0.2, -0.12, 0.24, 0.04);
    h2.rotation.z = 2.2;
    k.sph(g, 0.09, k.m(C.red, 0.3), 0, 0, 0.27);
    for (const x of [-0.6, 0.6]) k.sph(g, 0.26, k.m(C.red, 0.35), x, 0.88, -0.05);
    return { az: 0.25, el: 0.15 };
  },
  // ---------------- menu
  ui_empire: (g, k) => {
    k.rbox(g, 3.0, 0.14, 1.6, k.m('#7ed957', 0.6), 0, -0.98, 0, 0.06);
    const bld: Array<[number, number, number, string]> = [[-0.9, 1.3, 0.75, C.orange], [0.05, 2.0, 0.85, C.blue], [0.95, 1.0, 0.75, C.red]];
    for (const [x, h, w, c] of bld) {
      k.rbox(g, w, h, 0.8, k.m(c, 0.4), x, -0.9 + h / 2, 0, 0.08);
      for (let r = 0; r < Math.floor(h / 0.42); r++) for (const dx of [-0.17, 0.17]) k.rbox(g, 0.18, 0.2, 0.04, k.m('#fff4c4', 0.3, 0, 0.4), x + dx, -0.6 + r * 0.42, 0.41, 0.03);
    }
    return { el: 0.25 };
  },
  ui_levels: (g, k) => {
    const cols = ['#7fd35a', '#ffe08a', '#7fd35a'];
    cols.forEach((c, i) => {
      const p = k.rbox(g, 0.8, 1.7, 0.06, k.m(c, 0.6), -0.78 + i * 0.78, 0, 0, 0.03);
      p.rotation.y = i % 2 ? -0.35 : 0.35;
    });
    const path = k.tor(g, 0.6, 0.06, k.m(C.blue, 0.5), 0, -0.2, 0.2, Math.PI * 1.2);
    path.rotation.z = 0.3;
    const pin = new THREE.Group();
    k.sph(pin, 0.35, k.m(C.red, 0.3), 0, 0.35, 0);
    const c = k.cone(pin, 0.3, 0.6, k.m(C.red, 0.3), 0, -0.05, 0);
    c.rotation.x = Math.PI;
    k.sph(pin, 0.13, k.m('#fff', 0.3), 0, 0.4, 0.27);
    pin.position.set(0.35, 0.45, 0.35);
    g.add(pin);
    return { el: 0.2 };
  },
  ui_settings: (g, k) => { k.ext(g, gearShape(8, 1, 0.78, 0.34), 0.34, k.m('#8fa3bf', 0.35, 0.35)); g.rotation.y = -0.35; return { az: 0.1, el: 0.2 }; },
};

/** Station / hazard / misc id → icon name (unlock popups, tips). */
export const UI_ICON_FOR: Record<string, string> = {
  grill: 'st_grill', hotgrill: 'st_hotgrill', doubleGrill: 'st_doubleGrill', sauce: 'st_sauce', cheese: 'st_cheese',
  dispenser: 'st_dispenser', megaDispenser: 'st_megaDispenser', toaster: 'st_toaster', slicer: 'st_slicer', recipeDispenser: 'st_recipeDispenser',
  knife: 'hz_knife', spoiled: 'hz_spoiled', hotplate: 'hz_hotplate', press: 'hz_press', spatula: 'hz_spatula', hands: 'hz_hands',
  flambe: 'hz_flambe', claw: 'hz_claw', laser: 'hz_laser', gate: 'gate', fork: 'fork',
};

export class UiIcons {
  private cache = new Map<string, string>();
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  private kit: Kit;
  private foodMat: THREE.Material | null = null;
  private queue: string[] = [];
  private warming = false;
  private cv = document.createElement('canvas');
  private out = document.createElement('canvas');
  private sil = document.createElement('canvas');
  private sticker = document.createElement('canvas');

  constructor(private renderer: THREE.WebGLRenderer, opts: UiIconsOpts = {}) {
    this.scene.environment = opts.environment ?? null;
    this.scene.environmentIntensity = 0.85;
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#ffd9b0', 1.5));
    const key = new THREE.DirectionalLight('#ffffff', 2.3);
    key.position.set(-2.5, 5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight('#d6ecff', 1.3);
    rim.position.set(4, 2, -3);
    this.scene.add(rim);
    if (opts.food) this.foodMat = opts.food.material.clone();
    this.kit = new Kit(opts.food, this.foodMat);
  }

  /** While true (gameplay running), idle warm-up waits: every icon render is a GPU readback (sync stall). */
  busy: () => boolean = () => false;

  has(name: string): boolean { return this.extra.has(name) || name in BUILDERS; }

  /** Runtime icons (e.g. built from a loaded GLB) override the procedural builders of the same name. */
  private extra = new Map<string, Builder>();
  /** Bumps whenever define() replaces an icon (UI re-renders its cached markup). */
  version = 0;

  /**
   * Registers / replaces an icon at runtime. `build` adds meshes to the icon group (shared geometry is fine:
   * only Kit-made resources are disposed after a render). Drops the cached renders of that name.
   */
  define(name: string, build: (g: THREE.Group) => BuildResult | void): void {
    this.extra.set(name, (g) => build(g));
    for (const k of [...this.cache.keys()]) if (k.startsWith(`${name}@`)) this.cache.delete(k);
    this.version++;
  }

  /** True if get(name, size) would be served from the cache (no render). */
  ready(name: string, size = 192): boolean { return this.cache.has(`${name}@${UiIcons.bucket(size)}`); }

  /** Requests up to 192 px share one 192 px render (CSS scales it down), larger ones (288) get their own. */
  private static bucket(size: number): number { return size <= 192 ? 192 : size; }

  /** PNG data URL of the icon ('' if unknown or rendering failed). Rendered on first use, then cached. */
  get(name: string, size = 192): string {
    size = UiIcons.bucket(size);
    const key = `${name}@${size}`;
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    let url = '';
    const b = this.extra.get(name) ?? BUILDERS[name];
    if (b) {
      try { url = this.render(b, size); } catch (e) { console.warn('UiIcons', name, e); }
    }
    this.cache.set(key, url);
    return url;
  }

  /** Pre-renders icons a few at a time while the browser is idle (no frame hitches later).
   *  `first` puts them at the front of the queue (icons the current level is about to show). */
  warm(names: string[], size = 192, first = false): void {
    size = UiIcons.bucket(size);
    const todo = names.filter((n) => !this.cache.has(`${n}@${size}`));
    if (first) { this.queue.unshift(...todo); this.front += todo.length; } else this.queue.push(...todo);
    if (this.warming) return;
    this.warming = true;
    // One icon per step, fully asynchronous: the GPU readback goes through a pixel buffer + fence (no pipeline stall
    // on the main thread) and the PNG is encoded off-thread (toBlob -> blob: URL). The old warm-up did a synchronous
    // readPixels + toDataURL per icon every ~60 ms for the first seconds after boot (15-65 ms tasks, the ready-screen
    // hitches). A sync get() of the same icon meanwhile simply renders it once more.
    const step = async (): Promise<void> => {
      // during gameplay only this level's tip icons (`first`), one per 150 ms: the async path has no GPU stall, and
      // a tip shown mid-run would otherwise render its icon synchronously (readback + encode in a game frame)
      const busy = this.busy();
      if (busy && this.front <= 0) { setTimeout(() => void step(), 250); return; }
      const name = this.queue.shift();
      if (this.front > 0) this.front--;
      if (name !== undefined && !this.cache.has(`${name}@${size}`)) {
        const b = this.extra.get(name) ?? BUILDERS[name];
        let url = '';
        if (b) { try { url = await this.renderAsync(b, size); } catch (e) { console.warn('UiIcons', name, e); } }
        // a define() during the await replaced the builder: drop this render (the new one is queued by its caller)
        if (b === (this.extra.get(name) ?? BUILDERS[name]) && !this.cache.has(`${name}@${size}`)) this.cache.set(`${name}@${size}`, url);
      }
      if (this.queue.length) setTimeout(() => void step(), busy ? 150 : 16);
      else this.warming = false;
    };
    setTimeout(() => void step(), 30);
  }

  /** Icons queued with `first` (the current level's tip icons) not rendered yet. */
  private front = 0;

  /** Renders the queued `first` icons synchronously now (boot, behind the loading screen: a run started at once would
   *  otherwise render its tip icons mid-run, each a GPU readback + PNG encode, the in-run hitches seen at boot). */
  renderFront(size = 192): void {
    while (this.front > 0 && this.queue.length) { this.front--; this.get(this.queue.shift()!, size); }
    this.front = 0;
  }

  private render(build: Builder, size: number): string {
    const { rt, opt } = this.draw(build, size);
    const px = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    rt.dispose();
    return this.finish(px, size, opt).toDataURL('image/png');
  }

  private async renderAsync(build: Builder, size: number): Promise<string> {
    const { rt, opt } = this.draw(build, size);
    const px = new Uint8Array(size * size * 4);
    try { await this.renderer.readRenderTargetPixelsAsync(rt, 0, 0, size, size, px); } finally { rt.dispose(); }
    const out = this.finish(px, size, opt);
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/png'));
    return blob ? URL.createObjectURL(blob) : '';
  }

  /** Renders the icon scene into a fresh MSAA target (left for the caller to read back and dispose). */
  private draw(build: Builder, size: number): { rt: THREE.WebGLRenderTarget; opt: BuildResult } {
    const r = this.renderer;
    const g = new THREE.Group();
    const opt = build(g, this.kit) ?? {};
    this.scene.add(g);
    g.updateMatrixWorld(true);
    // tight fit: exact world bounds, then the 8 corners projected into the camera basis
    const box = new THREE.Box3().setFromObject(g);
    const center = box.getCenter(new THREE.Vector3());
    const az = opt.az ?? 0.42, el = opt.el ?? 0.32;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const fwd = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd);
    const t = Math.tan(THREE.MathUtils.degToRad(this.cam.fov) / 2) / (opt.pad ?? 1.02);
    const v = new THREE.Vector3();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const cs: number[] = [];
    // project the real vertices (round shapes fit far tighter than their box corners)
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const pos = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
      if (!pos) return;
      const stride = Math.max(1, Math.floor(pos.count / 4000));
      for (let i = 0; i < pos.count; i += stride) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(center);
        const x = v.dot(right), y = v.dot(up), z = v.dot(dir);
        cs.push(x, y, z);
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    });
    // re-center on the projected bounds, then the closest distance at which every corner fits
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    center.addScaledVector(right, cx).addScaledVector(up, cy);
    let dist = 0;
    for (let i = 0; i < cs.length; i += 3) dist = Math.max(dist, cs[i + 2] + Math.abs(cs[i] - cx) / t, cs[i + 2] + Math.abs(cs[i + 1] - cy) / t);
    this.cam.position.copy(center).addScaledVector(dir, dist);
    this.cam.near = Math.max(0.01, dist * 0.1);
    this.cam.far = dist * 4;
    this.cam.up.set(0, 1, 0);
    this.cam.lookAt(center);
    this.cam.updateProjectionMatrix();

    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const prevTarget = r.getRenderTarget();
    const prevColor = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(rt);
    r.clear();
    r.render(this.scene, this.cam);
    r.setRenderTarget(prevTarget);
    r.setClearColor(prevColor, prevAlpha);
    this.scene.remove(g);
    this.kit.dispose();
    return { rt, opt };
  }

  /** Read-back pixels -> the finished sticker icon (shared canvas `out`, valid until the next icon). */
  private finish(px: Uint8Array, size: number, opt: BuildResult): HTMLCanvasElement {

    // flip + un-premultiply the MSAA edge pixels (clean, fringe-free anti-aliasing)
    const cv = this.cv;
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4;
      const dst = y * size * 4;
      for (let x = 0; x < size * 4; x += 4) {
        const a = px[src + x + 3];
        if (a === 0) continue;
        const k = a < 255 ? 255 / a : 1;
        d[dst + x] = Math.min(255, px[src + x] * k);
        d[dst + x + 1] = Math.min(255, px[src + x + 1] * k);
        d[dst + x + 2] = Math.min(255, px[src + x + 2] * k);
        d[dst + x + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);

    // sticker finish: thin warm outline + soft drop shadow, icon scaled to leave room
    const out = this.out;
    out.width = out.height = size;
    const o = out.getContext('2d')!;
    o.clearRect(0, 0, size, size);
    const s = 0.9, off = (size * (1 - s)) / 2;
    const ow = Math.max(1, size * 0.012);
    // silhouette (for the outline) via source-in fill: works without canvas filters (Safari)
    const sil = this.sil;
    sil.width = sil.height = size;
    const sc = sil.getContext('2d')!;
    sc.clearRect(0, 0, size, size);
    sc.globalCompositeOperation = 'source-over';
    sc.drawImage(cv, 0, 0);
    sc.globalCompositeOperation = 'source-in';
    sc.fillStyle = '#4a2408';
    sc.fillRect(0, 0, size, size);
    sc.globalCompositeOperation = 'source-over';
    // sticker = outline ring + icon, composed on its own canvas, then drawn once with the drop shadow
    const st = this.sticker;
    st.width = st.height = size;
    const sx = st.getContext('2d')!;
    sx.clearRect(0, 0, size, size);
    sx.globalAlpha = 0.75;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      sx.drawImage(sil, off + Math.cos(a) * ow, off + Math.sin(a) * ow, size * s, size * s);
    }
    sx.globalAlpha = 1;
    sx.drawImage(cv, off, off, size * s, size * s);
    o.save();
    o.shadowColor = 'rgba(70, 35, 5, 0.3)';
    o.shadowBlur = size * 0.03;
    o.shadowOffsetY = size * 0.03;
    o.drawImage(st, 0, -size * 0.012);
    o.restore();
    if (opt.badge) {
      const bw = size * 0.44, bh = size * 0.26, bx = size - bw - size * 0.02, by = size - bh - size * 0.04;
      o.fillStyle = 'rgba(70,35,5,.35)';
      this.pill(o, bx, by + size * 0.02, bw, bh);
      o.fillStyle = opt.badge.bg;
      this.pill(o, bx, by, bw, bh);
      o.lineWidth = size * 0.018; o.strokeStyle = '#ffffff'; o.stroke();
      o.font = `900 ${bh * 0.78}px ${FONT}`;
      o.textAlign = 'center'; o.textBaseline = 'middle';
      o.fillStyle = '#ffffff';
      o.fillText(opt.badge.text, bx + bw / 2, by + bh / 2 + bh * 0.04);
    }
    return out;
  }

  private pill(o: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const r = h / 2;
    o.beginPath();
    o.moveTo(x + r, y); o.lineTo(x + w - r, y); o.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    o.lineTo(x + r, y + h); o.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5); o.closePath();
    o.fill();
  }

  /** Every icon name (dev contact sheet / warm-up). */
  static names(): string[] { return Object.keys(BUILDERS); }
}
