import { Game } from './game/Game';
import { createPlatform } from './platform/Platform';
import { loadAssets } from './render/Assets';

async function boot() {
  const platform = createPlatform();
  platform.loadingStart();
  const bar = document.querySelector<HTMLElement>('#boot .boot-bar');
  const txt = document.querySelector<HTMLElement>('#boot .boot-txt');
  await Promise.all([
    platform.init(),
    loadAssets((f) => {
      const pct = Math.round(f * 100);
      bar?.style.setProperty('--p', `${Math.max(4, pct)}%`);
      if (txt) txt.textContent = `Loading… ${pct}%`;
    }),
    // UI font must be ready before the 3D icons bake their labels (coin "$", badges)
    document.fonts?.load('900 1em "Nunito UI"').catch(() => undefined),
  ]);
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const game = new Game(canvas, platform);
  await game.start();
  platform.loadingStop();
  document.getElementById('boot')?.classList.add('hide');
  if (import.meta.env.DEV) {
    // Dev/test hooks
    (window as unknown as Record<string, unknown>).__game = Object.assign(game, {
      shot: async (name: string) => {
        game.debugStep(0);
        const data = game.renderer.domElement.toDataURL('image/png');
        await fetch('/__screenshot', { method: 'POST', body: JSON.stringify({ name, data }) });
        return 'saved';
      },
    });
  }
}

boot().catch((e) => {
  const b = document.querySelector('#boot .boot-txt') ?? document.getElementById('boot');
  if (b) b.textContent = `Failed to start: ${e instanceof Error ? e.message : e}`;
  console.error(e);
});
