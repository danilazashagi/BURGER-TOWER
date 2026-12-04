// Burger Town (user-approved 2026-12-04, variant B): the walkable map that replaced the Empire screen.
// Layout (metres, 1 u = 1 m, north = -z, the camera looks north) mirrors the town.glb node contract; the GLB's
// empties override these points when present. Economy numbers (stage costs, $/min) stay in economy.ts.

import type { BusinessId } from './economy';

export type DistrictId = 'oldtown' | 'diner' | 'riverside' | 'docks' | 'skyline';

export interface DistrictSpec {
  id: DistrictId;
  name: string;
  /** 1-based level at which it opens (free, with its kitchen). Old Town opens the whole town. */
  openLevel: number;
  /** Chunk area [minX, minZ, maxX, maxZ] (town.glb `d<n>`; camera bounds once open). */
  rect: readonly [number, number, number, number];
  /** Area blocked while locked: inside the fence line (Main Street and the avenues stay walkable). */
  lock: readonly [number, number, number, number];
  /** Paving colour of the placeholder ground (the kitchen palette). */
  pave: string;
  accent: string;
}

export const DISTRICTS: readonly DistrictSpec[] = [
  { id: 'oldtown', name: 'Old Town', openLevel: 5, rect: [-20, -20, 20, 20], lock: [-16.2, -20, 16.2, 16.2], pave: '#e9d2b0', accent: '#e5322b' },
  { id: 'diner', name: 'Diner Boulevard', openLevel: 21, rect: [20, -20, 60, 20], lock: [23.9, -20, 60, 16.2], pave: '#d6efe9', accent: '#14a3a3' },
  { id: 'riverside', name: 'Riverside', openLevel: 41, rect: [-20, -60, 20, -20], lock: [-16.2, -60, 16.2, -26.5], pave: '#d9c3a6', accent: '#8a5a3a' },
  { id: 'docks', name: 'The Docks', openLevel: 61, rect: [-60, -20, -20, 20], lock: [-60, -20, -23.9, 16.2], pave: '#c9ced6', accent: '#f2b705' },
  { id: 'skyline', name: 'Skyline', openLevel: 81, rect: [20, -60, 60, -20], lock: [23.9, -60, 60, -26.5], pave: '#dde6f2', accent: '#1fb6ff' },
];

export interface PlotSpec {
  district: DistrictId;
  /** Plot centre (front = +z). */
  x: number;
  z: number;
  /** Footprint (m). */
  w: number;
  d: number;
  /** Pad centre on the ground. */
  padX: number;
  padZ: number;
  /** Placeholder: empire.glb stage scale (its plots are 6 x 6). */
  scale: number;
}

export const PLOTS: Readonly<Record<BusinessId, PlotSpec>> = {
  stand: { district: 'oldtown', x: -9, z: -5, w: 8, d: 8, padX: -9, padZ: 2.6, scale: 1.33 },
  truck: { district: 'oldtown', x: 9, z: -5, w: 10, d: 8, padX: 9, padZ: 2.6, scale: 1.33 },
  fastFood: { district: 'diner', x: 32, z: -5, w: 12, d: 12, padX: 32, padZ: 4.6, scale: 2 },
  driveThru: { district: 'diner', x: 49, z: -4, w: 14, d: 16, padX: 46.5, padZ: 7.6, scale: 2.3 },
  factory: { district: 'docks', x: -38, z: -4, w: 20, d: 18, padX: -38, padZ: 8.6, scale: 3 },
  premiumHouse: { district: 'riverside', x: 0, z: -41, w: 14, d: 14, padX: 0, padZ: -30.6, scale: 2.3 },
  franchise: { district: 'skyline', x: 40, z: -41, w: 16, d: 16, padX: 40, padZ: -29.6, scale: 2.6 },
};

export const TOWN = {
  /** Walkable bounds [minX, minZ, maxX, maxZ]. */
  bounds: [-60, -60, 60, 27] as const,
  playStop: { x: 0, z: 7.2, radius: 1.5 },
  spawn: { x: 0, z: 10.2 },
  fountain: { x: 0, z: -4.5, radius: 2.6 },
  /** Main Street: road z 16.5..23.5 (2 lanes), sidewalks either side; avenues at x = ±20; zebra crossings. */
  street: { z0: 16.5, z1: 23.5, walk: 2.5, crossX: [-26.5, -13.5, 0, 13.5, 26.5] as readonly number[], crossStreetX: [-20, 20] as readonly number[] },
  canal: { z0: -26, z1: -20, bridges: [[-25.3, -14.7], [-1.6, 1.6], [14.7, 25.3]] as ReadonlyArray<readonly [number, number]> },
  /** Raised blocks (sidewalks, plazas, plots) sit one curb step up: the player and walkers stand on it. */
  blockTop: 0.12,
  /** Kinematic controller. */
  player: { speed: 7, accelTime: 0.12, radius: 0.4, height: 1.75 },
  /** Pads: trigger radius, dwell before draining, full-price fill time T(c) = clamp(a + b·log10(c), min, max) s. */
  pad: { radius: 1.4, dwell: 0.4, fillA: 0.5, fillB: 0.25, fillMin: 1.0, fillMax: 2.0, coinsPerSec: 14 },
  /** Build moment: scaffold pop, then the stage rises (easeOutBack). */
  build: { scaffold: 0.3, rise: 0.6 },
  /** District opening moment on the first visit after its unlock (skippable). */
  openMoment: 1.5,
  /** Follow camera: fixed yaw, pitch, damped follow (critically damped spring time); `lead` aims this far north of the player. */
  camera: { pitch: 50, fovDesktop: 40, fovPortrait: 50, distDesktop: 19, distPortrait: 17, follow: 0.25, lookAhead: 0.35, lead: 2.5 },
  /** Life: pedestrians per open district, cars on Main Street. */
  life: { pedsPerDistrict: 6, cars: 7, carSpeed: 7, crossingStopDist: 4.5 },
} as const;

/** Full-price fill time for a cost c (s). */
export function padFillTime(cost: number): number {
  const P = TOWN.pad;
  const t = P.fillA + P.fillB * Math.log10(Math.max(1, cost));
  return Math.max(P.fillMin, Math.min(P.fillMax, t));
}

export function districtOf(id: BusinessId): DistrictSpec {
  return DISTRICTS.find((d) => d.id === PLOTS[id].district)!;
}

/** The town itself opens with Old Town. */
export const TOWN_OPEN_LEVEL = DISTRICTS[0].openLevel;
