// Burger Plaza (Empire v2, user-approved 2026-12-05; replaces the Burger Town map): an island plaza on calm water,
// 6 zones (≈ the 5 kitchens + endless) behind low toy walls. Zones open free with their level; a zone's gate wall
// sinks on the first visit after it opens. Metres, 1 u = 1 m, north = −z, the camera looks north.
// Positions (lots, pads, queues, walls) live in plazaLayout.ts; plaza.glb empties override them when loaded.
// Economy numbers (stage costs, $/min) stay in economy.ts.

export type ZoneId = 1 | 2 | 3 | 4 | 5 | 6;

export interface ZoneTheme {
  wall: string;
  wallDark: string;
  cap: string;
  floor: string;
  walk: string;
  lot: string;
  lotField: string;
  rim: string;
  /** Banner / strip accent. */
  accent: string;
}

export interface ZoneSpec {
  id: ZoneId;
  name: string;
  /** 1-based level at which it opens (free). Zone 1 opens the plaza. Save bit = id − 1 (v3 districts 0..4 = zones 1..5). */
  openLevel: number;
  /** Kitchen icon for the HUD strip. */
  icon: string;
  theme: ZoneTheme;
}

export const ZONES: readonly ZoneSpec[] = [
  { id: 1, name: 'Burger Street', openLevel: 5, icon: 'k_classic', theme: { wall: '#f2553f', wallDark: '#e04431', cap: '#ff8c70', floor: '#ffdcb8', walk: '#fff4e3', lot: '#fffaf2', lotField: '#ffe9cf', rim: '#f7d6b4', accent: '#e5322b' } },
  { id: 2, name: 'Diner Boulevard', openLevel: 21, icon: 'k_diner', theme: { wall: '#26c2b0', wallDark: '#1aae9e', cap: '#6fe0d0', floor: '#a6e8d6', walk: '#f0fbf7', lot: '#f8fffd', lotField: '#d8f6ee', rim: '#bfe9de', accent: '#14a3a3' } },
  { id: 3, name: 'Piazza', openLevel: 41, icon: 'k_premium', theme: { wall: '#e07a4a', wallDark: '#c9673a', cap: '#ffb38a', floor: '#f6d2b0', walk: '#fff6ea', lot: '#fffaf4', lotField: '#fbe4cc', rim: '#efcfb0', accent: '#c0582e' } },
  { id: 4, name: 'Harbour Market', openLevel: 61, icon: 'k_factory', theme: { wall: '#4f7fc4', wallDark: '#3f6db0', cap: '#ffd23f', floor: '#c7d8ee', walk: '#f2f6fc', lot: '#f9fbff', lotField: '#dde8f6', rim: '#c3d3ea', accent: '#2f6fd1' } },
  { id: 5, name: 'Skyline', openLevel: 81, icon: 'k_future', theme: { wall: '#3cc8e8', wallDark: '#26b2d4', cap: '#e9fbff', floor: '#d3eef6', walk: '#f6fdff', lot: '#fbfeff', lotField: '#e0f4fa', rim: '#c6e6f0', accent: '#1fb6ff' } },
  { id: 6, name: 'Grand Pier', openLevel: 101, icon: 'k_future', theme: { wall: '#b78ae0', wallDark: '#a274d0', cap: '#ffd76a', floor: '#e8dcf6', walk: '#fdfaff', lot: '#fffdff', lotField: '#efe6fa', rim: '#dccdee', accent: '#9a5bd6' } },
];

/** Grey palette of a zone that is still locked (floor, walls, lots); its colours flip in when it opens. */
export const LOCKED_TINT = '#d5d8df';

export const TOWN = {
  /** Kinematic controller. */
  player: {
    speed: 7, accelTime: 0.12, radius: 0.4, height: 1.75,
    /**
     * player.glb locomotion blend (m/s, s): idle → walk between idleBelow and walkAbove, walk → run between runFrom
     * and runTo (≈ 2 m/s centre); weights ease with time constant blendTau (95% in ≈ 3τ ≈ 0.2 s); one-shot (cheer)
     * fades over shotFade.
     */
    anim: { idleBelow: 0.08, walkAbove: 0.35, runFrom: 1.6, runTo: 2.6, blendTau: 0.07, shotFade: 0.2 },
  },
  /**
   * Pads: dwell before draining, full-price fill time T(c) = clamp(a + b·log10(c), min, max) s, coins/s flying from
   * the player into the pad, trigger = pad rect + margin. Sizes: big 4.2 × 3.0, mini 3.0 × 2.3 (plaza TA layout).
   */
  pad: { dwell: 0.4, fillA: 0.5, fillB: 0.25, fillMin: 1.0, fillMax: 2.0, coinsPerSec: 14, margin: 0.3, big: [4.2, 3.0] as const, mini: [3.0, 2.3] as const },
  /** Coin sound: at most this many per second (pitch rises along the payment). */
  coinSfxPerSec: 9,
  /** Build moment: scaffold pop, then the stage rises with a squash / bounce. */
  build: { scaffold: 0.3, rise: 0.6 },
  /** Zone opening moment (first visit after it opens; skippable): camera ease, wall wave, tile flip, banner. */
  openMoment: { camIn: 0.6, wave: 1.2, reveal: 1.6, hold: 2.6, camOut: 0.6 },
  /** Play stop radius. */
  playStopRadius: 1.5,
  /**
   * Follow camera: fixed yaw, pitch, damped follow (critically damped spring time); `lead` aims this far north of the
   * player. The distance fits `viewWidth*` metres across the screen at the focus (phones see a narrower strip),
   * clamped to [distMin, distMax] and fixed per aspect (only resize changes it). The spring is stepped exactly (no
   * dt clamp: a frame hitch never makes it lag and catch up). The look-ahead uses the eased player velocity.
   */
  camera: { pitch: 50, fovDesktop: 40, fovPortrait: 55, viewWidthDesktop: 32, viewWidthPortrait: 14.5, distMin: 18, distMax: 34, follow: 0.25, lookAhead: 0.35, lead: 2.5 },
  wall: { h: 0.8, t: 1.3, block: 2.4 },
  /** Lot plate height (the businesses stand on it). */
  lotY: 0.16,
  waterY: -0.55,
} as const;

/** Full-price fill time for a cost c (s). */
export function padFillTime(cost: number): number {
  const P = TOWN.pad;
  const t = P.fillA + P.fillB * Math.log10(Math.max(1, cost));
  return Math.max(P.fillMin, Math.min(P.fillMax, t));
}

export function zoneSpec(id: number): ZoneSpec {
  return ZONES[Math.max(0, Math.min(ZONES.length - 1, id - 1))];
}

/** The plaza itself opens with zone 1. */
export const TOWN_OPEN_LEVEL = ZONES[0].openLevel;
