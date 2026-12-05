// Burger Plaza businesses: one view per business on its lot. Stage models come from biz_<zone>.glb (big) /
// mini.glb (minis) per CONTRACT (`<id>` root, `<id>_s1..sN` full replacements, `*_spin_*`, `*_bob_*`); until a
// file arrives, a procedural placeholder with the same growth language (stage 1 small, then awning / tables, an
// upper floor, a giant product icon on top). Empty lots show a translucent ghost of stage 1. A purchase plays the
// build moment: scaffold pop (0.3 s), then the stage rises with an easeOutBack squash and a bounce (0.6 s).
// Customers (≤ 3 per owned business) queue at `queue_<id>_<k>` as instanced rigid figures with idle bobs.

import * as THREE from 'three';
import { BUSINESSES, type BusinessId, type BusinessSpec } from '../../config/economy';
import type { LotSpec } from '../../config/plazaLayout';
import { TOWN } from '../../config/town';
import { merge, paint } from '../../render/geo';
import { mergeStatic } from './TownView';
import { addShadowProxy, type ProxyStats } from './ShadowProxy';

type Icon = 'burger' | 'cup' | 'cone' | 'donut' | 'pizza' | 'hotdog' | 'popcorn' | 'cake' | 'pretzel' | 'fries' | 'bowl' | 'taco'
  | 'churro' | 'globe' | 'apple' | 'lemon' | 'waffle' | 'robot' | 'cotton' | 'crown' | 'wheel' | 'bottle' | 'orange';

interface Look { body: string; roof: string; accent: string; icon: Icon; shape?: 'box' | 'tower' | 'glass' | 'round' }

/** Placeholder look per business: own colour scheme + giant product icon (CONTRACT: each reads by its icon). */
const LOOK: Record<BusinessId, Look> = {
  stand: { body: '#fff3e0', roof: '#e5322b', accent: '#ffc21f', icon: 'burger' },
  soda: { body: '#e53935', roof: '#ffffff', accent: '#2f8cff', icon: 'bottle' },
  hotdog: { body: '#ffd23f', roof: '#e53935', accent: '#ffffff', icon: 'hotdog' },
  truck: { body: '#ffffff', roof: '#2f8cff', accent: '#ef3b2c', icon: 'burger' },
  popcorn: { body: '#ffffff', roof: '#e53935', accent: '#ffd23f', icon: 'popcorn' },
  burgerJoint: { body: '#c8643c', roof: '#3a2a22', accent: '#ffc21f', icon: 'burger' },
  icecream: { body: '#fbe6f0', roof: '#ff8fb8', accent: '#7fd3ff', icon: 'cone' },
  coffee: { body: '#6d4c41', roof: '#fff3e0', accent: '#a1887f', icon: 'cup' },
  fastFood: { body: '#fff3e0', roof: '#e53935', accent: '#ffc21f', icon: 'fries' },
  shake: { body: '#ffd9ec', roof: '#7fdcd0', accent: '#ff6fa8', icon: 'cup' },
  cafe: { body: '#fff8dc', roof: '#ffb347', accent: '#5fc4a8', icon: 'cake' },
  donut: { body: '#fff0f5', roof: '#ff7eb6', accent: '#8d5a3b', icon: 'donut' },
  driveThru: { body: '#ffe7c2', roof: '#ff9800', accent: '#ef3b2c', icon: 'fries' },
  cotton: { body: '#ffffff', roof: '#ff9ed2', accent: '#9fd8ff', icon: 'cotton' },
  juice: { body: '#fff3d6', roof: '#ff9f1c', accent: '#6cc24a', icon: 'orange' },
  premiumHouse: { body: '#b5523b', roof: '#3a2a22', accent: '#c9a227', icon: 'burger' },
  pizza: { body: '#fff6e8', roof: '#2e8b57', accent: '#e53935', icon: 'pizza' },
  gelato: { body: '#e8fff6', roof: '#7fdcb0', accent: '#ff9ec4', icon: 'cone' },
  bakery: { body: '#ffe4ec', roof: '#c07090', accent: '#fff3e0', icon: 'cake' },
  pretzel: { body: '#fff3e0', roof: '#8d5a3b', accent: '#ffc21f', icon: 'pretzel' },
  fries: { body: '#ffffff', roof: '#e53935', accent: '#ffd23f', icon: 'fries' },
  factory: { body: '#8fa3b8', roof: '#5b6b7c', accent: '#ffc400', icon: 'burger', shape: 'box' },
  noodle: { body: '#c0392b', roof: '#2b2b2b', accent: '#ffd23f', icon: 'bowl' },
  smoothie: { body: '#f3fff0', roof: '#ff6f91', accent: '#7ed957', icon: 'cup' },
  taco: { body: '#f2c48d', roof: '#e85d3a', accent: '#3bb273', icon: 'taco' },
  churro: { body: '#fff3e0', roof: '#d2691e', accent: '#ffd23f', icon: 'churro' },
  franchise: { body: '#7fd3ff', roof: '#2a3a4a', accent: '#ffd23f', icon: 'globe', shape: 'tower' },
  bubbletea: { body: '#f6efff', roof: '#9b7bd4', accent: '#3a2a22', icon: 'cup' },
  skyLounge: { body: '#bfeaff', roof: '#ffffff', accent: '#1fb6ff', icon: 'crown', shape: 'glass' },
  roboVend: { body: '#e8eef6', roof: '#1fb6ff', accent: '#ff4fd8', icon: 'robot' },
  froyo: { body: '#ffffff', roof: '#9fe8ff', accent: '#ff9ec4', icon: 'cone' },
  waffle: { body: '#fff3d6', roof: '#c8843c', accent: '#8d5a3b', icon: 'waffle' },
  burgerPier: { body: '#e9d6b8', roof: '#2f6fd1', accent: '#ffffff', icon: 'wheel', shape: 'round' },
  candyApple: { body: '#ffffff', roof: '#e53935', accent: '#6cc24a', icon: 'apple' },
  lemonade: { body: '#fff9c4', roof: '#ffd23f', accent: '#43c35a', icon: 'lemon' },
  goldTower: { body: '#f3d27a', roof: '#c9a227', accent: '#ffffff', icon: 'burger', shape: 'tower' },
};

