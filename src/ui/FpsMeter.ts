// FPS readout (top-left, under the pause button). Real display rate from rAF timestamps: frames / elapsed over a
// ~0.25 s window, so the text (and its colour) changes at most 4×/s; nothing is touched in between. Its own rAF
// loop, so it measures every presented frame in every state (run, plaza, menus) without hooks in the game loop.
// Gaps > 1 s (hidden tab, debugger) restart the window instead of reading as a low FPS. Colour by the rounded
// average: ≥ 60 green, 30–59 yellow, < 30 red. Off: `DEBUG_UI.fps = false` or `?fps=0`.

import { DEBUG_UI } from '../config/debugUi';

export class FpsMeter {
  readonly el: HTMLElement;
  private t0 = -1;
  private last = -1;
  private frames = 0;
  private shown = -1;
  private tone = '';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'fps gone';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.textContent = '-- FPS';
    parent.append(this.el);
    if (!DEBUG_UI.fps) return;
    this.el.classList.remove('gone');
    requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    requestAnimationFrame(this.tick);
    if (this.last < 0 || now - this.last > 1000) { this.t0 = now; this.last = now; this.frames = 0; return; }
    this.last = now;
    this.frames++;
    const dt = now - this.t0;
    if (dt < DEBUG_UI.fpsWindow * 1000) return;
    const fps = Math.round((this.frames * 1000) / dt);
    this.t0 = now;
    this.frames = 0;
    if (fps !== this.shown) { this.shown = fps; this.el.textContent = `${fps} FPS`; }
    const tone = fps >= 60 ? 'fps-hi' : fps >= 30 ? 'fps-mid' : 'fps-lo';
    if (tone !== this.tone) { if (this.tone) this.el.classList.remove(this.tone); this.el.classList.add(tone); this.tone = tone; }
  };
}
