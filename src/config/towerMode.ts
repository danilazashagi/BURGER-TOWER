// Experimental "tall tower" variant (2026-12-04 user request: restore the WOW effect). NOT approved yet.
// The mode is fixed for the whole page session: chosen at boot from `?tower=tall|classic`, else the saved
// choice (`burgerTower.towerMode`), else DEFAULT_TOWER_MODE. Switching saves the choice and reloads the page,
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
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'tall' || s === 'classic') return s;
  } catch { /* storage disabled */ }
  return DEFAULT_TOWER_MODE;
}

export const TOWER_MODE: TowerMode = read();
export const TALL = TOWER_MODE === 'tall';

/** Save the choice and reload (drops a `?tower=` override so the saved choice applies). */
export function setTowerMode(mode: TowerMode): void {
  try { localStorage.setItem(KEY, mode); } catch { /* ignore */ }
  try {
    const u = new URL(location.href);
    u.searchParams.delete('tower');
    location.replace(u.toString());
  } catch { /* ignore */ }
}