type G = THREE.BufferGeometry;
const P = (g: G, c: string) => paint(g, c);

/** Giant product icon, ≈ 1 unit tall, standing on y = 0, facing +z. */
function iconParts(icon: Icon, L: Look): G[] {
  const o: G[] = [];
  switch (icon) {
    case 'burger':
      o.push(P(new THREE.CylinderGeometry(0.5, 0.45, 0.18, 20).translate(0, 0.09, 0), '#e8a33d'));
      o.push(P(new THREE.CylinderGeometry(0.53, 0.53, 0.16, 20).translate(0, 0.26, 0), '#6d3a1a'));
      o.push(P(new THREE.BoxGeometry(0.95, 0.05, 0.95).rotateY(0.6).translate(0, 0.36, 0), '#ffc21f'));
      o.push(P(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 20).translate(0, 0.4, 0), '#5fc451'));
      o.push(P(new THREE.SphereGeometry(0.52, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1).translate(0, 0.42, 0), '#e8a33d'));
      break;
    case 'cup': case 'bottle':
      if (icon === 'bottle') {
        o.push(P(new THREE.CylinderGeometry(0.3, 0.3, 0.75, 16).translate(0, 0.375, 0), L.roof));
        o.push(P(new THREE.CylinderGeometry(0.12, 0.3, 0.25, 16).translate(0, 0.87, 0), L.roof));
        o.push(P(new THREE.CylinderGeometry(0.31, 0.31, 0.25, 16).translate(0, 0.45, 0), L.accent));
        o.push(P(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12).translate(0, 1.03, 0), '#ffffff'));
      } else {
        o.push(P(new THREE.CylinderGeometry(0.42, 0.3, 0.85, 18).translate(0, 0.425, 0), L.body === '#6d4c41' ? '#ffffff' : L.roof));
        o.push(P(new THREE.CylinderGeometry(0.43, 0.43, 0.22, 18).translate(0, 0.5, 0), L.accent));
        o.push(P(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 18).translate(0, 0.89, 0), '#ffffff'));
        o.push(P(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 8).rotateZ(0.25).translate(0.08, 1.15, 0), '#ff4f6d'));
      }
      break;
    case 'cone': case 'cotton':
      o.push(P(new THREE.ConeGeometry(0.3, 0.75, 14).rotateX(Math.PI).translate(0, 0.375, 0), icon === 'cotton' ? '#ffffff' : '#e3a857'));
      if (icon === 'cotton') {
        for (const [x, y, z, r] of [[0, 0.95, 0, 0.42], [0.25, 1.1, 0.1, 0.3], [-0.22, 1.12, -0.05, 0.3], [0, 1.3, 0, 0.28]]) o.push(P(new THREE.SphereGeometry(r, 12, 8).translate(x, y, z), '#ff9ed2'));
      } else {
        o.push(P(new THREE.SphereGeometry(0.34, 14, 10).translate(0, 0.85, 0), L.accent));
        o.push(P(new THREE.SphereGeometry(0.3, 14, 10).translate(0, 1.18, 0), L.roof));
        o.push(P(new THREE.SphereGeometry(0.06, 8, 6).translate(0, 1.5, 0), '#e53935'));
      }
      break;
    case 'donut':
      o.push(P(new THREE.TorusGeometry(0.42, 0.2, 10, 20).translate(0, 0.62, 0), '#d9984a'));
      o.push(P(new THREE.TorusGeometry(0.42, 0.21, 8, 20, Math.PI * 2).scale(1, 1, 0.6).translate(0, 0.62, 0.05), L.roof));
      break;
    case 'pizza':
      o.push(P(new THREE.CylinderGeometry(0.75, 0.75, 0.1, 3, 1, false, 0, 0.9).rotateX(Math.PI / 2).rotateZ(-0.45 + Math.PI).translate(0, 0.95, 0), '#ffcf5a'));
      o.push(P(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 8).translate(0, 0.35, 0), '#8d5a3b'));
      for (const [x, y] of [[-0.1, 0.75], [0.1, 0.55], [0, 0.4]]) o.push(P(new THREE.CylinderGeometry(0.08, 0.08, 0.04, 10).rotateX(Math.PI / 2).translate(x, y + 0.2, 0.06), '#d63a2a'));
      break;
    case 'hotdog':
      o.push(P(new THREE.CapsuleGeometry(0.2, 0.7, 4, 10).rotateZ(Math.PI / 2).translate(0, 0.35, 0), '#e8a33d'));
      o.push(P(new THREE.CapsuleGeometry(0.13, 0.9, 4, 10).rotateZ(Math.PI / 2).translate(0, 0.5, 0.02), '#c0392b'));
      o.push(P(new THREE.BoxGeometry(0.8, 0.04, 0.06).translate(0, 0.64, 0.05), '#ffd23f'));
      break;
    case 'popcorn': case 'fries':
      o.push(P(new THREE.CylinderGeometry(0.42, 0.3, 0.8, 4).rotateY(Math.PI / 4).translate(0, 0.4, 0), '#e53935'));
      o.push(P(new THREE.CylinderGeometry(0.43, 0.31, 0.25, 4).rotateY(Math.PI / 4).translate(0, 0.45, 0), '#ffffff'));
      if (icon === 'popcorn') for (let i = 0; i < 9; i++) o.push(P(new THREE.SphereGeometry(0.14, 8, 6).translate(Math.cos(i * 2.4) * 0.22, 0.9 + (i % 3) * 0.08, Math.sin(i * 2.4) * 0.22), '#fff6c8'));
      else for (let i = 0; i < 9; i++) o.push(P(new THREE.BoxGeometry(0.08, 0.6, 0.08).rotateZ((i % 3 - 1) * 0.12).translate(-0.24 + (i % 5) * 0.12, 0.95, -0.1 + (i % 2) * 0.18), '#ffd23f'));
      break;
    case 'cake':
      o.push(P(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 18).translate(0, 0.18, 0), L.roof));
      o.push(P(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 18).translate(0, 0.5, 0), '#fff3e0'));
      o.push(P(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 18).translate(0, 0.77, 0), L.roof));
      o.push(P(new THREE.SphereGeometry(0.09, 10, 8).translate(0, 0.98, 0), '#e53935'));
      break;
    case 'pretzel':
      o.push(P(new THREE.TorusGeometry(0.3, 0.1, 8, 18).translate(-0.18, 0.6, 0), '#b8732e'));
      o.push(P(new THREE.TorusGeometry(0.3, 0.1, 8, 18).translate(0.18, 0.6, 0), '#b8732e'));
      o.push(P(new THREE.TorusGeometry(0.22, 0.1, 8, 18).translate(0, 0.32, 0), '#b8732e'));
      break;
    case 'bowl':
      o.push(P(new THREE.SphereGeometry(0.55, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0, 0.55, 0), '#e53935'));
      o.push(P(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 18).translate(0, 0.52, 0), '#ffe9a8'));
      o.push(P(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6).rotateZ(0.5).translate(0.2, 0.85, 0), '#8d5a3b'));
      o.push(P(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6).rotateZ(0.35).translate(0.28, 0.85, 0.06), '#8d5a3b'));
      break;
    case 'taco':
      o.push(P(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 16, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0.55, 0), '#f2c14e'));
      o.push(P(new THREE.BoxGeometry(0.5, 0.1, 0.42).translate(0, 0.98, 0), '#5fc451'));
      o.push(P(new THREE.BoxGeometry(0.4, 0.12, 0.4).translate(0, 0.9, 0), '#8d3a1a'));
      break;
    case 'churro':
      for (let i = 0; i < 3; i++) o.push(P(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6).rotateZ((i - 1) * 0.25).translate((i - 1) * 0.15, 0.6, 0), '#c8843c'));
      break;
    case 'globe':
      o.push(P(new THREE.SphereGeometry(0.5, 20, 14).translate(0, 0.6, 0), '#2f86ff'));
      o.push(P(new THREE.SphereGeometry(0.25, 10, 8).scale(1, 0.8, 0.5).translate(0.2, 0.75, 0.38), '#7ed957'));
      o.push(P(new THREE.SphereGeometry(0.2, 10, 8).scale(1, 0.8, 0.5).translate(-0.25, 0.45, 0.38), '#7ed957'));
      o.push(P(new THREE.TorusGeometry(0.66, 0.04, 6, 28).rotateX(1.3).translate(0, 0.6, 0), '#ffd23f'));
      break;
    case 'apple': case 'orange': case 'lemon':
      if (icon === 'lemon') o.push(P(new THREE.SphereGeometry(0.42, 16, 12).scale(1.3, 0.9, 0.9).translate(0, 0.55, 0), '#ffe14d'));
      else o.push(P(new THREE.SphereGeometry(0.45, 16, 12).translate(0, 0.55, 0), icon === 'apple' ? '#d62828' : '#ff9f1c'));
      o.push(P(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6).translate(0, 1.05, 0), '#6d4c41'));
      o.push(P(new THREE.SphereGeometry(0.14, 8, 6).scale(1.4, 0.4, 0.8).translate(0.14, 1.06, 0), '#43c35a'));
      break;
    case 'waffle':
      for (let i = 0; i < 3; i++) o.push(P(new THREE.BoxGeometry(0.85, 0.14, 0.85).rotateY(i * 0.3).translate(0, 0.1 + i * 0.16, 0), '#e0a050'));
      o.push(P(new THREE.BoxGeometry(0.3, 0.12, 0.3).translate(0, 0.56, 0), '#fff3c4'));
      break;
    case 'robot':
      o.push(P(new THREE.BoxGeometry(0.8, 0.7, 0.7).translate(0, 0.45, 0), '#e8eef6'));
      o.push(P(new THREE.BoxGeometry(0.6, 0.25, 0.05).translate(0, 0.55, 0.36), '#1f2a3a'));
      for (const x of [-0.14, 0.14]) o.push(P(new THREE.SphereGeometry(0.06, 8, 6).translate(x, 0.55, 0.4), '#1fb6ff'));
      o.push(P(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6).translate(0, 0.95, 0), '#9aa6b6'));
      o.push(P(new THREE.SphereGeometry(0.08, 8, 6).translate(0, 1.12, 0), '#ff4fd8'));
      break;
    case 'crown':
      o.push(P(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 16, 1, true).translate(0, 0.3, 0), '#ffc21f'));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; o.push(P(new THREE.ConeGeometry(0.12, 0.4, 6).translate(Math.cos(a) * 0.48, 0.67, Math.sin(a) * 0.48), '#ffc21f')); }
      o.push(P(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0.35, 0.5), '#e53935'));
      break;
    case 'wheel':
      o.push(P(new THREE.TorusGeometry(0.55, 0.05, 6, 28).translate(0, 0.65, 0), '#ffffff'));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; o.push(P(new THREE.BoxGeometry(0.03, 0.55, 0.03).rotateZ(a).translate(Math.sin(-a) * 0.27, 0.65 + Math.cos(a) * 0.27, 0), '#ffffff')); o.push(P(new THREE.BoxGeometry(0.14, 0.12, 0.12).translate(Math.cos(a) * 0.55, 0.6 + Math.sin(a) * 0.55, 0), ['#e53935', '#ffd23f', '#2f86ff', '#43c35a'][i % 4])); }
      break;
  }
  return o;
}

