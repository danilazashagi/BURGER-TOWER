import { Game } from './game/Game';
import { createPlatform } from './platform/Platform';

async function boot() {
  const platform = createPlatform();
  platform.loadingStart();
  await platform.init();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const game = new Game(canvas, platform);
  game.start();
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
  const b = document.getElementById('boot');
  if (b) b.textContent = `Failed to start: ${e instanceof Error ? e.message : e}`;
  console.error(e);
});
