// Experimental run-camera presets for the TALL tower mode (2026-12-05 user request "camera redesign"; NOT approved,
// the user picks after a playtest). Chosen per page session like towerMode: `?cam=a|b|c|legacy`, else the saved
// choice (`burgerTower.camPreset`), else DEFAULT_CAM_PRESET. Switching saves the choice and reloads the page.
// - 'legacy' = the tall run camera before this change (FEEL.tall.cam, Game.tallRunCam), the revert path.
// - Presets only apply in TALL mode; classic tower mode keeps its camera bit-identical (this file is not read).
// - Camera only: nothing here feeds the simulation (real stack, hazards, payout are identical for every preset).
//
// Run camera rule of a preset (Game.presetRunCam), H = smoothed drawn pending height (u), v = smoothed level speed:
//   x = clamp((H - from) / (TOP_H - from)), e = 1 - (1 - x)^ease (smooth, saturating: fast early, flat at the top)
//   s = clamp((v - speedLo) / (speedHi - speedLo)) (preset C only; 0 when speedDist = speedPitch = speedAhead = 0)
//   pitch = lo + (hi - lo) e + speedPitch s;  dist = min(maxDist, lo + (hi - lo) e + speedDist s)
//   ahead = lo + (hi - lo) e + speedAhead s;  lookY = lo + (hi - lo) e
//   look point = (follow px, lookY, plate z - ahead): straight down the belt, never sideways
//   eye        = (follow px, lookY + (dist + ahead) tan(pitch), plate z + dist)
// CENTERED (user feedback 2026-12-05): no lateral offset and no yaw. Eye and look follow the plate x with the SAME
// factor, so steering translates the view and never rotates it; the burger stays near the frame centre in x.
// The classic formula (BALANCE.camera + FEEL.tower) frames H <= from exactly; the rule blends in with a smoothstep over
// `blend` u of H (no jump at the knee or at the blend). FOV stays 52 / 66 deg: a taller tower or a faster level pulls
// the eye back and up (vertical composition), the plate sits low in the frame and the top may crop.
//
// Occlusion (measured, `__game.debugCam`): centred, the drawn tower always hides a strip of belt straight behind it.
// With eye height Y over the tower top T and horizontal distance D, the strip in the player's own lane ends at
// ~T D / (Y - T); the presets raise Y (steeper pitch, longer look-ahead) to shorten it. Numbers in PROJECT_STATE.
import { TALL } from './towerMode';

export type CamPreset = 'a' | 'b' | 'c' | 'legacy';
export const CAM_PRESETS: readonly CamPreset[] = ['a', 'b', 'c', 'legacy'];
export const DEFAULT_CAM_PRESET: CamPreset = 'a';
const KEY = 'burgerTower.camPreset';

function read(): CamPreset {
  const ok = (s: string | null): s is CamPreset => s === 'a' || s === 'b' || s === 'c' || s === 'legacy';
  try {
    const q = new URLSearchParams(location.search).get('cam');
    if (ok(q)) return q;
  } catch { /* no location (node tests) */ }
  try {
    const s = localStorage.getItem(KEY);
    if (ok(s)) return s;
  } catch { /* storage disabled */ }
  return DEFAULT_CAM_PRESET;
}

export const CAM_PRESET: CamPreset = read();

/** Save the choice and reload (drops a `?cam=` override so the saved choice applies). */
export function setCamPreset(p: CamPreset): void {
  try { localStorage.setItem(KEY, p); } catch { /* ignore */ }
  try {
    const u = new URL(location.href);
    u.searchParams.delete('cam');
    location.replace(u.toString());
  } catch { /* ignore */ }
}

/** One aspect's run-camera curve (see the file header). Pairs are [at H = from, at H = TOP_H]. */
export interface RunCamAspect {
  from: number;            // u drawn height where the preset starts to take over from the classic formula
  blend: number;           // u of drawn height for the smoothstep blend classic -> preset
  ease: number;            // power of the saturating curve
  pitch: readonly [number, number]; // deg down from the eye to the look point
  dist: readonly [number, number];  // u the eye sits behind the plate along the belt
  ahead: readonly [number, number]; // u the look point sits ahead of the plate (on the belt, straight ahead)
  lookY: readonly [number, number]; // u look point height
  follow: number;          // lateral follow of eye and look (same factor = no rotation from steering)
  maxDist: number;         // u cap of dist (speed term included)
}

export interface RunCamPreset {
  label: string;
  desktop: RunCamAspect;
  portrait: RunCamAspect;
  zoomRise: number;        // 1/s smoothing of H while the tower grows
  zoomFall: number;        // 1/s smoothing of H while it falls (a loss lowers the camera slowly)
  /** Level speed term (u/s, runtime): s = clamp((v - speedLo) / (speedHi - speedLo)) adds these at s = 1. */
  speedLo: number;
  speedHi: number;
  speedDist: number;       // u pull-back
  speedPitch: number;      // deg steeper (the eye rises)
  speedAhead: number;      // u further look-ahead
  speedRate: number;       // 1/s smoothing of the speed term (levels change speed only at load)
}