/** Simple rigid figure (staff / customer), 1.7 m, faces +z. */
function figureParts(shirt: string, x: number, z: number, yaw = 0, cap?: string): G[] {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  const o = [
    P(new THREE.CylinderGeometry(0.17, 0.15, 0.75, 8).translate(0, 0.38, 0), '#2b3a67'),
    P(new THREE.CylinderGeometry(0.26, 0.28, 0.62, 10).translate(0, 1.05, 0), shirt),
    P(new THREE.SphereGeometry(0.24, 10, 8).translate(0, 1.55, 0), '#f1c9a5'),
  ];
  if (cap) o.push(P(new THREE.CylinderGeometry(0.25, 0.25, 0.12, 10).translate(0, 1.74, 0), cap));
  for (const g of o) g.applyMatrix4(m);
  return o;
}

function stripes(w: number, d: number, n: number, a: string, b: string, y: number, z: number, tilt: number): G[] {
  const o: G[] = [];
  for (let i = 0; i < n; i++) o.push(P(new THREE.BoxGeometry(w / n, 0.06, d).translate(-w / 2 + (i + 0.5) * (w / n), 0, 0).rotateX(tilt).translate(0, y, z), i % 2 ? b : a));
  return o;
}

function table(x: number, z: number, umb: string): G[] {
  return [
    P(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 12).translate(x, 0.75, z), '#ffffff'),
    P(new THREE.CylinderGeometry(0.05, 0.05, 2.1, 6).translate(x, 1.05, z), '#9aa6b6'),
    P(new THREE.ConeGeometry(0.95, 0.4, 8).translate(x, 2.2, z), umb),
    P(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 8).translate(x - 0.7, 0.23, z), umb),
    P(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 8).translate(x + 0.7, 0.23, z), umb),
  ];
}

