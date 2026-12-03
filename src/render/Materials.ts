// Shared materials and textures (created once, reused by every level).

import * as THREE from 'three';
import { canvasTexture } from './geo';
import { glowMaterial, kitMaterial } from './kit';

function tiles(a: string, b: string, grout: string, n = 4): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, (ctx) => {
    const s = 256 / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      ctx.fillStyle = (x + y) % 2 ? a : b;
      ctx.fillRect(x * s, y * s, s, s);
    }
    ctx.strokeStyle = grout; ctx.lineWidth = 4;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(256, i * s); ctx.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function beltTexture(): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#f2f5f8'; ctx.fillRect(0, 0, 256, 256);
    // two slats per texture tile
    for (let i = 0; i < 2; i++) {
      const y = i * 128;
      const g = ctx.createLinearGradient(0, y, 0, y + 128);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.85, '#e6ebf0'); g.addColorStop(1, '#c5ced8');
      ctx.fillStyle = g; ctx.fillRect(0, y, 256, 128);
      ctx.fillStyle = '#b4bfcb'; ctx.fillRect(0, y + 122, 256, 6);
    }
    // edge guide lines
    ctx.fillStyle = '#ffb02e'; ctx.fillRect(0, 0, 10, 256); ctx.fillRect(246, 0, 10, 256);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function hazardTexture(): THREE.CanvasTexture {
  const t = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#ffd21f'; ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#222';
    for (let i = -128; i < 256; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 16, 0); ctx.lineTo(i + 16 + 128, 128); ctx.lineTo(i + 128, 128); ctx.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Materials {
  readonly belt: THREE.MeshStandardMaterial;
  readonly beltSide = new THREE.MeshStandardMaterial({ color: '#5d6878', roughness: 0.6, metalness: 0.3 });
  readonly steel = new THREE.MeshStandardMaterial({ color: '#c9d3de', roughness: 0.28, metalness: 0.75 });
  readonly darkSteel = new THREE.MeshStandardMaterial({ color: '#4a525e', roughness: 0.4, metalness: 0.6 });
  readonly orange = new THREE.MeshStandardMaterial({ color: '#ff9b21', roughness: 0.45 });
  readonly red = new THREE.MeshStandardMaterial({ color: '#ef3b2c', roughness: 0.4 });
  readonly yellow = new THREE.MeshStandardMaterial({ color: '#ffc928', roughness: 0.4 });
  readonly white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 });
  readonly blue = new THREE.MeshStandardMaterial({ color: '#2f8cff', roughness: 0.4 });
  readonly green = new THREE.MeshStandardMaterial({ color: '#43c35a', roughness: 0.4 });
  readonly floor: THREE.MeshStandardMaterial;
  readonly wall: THREE.MeshStandardMaterial;
  readonly hazard: THREE.MeshStandardMaterial;
  readonly glowOrange = new THREE.MeshBasicMaterial({ color: '#ff7a1a' });
  readonly glowRed = new THREE.MeshBasicMaterial({ color: '#ff2a12' });
  readonly blade = new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 0.12, metalness: 0.95 });
  readonly bulb = new THREE.MeshBasicMaterial({ color: '#fff4cf' });
  readonly beltTex: THREE.CanvasTexture;
  /** Shared material for all kit geometry (vertex colour + per-vertex roughness/metalness). */
  readonly kit = kitMaterial();
  /** Unlit vertex-coloured glow for kit geometry (neon, bulbs, embers, screens). */
  readonly kitGlow = glowMaterial();

  constructor() {
    this.beltTex = beltTexture();
    this.belt = new THREE.MeshStandardMaterial({ map: this.beltTex, roughness: 0.55, metalness: 0.05 });
    const ft = tiles('#e9f4ff', '#bfe0fa', '#9cc4e6', 4);
    this.floor = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.5 });
    const wt = tiles('#ffffff', '#d4ecff', '#b3d3ee', 8);
    this.wall = new THREE.MeshStandardMaterial({ map: wt, roughness: 0.6 });
    const ht = hazardTexture();
    this.hazard = new THREE.MeshStandardMaterial({ map: ht, roughness: 0.5 });
  }
}

const signCache = new Map<string, THREE.CanvasTexture>();

/** Rounded sign texture with big emoji/icon + label. */
export function signTexture(label: string, icon: string, bg: string, fg = '#ffffff', w = 512, h = 256): THREE.CanvasTexture {
  const key = `${label}|${icon}|${bg}|${fg}|${w}x${h}`;
  const hit = signCache.get(key);
  if (hit) return hit;
  const t = canvasTexture(w, h, (ctx) => {
    const r = h * 0.22;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(6, 6, w - 12, h - 12, r);
    ctx.fill();
    ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const hasIcon = icon.length > 0;
    ctx.font = `900 ${Math.round(h * (hasIcon ? 0.36 : 0.5))}px "Arial Black", "Segoe UI", sans-serif`;
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowOffsetY = 6; ctx.shadowBlur = 0;
    if (hasIcon) {
      ctx.font = `${Math.round(h * 0.5)}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
      ctx.fillText(icon, w / 2, h * 0.36);
      ctx.font = `900 ${Math.round(h * 0.26)}px "Arial Black", "Segoe UI", sans-serif`;
      fitText(ctx, label, w * 0.9);
      ctx.fillText(label, w / 2, h * 0.78);
    } else {
      fitText(ctx, label, w * 0.9);
      ctx.fillText(label, w / 2, h * 0.53);
    }
  });
  signCache.set(key, t);
  return t;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number): void {
  let size = parseInt(/(\d+)px/.exec(ctx.font)![1], 10);
  while (ctx.measureText(text).width > max && size > 10) {
    size -= 2;
    ctx.font = ctx.font.replace(/\d+px/, `${size}px`);
  }
}
