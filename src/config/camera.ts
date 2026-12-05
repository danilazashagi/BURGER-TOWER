// Experimental run-camera presets for the TALL tower mode (2026-12-05 user request "camera redesign"; NOT approved,
// the user picks after a playtest). Chosen per page session like towerMode: `?cam=a|b|c|legacy`, else the saved
// choice (`burgerTower.camPreset`), else DEFAULT_CAM_PRESET. Switching saves the choice and reloads the page.
// - 'legacy' = the tall run camera before this change (FEEL.tall.cam, Game.tallRunCam), the revert path.
// - Presets only apply in TALL mode; classic tower mode keeps its camera bit-identical (this file is not read).
// - Camera only: nothing here feeds the simulation (real stack, hazards, payout are identical for every preset).
//
// Run camera rule of a preset (Game.presetRunCam), H = smoothed drawn pending height (u):
//   x = clamp((H - from) / (TOP_H - from)), e = 1 - (1 - x)^ease (smooth, saturating: fast early, flat at the top)
//   pitch / dist / ahead / lookY = lo + (hi - lo) e
//   look point = (follow px + side (1 - aim), lookY, plate z - ahead)
//   eye        = look point moved back along the view: horizontal (dist + ahead) behind it (+ the yawed side lever),
//                up by that horizontal length x tan(pitch); eye x = follow px + side
//   side       = side x smoothstep((H - sideFrom) / (sideTo - sideFrom)), eased in time at sideRate (no yaw swing)
// The classic formula (BALANCE.camera + FEEL.tower) frames H <= from exactly; the rule blends in with a smoothstep over
// `blend` u of H (no jump at the knee or at the blend). Eye and look follow the plate x with the SAME factor, so
// steering translates the view and never rotates it.
//
// Occlusion guarantee (measured, `__game.debugCam`): the drawn tower (r ~1.05 incl. melted cheese) hides no belt
// point >= 10 u ahead of the plate, on any lane, for any plate x; geometry: with eye height Y, the hidden strip ends at
// min(T D / (Y - T), D (r + 3.6 + px) / (cx - r)), so either the eye clears the top (portrait: steep) or a ~6-8 u
// lateral offset moves the strip off the belt (desktop 3/4 view).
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
  dist: readonly [number, number];  // u the eye sits behind the plate along the belt (distance cap = hi)
  ahead: readonly [number, number]; // u the look point sits ahead of the plate (on the belt)
  lookY: readonly [number, number]; // u look point height
  side: number;            // u lateral eye offset to +x (3/4 view) at full
  sideFrom: number;        // u drawn height where the side offset starts / is complete (smoothstep)
  sideTo: number;
  aim: number;             // 0 = view parallel to the belt, 1 = yawed back fully onto the plate lane
  follow: number;          // lateral follow of eye and look (same factor = no rotation from steering)
}

export interface RunCamPreset {
  label: string;
  desktop: RunCamAspect;
  portrait: RunCamAspect;
  sideRate: number;        // 1/s exponential easing of the side offset in time (slow: no swing)
  zoomRise: number;        // 1/s smoothing of H while the tower grows
  zoomFall: number;        // 1/s smoothing of H while it falls (a loss lowers the camera slowly)
}

/** Drawn height at which every preset curve is complete (12.5 u ceiling + a little). */
export const TOP_H = 12.6;

/**
 * Presets. Classic framing below `from` (3.0 u ~ 15-20 layers) is the v0.1 formula; numbers measured with
 * `__game.debugCam` at 1280x720 and 375x812 (PROJECT_STATE). Portrait has a 34 deg wide view, so a big lateral offset
 * would turn the belt out of frame: portrait presets clear the tower with height (steeper) instead.
 */
export const RUN_CAM: Record<Exclude<CamPreset, 'legacy'>, RunCamPreset> = {
  /** A "Base chase": look point on the belt just ahead of the plate, pitch 32 -> 45 deg, the eye rises ~11 -> 15 u,
   *  a 3/4 offset (7.75 u) keeps the lanes clear; the top crops above ~10.5 u (desktop). */
  a: {
    label: 'A',
    desktop: { from: 3, blend: 1.5, ease: 2, pitch: [32, 45], dist: [9.5, 8.5], ahead: [7.5, 4], lookY: [0.4, 2], side: 7.75, sideFrom: 4.2, sideTo: 7, aim: 0.5, follow: 1.3 },
    portrait: { from: 3, blend: 1.5, ease: 1.6, pitch: [31, 58], dist: [10.6, 5.2], ahead: [7.5, 8], lookY: [0.4, 1], side: 2.5, sideFrom: 6, sideTo: 10, aim: 0.8, follow: 1 },
    sideRate: 0.8, zoomRise: 2.2, zoomFall: 1.0,
  },
  /** B "High 3/4": higher and steeper (pitch -> 52 / 60 deg), the largest side offset; the whole tower in frame. */
  b: {
    label: 'B',
    desktop: { from: 3, blend: 1.5, ease: 1.6, pitch: [32, 52], dist: [9.5, 8.5], ahead: [7.5, 6], lookY: [0.4, 1.5], side: 8.5, sideFrom: 3.5, sideTo: 6.5, aim: 0.75, follow: 1.35 },
    portrait: { from: 3, blend: 1.5, ease: 1.6, pitch: [31, 60], dist: [10.6, 7], ahead: [7.5, 7], lookY: [0.4, 1], side: 4.5, sideFrom: 5, sideTo: 9, aim: 0.9, follow: 1 },
    sideRate: 0.8, zoomRise: 2.2, zoomFall: 1.0,
  },
  /** C "Low hero": the eye stays low (~10-11 u desktop) and the pitch flattens to 30 deg: the tower runs out of the
   *  top of the frame; the belt is seen past it. Portrait: the closest (dist 4.6), steep as the lanes require. */
  c: {
    label: 'C',
    desktop: { from: 3, blend: 1.5, ease: 2, pitch: [32, 30], dist: [9.5, 8], ahead: [7.5, 6], lookY: [0.4, 1.5], side: 7.75, sideFrom: 3, sideTo: 5, aim: 0.45, follow: 1.3 },
    portrait: { from: 3, blend: 1.5, ease: 1.6, pitch: [31, 54], dist: [10.6, 4.6], ahead: [7.5, 10], lookY: [0.4, 1], side: 2, sideFrom: 5, sideTo: 9, aim: 0.8, follow: 1 },
    sideRate: 0.8, zoomRise: 2.2, zoomFall: 1.0,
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