interface StagePlan { geo: G; icon: G | null; iconY: number; iconScale: number }

/** Procedural stage plans (cumulative parts; each stage = one merged mesh + an optional spinning icon). */
function placeholderPlans(spec: BusinessSpec): StagePlan[] {
  const L = LOOK[spec.id];
  const n = spec.stages.length;
  const plans: StagePlan[] = [];
  const acc: G[][] = [];
  const iconG = () => merge(iconParts(L.icon, L));
  const mini = spec.kind === 'mini';
  const kioskParts = (): G[] => [
    P(new THREE.BoxGeometry(2.6, 1.1, 1.6).translate(0, 0.55, 0), L.body),
    P(new THREE.BoxGeometry(2.7, 0.12, 1.7).translate(0, 1.16, 0), L.accent),
    P(new THREE.BoxGeometry(2.2, 0.08, 0.3).translate(0, 1.0, 0.85), '#ffffff'),
    ...figureParts(L.roof, 0, -0.35, 0, L.accent),
    P(new THREE.BoxGeometry(0.1, 1.3, 0.1).translate(-1.2, 1.8, -0.6), '#9aa6b6'),
    P(new THREE.BoxGeometry(0.1, 1.3, 0.1).translate(1.2, 1.8, -0.6), '#9aa6b6'),
    P(new THREE.BoxGeometry(2.8, 0.14, 1.9).translate(0, 2.5, -0.2), L.roof),
  ];
  if (mini || spec.id === 'stand') {
    // mini: kiosk → canopy + bin / stools → giant icon topper (the Stand uses it as its stage 1 cart)
    acc.push(kioskParts());
  }
  if (mini) {
    acc.push([...stripes(3.4, 1.5, 6, L.roof, '#ffffff', 2.75, 0.75, 0.45), P(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8).translate(1.7, 0.25, 0.9), L.accent),
      P(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 8).translate(-1.0, 0.25, 1.35), L.roof), P(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 8).translate(0.0, 0.25, 1.35), L.roof)]);
    acc.push([P(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 6).translate(0, 2.85, -0.2), '#9aa6b6')]);
  } else {
    const shape = L.shape ?? 'box';
    const W = shape === 'tower' ? 5.2 : 7.6, D = shape === 'tower' ? 5.2 : 5.6, H = shape === 'tower' ? 6.5 : 3.2;
    const body = (): G[] => {
      if (shape === 'round') return [P(new THREE.CylinderGeometry(3.2, 3.4, 2.8, 20).translate(0, 1.4, -1), L.body), P(new THREE.CylinderGeometry(3.5, 3.5, 0.3, 20).translate(0, 2.95, -1), L.roof)];
      if (shape === 'glass') return [P(new THREE.BoxGeometry(W, H, D).translate(0, H / 2, -1), '#bfeaff'), P(new THREE.BoxGeometry(W + 0.3, 0.3, D + 0.3).translate(0, H + 0.15, -1), L.roof), P(new THREE.BoxGeometry(W + 0.1, 0.25, D + 0.1).translate(0, 0.12, -1), '#ffffff')];
      return [P(new THREE.BoxGeometry(W, H, D).translate(0, H / 2, -1), L.body), P(new THREE.BoxGeometry(W + 0.4, 0.35, D + 0.4).translate(0, H + 0.17, -1), L.roof)];
    };
    const front = D / 2 - 1;
    const s1: G[] = [...body(),
      P(new THREE.BoxGeometry(1.1, 2.0, 0.08).translate(-W / 4, 1.0, front + 0.04), '#3a2a22'),
      P(new THREE.BoxGeometry(W * 0.4, 1.0, 0.06).translate(W / 6, 1.6, front + 0.04), '#9ad7ff'),
      P(new THREE.BoxGeometry(W * 0.42, 0.12, 0.5).translate(W / 6, 1.05, front + 0.25), L.accent),
      ...figureParts(L.accent, W / 6, front - 0.5, 0, L.roof)];
    const s2: G[] = [...stripes(W, 1.6, 8, L.roof, '#ffffff', H - 0.4, front + 0.75, 0.42), ...table(-2.6, front + 2.4, L.accent), ...table(2.6, front + 2.4, L.roof),
      P(new THREE.BoxGeometry(W * 0.6, 0.9, 0.15).translate(0, H + 0.8, front - 0.1), L.accent)];
    const H2 = shape === 'tower' ? 4 : 2.4;
    const s3: G[] = shape === 'round'
      ? [P(new THREE.TorusGeometry(2.6, 0.12, 6, 28).translate(0, 6.4, -2.6), '#ffffff'), P(new THREE.BoxGeometry(0.3, 6.4, 0.3).translate(-1.6, 3.2, -2.6), '#9aa6b6'), P(new THREE.BoxGeometry(0.3, 6.4, 0.3).translate(1.6, 3.2, -2.6), '#9aa6b6')]
      : [P(new THREE.BoxGeometry(W * 0.7, H2, D * 0.7).translate(0, H + 0.35 + H2 / 2, -1.4), L.body), P(new THREE.BoxGeometry(W * 0.7 + 0.3, 0.25, D * 0.7 + 0.3).translate(0, H + 0.35 + H2 + 0.12, -1.4), L.roof),
        P(new THREE.BoxGeometry(W * 0.5, 0.7, 0.06).translate(0, H + 0.35 + H2 / 2, -1.4 + D * 0.35 + 0.03), '#9ad7ff')];
    const s4: G[] = [];
    for (let i = 0; i < 9; i++) s4.push(P(new THREE.SphereGeometry(0.1, 6, 4).translate(-W / 2 + (i / 8) * W, H + 0.1 - Math.sin((i / 8) * Math.PI) * 0.3, front + 1.6), '#fff4cf'));
    if (spec.id === 'stand') { acc.push(s1); acc.push(s2); acc.push(s3); acc.push(s4); }
    else { acc.push(s1, s2, s3, s4); }
  }
  // cumulative stages (the Stand's cart is replaced by the building from stage 2)
  const big = !mini;
  for (let k = 0; k < n; k++) {
    let parts: G[] = [];
    const from = spec.id === 'stand' && k >= 1 ? 1 : 0;
    for (let j = from; j <= k; j++) parts.push(...acc[j].map((g) => g.clone()));
    if (!parts.length) parts = [P(new THREE.BoxGeometry(1, 1, 1), L.body)];
    const top = k === n - 1;
    const roofY = big ? ((LOOK[spec.id].shape ?? 'box') === 'tower' ? 6.5 + 0.35 + 4 + 0.3 : (LOOK[spec.id].shape === 'round' ? 7.2 : 3.2 + 0.35 + 2.4 + 0.3)) : 2.6;
    plans.push({
      geo: merge(parts),
      icon: top || (!big && k === n - 1) ? iconG() : null,
      iconY: big ? roofY : 2.6,
      iconScale: big ? (spec.id === 'goldTower' ? 4 : 2.6) : 1.5,
    });
  }
  for (const a of acc) for (const g of a) g.dispose();
  return plans;
}

