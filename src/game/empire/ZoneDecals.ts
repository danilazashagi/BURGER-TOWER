// Empire floor zones (visual): the warehouse pickup zone, each big business's stock zone and the RUN circle.
// Each is one flat canvas-textured decal (rounded frame, icon, chevrons toward where the boxes go); the active
// zone (player inside) brightens and its chevrons scroll. Words stay off the floor except RUN.

import * as THREE from 'three';
import { DISTRICT } from '../../config/districtLayout';
import type { BizId } from '../../config/empire';
import { BIZ_IDS } from '../../meta/EmpireState';
import { canvasTexture } from '../../render/geo';

interface Decal { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; on: number; tex: THREE.CanvasTexture; scroll: boolean; base: number }

const PX = 96; // canvas px per metre

function boxIcon(c: CanvasRenderingContext2D, x: number, y: number, s: number, col: string): void {
  c.save();
  c.translate(x, y);
  c.fillStyle = col;
  c.strokeStyle = 'rgba(255,255,255,0.95)';
  c.lineWidth = s * 0.08;
  c.beginPath(); c.roundRect(-s / 2, -s * 0.36, s, s * 0.72, s * 0.08); c.fill(); c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.9)';
  c.fillRect(-s * 0.08, -s * 0.36, s * 0.16, s * 0.72);
  c.restore();
}

function chevrons(c: CanvasRenderingContext2D, x: number, y: number, s: number, ang: number, n: number, col: string): void {
  c.save();
  c.translate(x, y);
  c.rotate(ang);
  c.strokeStyle = col;
  c.lineWidth = s * 0.2;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * s * 0.62;
    c.globalAlpha = 0.45 + 0.55 * ((i + 1) / n);
    c.beginPath(); c.moveTo(o - s * 0.25, -s * 0.4); c.lineTo(o + s * 0.12, 0); c.lineTo(o - s * 0.25, s * 0.4); c.stroke();
  }
  c.restore();
}

export class ZoneDecals {
  readonly group = new THREE.Group();
  private pickup: Decal;
  private stock = new Map<BizId, Decal>();
  private run: Decal;
  private t = 0;

  constructor() {
    this.group.name = 'zoneDecals';
    const pk = DISTRICT.warehouse.pickup;
    this.pickup = this.rect(pk[0], pk[1], pk[2], pk[3], '#2f7fe0', (c, W, H) => {
      boxIcon(c, W * 0.5, H * 0.5, H * 0.42, '#c98d4e');
      chevrons(c, W * 0.2, H * 0.5, H * 0.32, Math.PI / 2, 2, '#ffffff');
      chevrons(c, W * 0.8, H * 0.5, H * 0.32, Math.PI / 2, 2, '#ffffff');
    });
    for (const id of BIZ_IDS) {
      const L = DISTRICT.businesses[id];
      if (!L.stock) continue;
      const st = L.stock, dir = Math.sign(L.vitrine[0] - st[0]) || -1;
      this.stock.set(id, this.rect(st[0], st[1], st[2], st[3], '#ff8a1f', (c, W, H) => {
        boxIcon(c, W * 0.5, H * 0.3, W * 0.42, '#c98d4e');
        chevrons(c, W * 0.5, H * 0.68, W * 0.32, dir > 0 ? 0 : Math.PI, 2, '#ffffff');
      }));
    }
    const R = DISTRICT.runPad;
    const size = R.r * 2 + 0.3;
    const tex = canvasTexture(256, 256, (c) => {
      const S = 256, r = S * 0.46;
      c.fillStyle = 'rgba(229,50,43,0.85)';
      c.beginPath(); c.arc(S / 2, S / 2, r, 0, Math.PI * 2); c.fill();
      c.lineWidth = S * 0.045; c.strokeStyle = '#ffffff';
      c.setLineDash([S * 0.07, S * 0.045]);
      c.beginPath(); c.arc(S / 2, S / 2, r - S * 0.04, 0, Math.PI * 2); c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#ffffff';
      c.font = `900 ${Math.round(S * 0.24)}px "Nunito UI", "Arial Black", sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('RUN', S / 2, S * 0.45);
      chevrons(c, S / 2, S * 0.72, S * 0.12, Math.PI / 2, 2, '#ffe066');
    });
    this.run = this.decal(R.pos[0], R.pos[1], size, size, tex, false);
  }

  private rect(cx: number, cz: number, w: number, d: number, col: string, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void): Decal {
    const W = Math.round(w * PX), H = Math.round(d * PX);
    const tex = canvasTexture(W, H, (c) => {
      const m = Math.min(W, H) * 0.05, r = Math.min(W, H) * 0.16;
      c.fillStyle = col;
      c.globalAlpha = 0.28;
      c.beginPath(); c.roundRect(m, m, W - 2 * m, H - 2 * m, r); c.fill();
      c.globalAlpha = 1;
      c.lineWidth = Math.min(W, H) * 0.06;
      c.strokeStyle = col;
      c.setLineDash([Math.min(W, H) * 0.16, Math.min(W, H) * 0.09]);
      c.beginPath(); c.roundRect(m + c.lineWidth / 2, m + c.lineWidth / 2, W - 2 * m - c.lineWidth, H - 2 * m - c.lineWidth, r); c.stroke();
      c.setLineDash([]);
      draw(c, W, H);
    });
    return this.decal(cx, cz, w, d, tex, true);
  }

  private decal(cx: number, cz: number, w: number, d: number, tex: THREE.CanvasTexture, scroll: boolean): Decal {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.85 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(cx, 0.02, cz);
    mesh.renderOrder = 1;
    this.group.add(mesh);
    return { mesh, mat, on: 0, tex, scroll, base: 0.85 };
  }

  /** zone = EmpireSim.zone (-1 none, 0 pickup, 1 + i stock of BIZ_IDS[i]); onRun = the player stands on the RUN circle. */
  update(dt: number, zone: number, onRun: boolean, owned: (id: BizId) => boolean): void {
    this.t += dt;
    const k = 1 - Math.exp(-dt / 0.1);
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 5);
    const step = (d: Decal, active: boolean) => {
      d.on += ((active ? 1 : 0) - d.on) * k;
      d.mat.opacity = d.base * (0.75 + 0.25 * pulse * (1 - d.on)) + 0.15 * d.on;
      const s = 1 + d.on * 0.05;
      d.mesh.scale.set(s, s, 1);
    };
    step(this.pickup, zone === 0);
    BIZ_IDS.forEach((id, i) => {
      const d = this.stock.get(id);
      if (!d) return;
      d.mesh.visible = owned(id);
      step(d, zone === i + 1);
    });
    step(this.run, onRun);
  }

  /** Every material (warm-up). */
  meshes(): THREE.Mesh[] { return [this.pickup.mesh, this.run.mesh, ...[...this.stock.values()].map((d) => d.mesh)]; }
}