/** Drawn height at which every preset curve is complete (12.5 u ceiling + a little). */
export const TOP_H = 12.6;

const NO_SPEED = { speedLo: 11, speedHi: 16.2, speedDist: 0, speedPitch: 0, speedAhead: 0, speedRate: 1.5 };

/**
 * Centred presets (user feedback 2026-12-05). Classic framing below `from` (3.0 u ~ 15-20 layers) is the v0.1
 * formula; follow 0.55 = the classic eye follow. Numbers measured with `__game.debugCam` at 1280x720 and 375x812.
 * The plate stays above the value pill (<= ~0.85 of the height from the top on desktop).
 */
export const RUN_CAM: Record<Exclude<CamPreset, 'legacy'>, RunCamPreset> = {
  /** A "Centered balanced": pitch 32 -> 50 deg (portrait 31 -> 58), pulls back 9.5 -> 11 u, the look point 9 u
   *  ahead; the plate at ~0.8 (desktop) / ~0.68 (portrait) of the frame height from the top. */
  a: {
    label: 'A',
    desktop: { from: 3, blend: 1.5, ease: 1.6, pitch: [32, 50], dist: [9.5, 11], ahead: [7.5, 9], lookY: [0.4, 1.2], follow: 0.55, maxDist: 12 },
    portrait: { from: 3, blend: 1.5, ease: 1.6, pitch: [31, 57], dist: [10.6, 11], ahead: [7.5, 7], lookY: [0.4, 1.2], follow: 0.55, maxDist: 12 },
    zoomRise: 2.2, zoomFall: 1.0, ...NO_SPEED,
  },
  /** B "Centered + forward look": the look point runs further down the belt (-> 12-14 u), so the plate sits lower
   *  and more track shows above the tower; the longer lever also lifts the eye (shorter hidden strip). */
  b: {
    label: 'B',
    desktop: { from: 3, blend: 1.5, ease: 1.6, pitch: [32, 49], dist: [9.5, 11], ahead: [7.5, 12], lookY: [0.4, 0.6], follow: 0.55, maxDist: 12 },
    portrait: { from: 3, blend: 1.5, ease: 1.6, pitch: [31, 53], dist: [10.6, 11], ahead: [7.5, 13], lookY: [0.4, 0.6], follow: 0.55, maxDist: 12 },
    zoomRise: 2.2, zoomFall: 1.0, ...NO_SPEED,
  },
  /** C "Centered + adaptive zoom": A with a larger height pull-back (-> 12 u) plus a level-speed term: from 11 to
   *  16.2 u/s the eye backs off up to +1.5 u, tilts up to +3 deg steeper and looks +3 u further ahead (max 13.5 u). */
  c: {
    label: 'C',
    desktop: { from: 3, blend: 1.5, ease: 1.4, pitch: [32, 49], dist: [9.5, 12], ahead: [7.5, 9], lookY: [0.4, 1.2], follow: 0.55, maxDist: 13.5 },
    portrait: { from: 3, blend: 1.5, ease: 1.4, pitch: [31, 55], dist: [10.6, 12], ahead: [7.5, 8], lookY: [0.4, 1.2], follow: 0.55, maxDist: 13.5 },
    zoomRise: 2.2, zoomFall: 1.0,
    speedLo: 11, speedHi: 16.2, speedDist: 1.5, speedPitch: 3, speedAhead: 3, speedRate: 1.5,
  },
};

/** The active preset, or null (legacy tall camera, or classic tower mode). */
export const ACTIVE_RUN_CAM: RunCamPreset | null = TALL && CAM_PRESET !== 'legacy' ? RUN_CAM[CAM_PRESET] : null;

/**
 * Finish, whole-burger shot (presets only; replaces the legacy crane tilt-up on big towers): from the line until the
 * top bun lands, an exact frustum fit (Game.fitFrame) over the burger column from the plate to the landing top bun,
 * a low 3/4 view with a slow yaw drift. Weighted by the finish size factor z like the crane (z = 0: the hero orbit,
 * which already frames the whole burger). After the landing the scale shot and the pickup shot follow unchanged.
 */
export const FINISH_WHOLE = {
  desktop: { yaw: 0.44, pitch: 9, fillW: 0.86, fillH: 0.8, lowBias: 0.5, nearDist: 6.5 },
  portrait: { yaw: 0.3, pitch: 9, fillW: 0.8, fillH: 0.8, lowBias: 0.5, nearDist: 6 },
  drift: 0.05,             // rad/s
  margin: 0.3,             // u framed above the top bun / beside the plate
  follow: 4.5,             // 1/s camera smoothing toward the finish targets (the run uses 3)
};