// ---------------------------------------------------------------- views

const easeOutBack = (k: number) => { const c = 1.9; const u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const tmpBox = new THREE.Box3();

export interface BizView {
  id: BusinessId;
  spec: BusinessSpec;
  lot: LotSpec;
  root: THREE.Group;
  stages: THREE.Object3D[];
  ghost: THREE.Object3D | null;
  shownStage: number;
  height: number;
  spinners: THREE.Object3D[];
  bobbers: THREE.Object3D[];
  buildT: number;
  buildStage: number;
  source: 'glb' | 'placeholder';
}

export class Businesses {
  readonly group = new THREE.Group();
  readonly views: BizView[] = [];
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  private ghostMat = new THREE.MeshBasicMaterial({ color: '#a9dcff', transparent: true, opacity: 0.3, depthWrite: false });
  private scaffold: THREE.Mesh;
  private scaffoldOwner: BizView | null = null;
  /** Fires at the rise (stage switch) of a build moment. */
  onRise: ((v: BizView) => void) | null = null;
  /** Shown ghosts for empty lots (unlocked or not). */
  ghosts = true;

  constructor(lots: Map<BusinessId, LotSpec>) {
    this.group.name = 'businesses';
    for (const spec of BUSINESSES) {
      const lot = lots.get(spec.id)!;
      const root = new THREE.Group();
      root.name = `biz_${spec.id}`;
      root.position.set(lot.x, TOWN.lotY, lot.z);
      this.group.add(root);
      const v: BizView = { id: spec.id, spec, lot, root, stages: [], ghost: null, shownStage: -1, height: 3, spinners: [], bobbers: [], buildT: -1, buildStage: 0, source: 'placeholder' };
      this.views.push(v);
      this.placeholder(v);
    }
    const parts: G[] = [];
    for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || z) parts.push(P(new THREE.BoxGeometry(0.06, 1, 0.06).translate(x * 0.5, 0.5, z * 0.5), '#c9a227'));
    for (const y of [0.33, 0.66, 0.97]) for (const s of [-1, 1]) {
      parts.push(P(new THREE.BoxGeometry(1, 0.03, 0.1).translate(0, y, s * 0.5), '#c98a4b'));
      parts.push(P(new THREE.BoxGeometry(0.1, 0.03, 1).translate(s * 0.5, y, 0), '#c98a4b'));
    }
    parts.push(paint(new THREE.BoxGeometry(1, 0.25, 0.02).translate(0, 0.2, 0.51), (_x, y) => new THREE.Color(Math.floor(y * 16) % 2 ? '#ffc21f' : '#2a2f38')));
    this.scaffold = new THREE.Mesh(merge(parts), this.mat);
    this.scaffold.castShadow = true;
    this.scaffold.visible = false;
    this.group.add(this.scaffold);
  }

  private placeholder(v: BizView): void {
    for (const s of v.stages) s.removeFromParent();
    v.ghost?.removeFromParent();
    v.stages = [];
    v.spinners = [];
    v.bobbers = [];
    for (const plan of placeholderPlans(v.spec)) {
      const g = new THREE.Group();
      const m = new THREE.Mesh(plan.geo, this.mat);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      if (plan.icon) {
        const ic = new THREE.Mesh(plan.icon, this.mat);
        ic.castShadow = true;
        ic.position.set(0, plan.iconY, v.spec.kind === 'big' ? -1.4 : -0.2);
        ic.scale.setScalar(plan.iconScale);
        ic.name = `${v.id}_spin_icon`;
        g.add(ic);
        v.spinners.push(ic);
      }
      g.visible = false;
      v.root.add(g);
      v.stages.push(g);
    }
    const s1 = v.stages[0].children[0] as THREE.Mesh;
    const ghost = new THREE.Mesh(s1.geometry, this.ghostMat);
    ghost.renderOrder = 1;
    v.root.add(ghost);
    v.ghost = ghost;
    v.source = 'placeholder';
    v.shownStage = -1;
  }

  /**
   * Swaps in GLB business models (biz_<z>.glb / mini.glb). Each `<id>` root is placed at its lot centre (file
   * x / z ignored, rotation / scale kept). Missing nodes keep the placeholder. Returns the ids that changed.
   */
  applyGlb(root: THREE.Object3D): BusinessId[] {
    const changed: BusinessId[] = [];
    root.updateMatrixWorld(true);
    for (const v of this.views) {
      const src = root.getObjectByName(v.id);
      if (!src || v.source === 'glb') continue;
      const n = v.spec.stages.length;
      const clone = src.clone(true);
      clone.position.set(0, 0, 0);
      const stages: THREE.Object3D[] = [];
      for (let k = 1; k <= n; k++) { const s = clone.getObjectByName(`${v.id}_s${k}`); if (s) stages.push(s); }
      if (stages.length !== n) { console.info(`plaza: ${v.id} has ${stages.length}/${n} stage nodes, keeping the placeholder`); continue; }
      for (const s of v.stages) s.removeFromParent();
      v.ghost?.removeFromParent();
      v.spinners = [];
      v.bobbers = [];
      clone.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
        if (/_spinz?_/.test(o.name)) { o.userData.spinZ = /_spinz_/.test(o.name); o.userData.rot0 = o.rotation.clone(); v.spinners.push(o); }
        else if (/_bob_/.test(o.name)) { o.userData.baseY = o.position.y; v.bobbers.push(o); }
      });
      const keepSet = new Set<THREE.Object3D>([...v.spinners, ...v.bobbers]);
      for (const st of stages) mergeStatic(st, (o) => keepSet.has(o));
      // emissive parts (neon, bulbs, signs) cast no shadow: tiny shadows, one shadow draw call less per stage
      clone.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && /glow/.test(m.material.name)) m.castShadow = false; });
      v.root.add(clone);
      v.stages = stages;
      for (const s of stages) s.visible = false;
      // ghost of stage 1: its merged meshes with the ghost material
      const ghost = new THREE.Group();
      v.root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(v.root.matrixWorld).invert();
      stages[0].traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const gm = new THREE.Mesh(m.geometry, this.ghostMat);
        gm.matrixAutoUpdate = false;
        gm.matrix.multiplyMatrices(inv, m.matrixWorld);
        ghost.add(gm);
      });
      ghost.renderOrder = 1;
      v.root.add(ghost);
      v.ghost = ghost;
      // boxy static parts (lot plates, base blocks) cast from plain boxes; spinners / bobbers keep their own shadow
      const moving = (m: THREE.Object3D) => { for (let o: THREE.Object3D | null = m; o && o !== clone; o = o.parent) if (keepSet.has(o)) return true; return false; };
      for (const st of stages) addShadowProxy(st, (m) => !moving(m), this.shadowStats);
      v.source = 'glb';
      v.shownStage = -1;
      changed.push(v.id);
    }
    return changed;
  }

  /**
   * UI icon from the GLB (UiIcons.define): a mini shows its stage-2 product (`<id>_s2_spin_icon`), a big business
   * its stage-2 model. Meshes share the GLB geometry; materials are cloned once per source material (the icon
   * scene has other lights, so sharing would re-select programs on the town materials). False = no GLB yet.
   */
  iconInto(id: BusinessId, g: THREE.Group): boolean {
    const v = this.views.find((x) => x.id === id);
    if (!v || v.source !== 'glb' || !v.stages.length) return false;
    const st = v.stages[Math.min(1, v.stages.length - 1)];
    let src: THREE.Object3D = st;
    if (v.spec.kind === 'mini') st.traverse((o) => { if (src === st && /_spin_/.test(o.name)) src = o; });
    // spinners back at their file pose, so the icon doesn't depend on the spin phase
    const now = v.spinners.map((sp) => sp.rotation.clone());
    for (const sp of v.spinners) if (sp.userData.rot0) sp.rotation.copy(sp.userData.rot0 as THREE.Euler);
    v.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(src === st ? v.root.matrixWorld : src.matrixWorld).invert();
    src.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (o !== src && !o.visible) || Array.isArray(m.material) || !m.layers.isEnabled(0)) return;
      let mat = this.iconMats.get(m.material);
      if (!mat) { mat = m.material.clone(); this.iconMats.set(m.material, mat); }
      const im = new THREE.Mesh(m.geometry, mat);
      im.matrixAutoUpdate = false;
      im.matrix.multiplyMatrices(inv, m.matrixWorld);
      g.add(im);
    });
    v.spinners.forEach((sp, i) => sp.rotation.copy(now[i]));
    v.root.updateMatrixWorld(true);
    return g.children.length > 0;
  }
  private iconMats = new Map<THREE.Material, THREE.Material>();
  /** Dev: stage shadow proxy totals. */
  readonly shadowStats: ProxyStats = { srcTris: 0, proxyTris: 0, boxes: 0, keptTris: 0, prismTris: 0, ms: 0 };

  /** Uses plaza.glb `prop_scaffold` (unit cage assumed ≈ 4 × 4.5 × 4). */
  setScaffold(src: THREE.Object3D): void {
    let mesh: THREE.Mesh | null = null;
    src.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
    if (!mesh) return;
    const m = mesh as THREE.Mesh;
    const g = m.geometry.clone();
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    g.scale(1 / Math.max(0.01, b.max.x - b.min.x), 1 / Math.max(0.01, b.max.y - b.min.y), 1 / Math.max(0.01, b.max.z - b.min.z));
    this.scaffold.geometry = g;
    if (!Array.isArray(m.material)) this.scaffold.material = m.material;
  }

  /** Applies the owned stage of every business (0 = empty lot: ghost). */
  setStages(stage: (id: BusinessId) => number): void {
    for (const v of this.views) if (v.buildT < 0) this.show(v, stage(v.id));
  }

  private show(v: BizView, stage: number): void {
    if (stage === v.shownStage) return;
    v.shownStage = stage;
    for (let k = 0; k < v.stages.length; k++) v.stages[k].visible = k === stage - 1;
    if (v.ghost) v.ghost.visible = stage === 0 && this.ghosts;
    v.root.updateMatrixWorld(true);
    tmpBox.makeEmpty();
    if (stage > 0) tmpBox.expandByObject(v.stages[stage - 1], false);
    v.height = tmpBox.isEmpty() ? 2.5 : Math.max(2.5, Math.min(30, tmpBox.max.y));
  }

  playBuild(id: BusinessId, stage: number): void {
    const v = this.views.find((x) => x.id === id);
    if (!v) return;
    if (this.scaffoldOwner && this.scaffoldOwner !== v) this.finishBuild(this.scaffoldOwner);
    v.buildT = 0;
    v.buildStage = stage;
    this.scaffoldOwner = v;
    this.scaffold.visible = true;
    this.scaffold.position.copy(v.root.position);
    this.scaffold.scale.setScalar(0.01);
    const s = v.spec.kind === 'big' ? 10 : 4.2;
    this.scaffold.userData = { sx: s, sz: s, sy: Math.max(3, Math.min(9, v.height + 0.5)) };
  }

  private finishBuild(v: BizView): void {
    if (v.buildT < 0) return;
    if (v.shownStage !== v.buildStage) { this.show(v, v.buildStage); this.onRise?.(v); }
    for (const s of v.stages) s.scale.setScalar(1);
    v.buildT = -1;
    if (this.scaffoldOwner === v) { this.scaffold.visible = false; this.scaffoldOwner = null; }
  }

  finishAll(): void { for (const v of this.views) this.finishBuild(v); }

  update(dt: number, t: number): void {
    const B = TOWN.build;
    for (const v of this.views) {
      if (v.shownStage > 0) {
        for (const sp of v.spinners) if (sp.parent?.visible) { if (sp.userData.spinZ) sp.rotation.z += dt * 0.5; else sp.rotation.y += dt * 0.9; }
        for (let i = 0; i < v.bobbers.length; i++) { const o = v.bobbers[i]; o.position.y = (o.userData.baseY as number) + Math.sin(t * 1.3 + i * 2.1) * 0.18; }
      }
      if (v.buildT < 0) continue;
      const prev = v.buildT;
      v.buildT += dt;
      const ud = this.scaffold.userData as { sx: number; sy: number; sz: number };
      if (v.buildT < B.scaffold) {
        const k = Math.max(0.01, easeOutBack(Math.min(1, v.buildT / B.scaffold)));
        this.scaffold.scale.set(ud.sx * k, ud.sy * k, ud.sz * k);
        continue;
      }
      if (prev < B.scaffold) { this.show(v, v.buildStage); this.onRise?.(v); }
      const st = v.stages[v.buildStage - 1];
      const k = Math.min(1, (v.buildT - B.scaffold) / B.rise);
      // squash & stretch: rises tall and thin, overshoots, settles with a small bounce after the rise
      const e = Math.max(0.01, easeOutBack(k));
      const after = Math.max(0, v.buildT - B.scaffold - B.rise);
      const bounce = after < 0.45 ? Math.sin((after / 0.45) * Math.PI * 2) * 0.06 * (1 - after / 0.45) : 0;
      st.scale.set(Math.min(1.25, 0.75 + 0.25 * e) * (k < 1 ? 1 : 1 + bounce * 0.6), e * (k < 1 ? 1 : 1 + bounce), Math.min(1.25, 0.75 + 0.25 * e) * (k < 1 ? 1 : 1 + bounce * 0.6));
      const sk = Math.max(0.001, 1 - k * 1.6);
      this.scaffold.scale.set(ud.sx * (1 + k * 0.1), ud.sy * sk, ud.sz * (1 + k * 0.1));
      if (k >= 1 && this.scaffoldOwner === v) { this.scaffold.visible = false; this.scaffoldOwner = null; }
      if (after >= 0.45) { st.scale.setScalar(1); v.buildT = -1; }
    }
  }
}

