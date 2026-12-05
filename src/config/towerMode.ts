// Experimental "tall tower" variant (2026-12-04 user request: restore the WOW effect). NOT approved yet.
// The mode is fixed for the whole page session: chosen at boot from `?tower=tall|classic`, else DEFAULT_TOWER_MODE
// (v0.3: URL switch only; a choice saved by an older build is ignored and cleared). Switching reloads the page,
// so no system has to swap models or knobs at runtime. 'classic' = the committed 2026-12-04 behaviour (a335960).
// Gameplay (real stack, hazards, cooking, recipes, economy) is identical in both modes: only visuals differ.

export type TowerMode = 'classic' | 'tall';

export const DEFAULT_TOWER_MODE: TowerMode = 'tall';
const KEY = 'burgerTower.towerMode';

function read(): TowerMode {
  try {
    const q = new URLSearchParams(location.search).get('tower');
    if (q === 'tall' || q === 'classic') return q;
  } catch { /* no location (node tests) */ }
  try { localStorage.removeItem(KEY); } catch { /* storage disabled */ }
  return DEFAULT_TOWER_MODE;
}

export const TOWER_MODE: TowerMode = read();
export const TALL = TOWER_MODE === 'tall';

/** Dev: reload with `?tower=<mode>` (the choice is not saved). */
export function setTowerMode(mode: TowerMode): void {
  try {
    const u = new URL(location.href);
    u.searchParams.set('tower', mode);
    location.replace(u.toString());
  } catch { /* ignore */ }
}
