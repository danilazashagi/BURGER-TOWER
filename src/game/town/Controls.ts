// Burger Town input: WASD / arrows, mouse click-and-hold toward the cursor, and a floating touch joystick
// (anywhere outside the HUD; 8 px dead zone, full speed at 50 px). The camera has a fixed yaw, so screen right
// = +x and screen up = −z. Listeners stay attached; they are ignored while the town is closed.

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export interface StickView { on: boolean; ox: number; oy: number; kx: number; ky: number }

export class Controls {
  active = false;
  /** Any key or pointer press (skips the district moment). */
  onAnyInput: (() => void) | null = null;
  /** Player position on screen (CSS px), set by the scene each frame (mouse steering). */
  playerX = 0;
  playerY = 0;
  readonly stick: StickView = { on: false, ox: 0, oy: 0, kx: 0, ky: 0 };
  private down = new Set<string>();
  private pid: number | null = null;
  private ptype = '';
  private px = 0;
  private py = 0;
  private readonly dead = 8;
  private readonly full = 50;

  constructor(canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (KEYS[e.code]) { this.down.add(e.code); e.preventDefault(); }
      this.onAnyInput?.();
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => this.reset());
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this.onAnyInput?.();
      if (this.pid !== null) return;
      this.pid = e.pointerId;
      this.ptype = e.pointerType;
      this.px = e.clientX; this.py = e.clientY;
      if (e.pointerType !== 'mouse') { this.stick.on = true; this.stick.ox = this.stick.kx = e.clientX; this.stick.oy = this.stick.ky = e.clientY; }
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    const move = (e: PointerEvent) => {
      if (e.pointerId !== this.pid) return;
      this.px = e.clientX; this.py = e.clientY;
      if (this.stick.on) {
        // the stick base follows a thumb that drags far beyond the ring (floating joystick)
        const dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy;
        const d = Math.hypot(dx, dy), lim = this.full * 1.6;
        if (d > lim) { this.stick.ox += (dx / d) * (d - lim); this.stick.oy += (dy / d) * (d - lim); }
        this.stick.kx = e.clientX; this.stick.ky = e.clientY;
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.pid) return;
      this.pid = null;
      this.stick.on = false;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  reset(): void {
    this.down.clear();
    this.pid = null;
    this.stick.on = false;
  }

  /** Desired move direction in world x/z, magnitude 0..1. */
  read(out: { x: number; z: number }): void {
    let x = 0, z = 0;
    for (const k of this.down) { const v = KEYS[k]; if (v) { x += v[0]; z += v[1]; } }
    if (x !== 0 || z !== 0) { const l = Math.hypot(x, z); out.x = x / l; out.z = z / l; return; }
    if (this.pid !== null) {
      let dx: number, dy: number;
      if (this.ptype === 'mouse') { dx = this.px - this.playerX; dy = this.py - this.playerY; }
      else { dx = this.stick.kx - this.stick.ox; dy = this.stick.ky - this.stick.oy; }
      const d = Math.hypot(dx, dy);
      const dead = this.ptype === 'mouse' ? 14 : this.dead;
      const full = this.ptype === 'mouse' ? 70 : this.full;
      if (d > dead) {
        const m = Math.min(1, (d - dead) / (full - dead));
        out.x = (dx / d) * m; out.z = (dy / d) * m;
        return;
      }
    }
    out.x = 0; out.z = 0;
  }
}