// ---------------------------------------------------------------- crowd (queues at owned businesses)

const SHIRTS = ['#e5322b', '#2f8cff', '#43c35a', '#ffb000'];
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

interface Person { x: number; z: number; yaw: number; phase: number; hop: number; tpl: number }

export class Crowd {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private people: Person[] = [];
  private cap = 120;
  private hopT = 0;

  constructor() {
    this.group.name = 'crowd';
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    for (const shirt of SHIRTS) this.addTemplate(merge(figureParts(shirt, 0, 0, 0)), mat);
  }

  private addTemplate(geo: G, mat: THREE.Material): void {
    const im = new THREE.InstancedMesh(geo, mat, this.cap);
    im.count = 0;
    im.castShadow = true;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(im);
    this.meshes.push(im);
  }

  /** Uses plaza.glb `prop_customer_*` templates (first mesh of each). */
  useTemplates(tpls: THREE.Object3D[]): void {
    const pairs: Array<[G, THREE.Material]> = [];
    for (const t of tpls) {
      let mesh: THREE.Mesh | null = null;
      t.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
      const m = mesh as THREE.Mesh | null;
      if (m && !Array.isArray(m.material)) pairs.push([m.geometry, m.material]);
    }
    if (!pairs.length) return;
    for (const im of this.meshes) im.removeFromParent();
    this.meshes = [];
    for (const [g, m] of pairs) this.addTemplate(g, m);
    for (const p of this.people) p.tpl %= this.meshes.length;
  }

