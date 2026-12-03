// Unified horizontal input: mouse drag, touch swipe, A/D and arrow keys.
// Produces a "target x" delta in world units; the game smooths toward it.

import { BALANCE } from '../config/balance';

export class Input {
  /** Accumulated drag delta in world units since last consume(). */
  private dragDelta = 0;
  private pointerId: number | null = null;
  private lastX = 0;
  private keys = new Set<string>();
  /** True once the player has interacted at least once (used to start a run). */
  anyInput = false;
  onFirstInput: (() => void) | null = null;
  dragging = false;

  constructor(el: HTMLElement) {
    el.addEventListener('pointerdown', this.onDown, { passive: false });
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => { this.keys.clear(); this.pointerId = null; this.dragging = false; });
  }

  private unitsPerPixel(): number {
    const span = Math.min(window.innerWidth, 760) * BALANCE.player.dragScreenFraction;
    return (BALANCE.track.playerLimit * 2) / span;
  }

  private onDown = (e: PointerEvent) => {
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.lastX = e.clientX;
    this.dragging = true;
    this.fire();
    e.preventDefault();
  };
  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.lastX;
    this.lastX = e.clientX;
    this.dragDelta += dx * this.unitsPerPixel();
  };
  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.dragging = false;
  };
  private onKey = (e: KeyboardEvent) => {
    const k = e.code;
    if (k === 'KeyA' || k === 'KeyD' || k === 'ArrowLeft' || k === 'ArrowRight') {
      this.keys.add(k);
      this.fire();
      e.preventDefault();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  private fire() {
    if (!this.anyInput) { this.anyInput = true; }
    this.onFirstInput?.();
  }

  /** Returns lateral delta for this frame (world units) and clears the drag buffer. */
  consume(dt: number): number {
    let d = this.dragDelta;
    this.dragDelta = 0;
    let dir = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dir -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dir += 1;
    d += dir * BALANCE.player.keySpeed * dt;
    return d;
  }

  reset(): void {
    this.dragDelta = 0;
  }
}