  /** Rebuilds the queues: min(stage, max) customers per owned business. */
  set(views: readonly BizView[], queues: Map<BusinessId, Array<[number, number]>>): void {
    this.people.length = 0;
    let i = 0;
    for (const v of views) {
      if (v.shownStage <= 0) continue;
      const q = queues.get(v.id);
      if (!q) continue;
      const n = Math.min(v.shownStage, TOWN.queue.max, q.length);
      for (let k = 0; k < n; k++) {
        this.people.push({ x: q[k][0], z: q[k][1], yaw: Math.PI + (k ? (Math.sin(i * 1.7) * 0.35) : 0), phase: i * 1.37, hop: 0, tpl: i % this.meshes.length });
        i++;
      }
    }
  }

  /** Happy hop of every customer (passive income tick). */
  cheer(): void { for (const p of this.people) p.hop = 0.001 + Math.random() * 0.25; }

  /** `view` = world rect [x0, z0, x1, z1] the camera sees (+ margin): only those customers are drawn. */
  update(dt: number, t: number, view?: readonly number[]): void {
    for (const im of this.meshes) im.count = 0;
    this.hopT += dt;
    for (const p of this.people) {
      if (view && (p.x < view[0] || p.x > view[2] || p.z < view[1] || p.z > view[3])) { if (p.hop > 0) p.hop = 0; continue; }
      if (p.hop > 0) { p.hop += dt / 0.45; if (p.hop >= 1) p.hop = 0; }
      const hop = p.hop > 0 ? Math.sin(Math.min(1, p.hop) * Math.PI) * 0.35 : 0;
      const bob = Math.abs(Math.sin(t * 2.2 + p.phase)) * 0.03;
      tmpQ.setFromAxisAngle(UP, p.yaw + Math.sin(t * 0.7 + p.phase) * 0.12);
      tmpM.compose(tmpP.set(p.x, TOWN.lotY + bob + hop, p.z), tmpQ, tmpS); // queue spots stand on the lot plates
      const im = this.meshes[p.tpl];
      if (im.count < this.cap) im.setMatrixAt(im.count++, tmpM);
    }
    for (const im of this.meshes) if (im.count) im.instanceMatrix.needsUpdate = true;
  }
}
