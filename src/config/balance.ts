// Central balance configuration. Tweak numbers here, not in game code.
// v0.2 stations/obstacles read their numbers from the designer data in content.ts
// (STATIONS_V2 / HAZARDS_V2) through KITCHEN_STATIONS / KITCHEN_HAZARDS below.

import { HAZARDS_V2, STATIONS_V2, type HazardId, type StationId } from './content';

export const BALANCE = {
  track: {
    width: 7.2,            // conveyor belt width
    playerLimit: 2.85,     // max |x| of plate center
    /** Share of authored track pickups kept (lines/clusters thinned evenly in segments.ts; stations, gates and
     *  start ingredients are unchanged). 2026-12-04 user request: -30% on every level. */
    pickupDensity: 0.7,
    /** 2026-12-04 user request: belt speed +20%. Every level speed (v0.1 L1-5, kitchen ramps, endless) is
     *  multiplied by `speedScale` when the LevelDef is built (LevelComposer); the authored numbers in levels.ts /
     *  progression.ts stay the "authored" speeds. */
    speedScale: 1.2,
    /** Along-track scale applied when a level is expanded (LevelCheck.expandLevel): every segment position, gap,
     *  pickup spacing and the level length grow by this, object sizes (stations, hot plates, collision depths)
     *  don't. Equal to `speedScale`, so reaction times, run seconds, pickups per second and hazard timing stay
     *  exactly as before; only the on-screen speed is higher. Authored distances in config are "authored units". */
    zScale: 1.2,
  },
  player: {
    baseSpeed: 9.2,        // units per second
    steerSmoothing: 20,    // higher = snappier follow of target x
    keySpeed: 9.5,         // A/D / arrows: units per second
    dragScreenFraction: 0.62, // fraction of screen width (capped) that maps to full track width
    hitRadius: 0.82,       // lateral collision radius of the burger
    startDelay: 0,
  },
  stack: {
    maxLayers: 220,
    flyDuration: 0.38,
    flyArc: 1.6,
    gateStagger: 0.06,     // delay between items spawned by gates
    swayStiffness: 38,
    swayDamping: 7.5,
    swayFromVelocity: 0.055,
    swayMaxPerUnit: 0.075, // max top displacement per unit of stack height
    squashImpulse: 0.07,
    comboWindow: 0.75,     // seconds between pickups that keep the combo alive
  },
  camera: {
    fovLandscape: 52,
    fovPortrait: 66,
    baseHeight: 7.2,
    baseDistance: 7.4,
    heightPerUnit: 1.3,    // extra camera height per unit of burger height (keeps road visible over the tower)
    distancePerUnit: 0.7,
    lookAhead: 6.5,
    lookAheadPerUnit: 0.35,
    lookHeightFactor: 0.12,
    followSmoothing: 6,
    zoomSmoothing: 2.2,
    lateralFollow: 0.55,   // how much the camera follows player x
  },
  stations: {
    grillCookValueBonus: 0, // handled through cook state values
    sauceMultiplier: 0.12,  // +12% final value per sauce pass
    maxSaucePasses: 3,
    cheeseFallbackSlices: 2, // cheese station adds slices if no patties to melt
  },
  obstacles: {
    knifeCutHeight: 2.6,    // layers above this height (from plate) are sliced off
    knifeMinCut: 2,
    hotplateBurn: 4,        // layers burned by a hot surface
    spoiledLayers: 3,       // top layers spoiled by a rotten ingredient
    pressLayers: 5,         // top layers crushed by a press
    pressPeriod: 2.4,
    /** Presses sit flush to one belt edge (never centred): footprint crosses the centre line by at most
     *  `pressMaxCross` and the other side keeps at least `minFreeLane` of belt clear (validator rule). */
    pressMaxCross: 0.2,
    minFreeLane: 3.4,
    /** Edge press width: flush, it spans edge -> 0.2 past centre (the old x ±1.7 w 3.0 hit reach), 3.4 free. */
    pressWidth: 3.8,
    /** Fork-lane press: stays inside its lane, clear of the divider (the lane is blocked either way). */
    pressForkWidth: 3.0,
    hitCooldown: 0.5,
  },
  gates: {
    addCount: 5,
    loseCount: 4,
    valueUp: 0.25,
    valueDown: 0.2,
    burnFraction: 0.5,
  },
  economy: {
    qualityBonusPerCooked: 2, // finish bonus per perfectly cooked patty
    heightBonusPerLayer: 0.5,
  },
  upgrades: {
    startIngredients: { max: 12, baseCost: 120, growth: 1.42, perLevel: 1 },
    burgerValue: { max: 15, baseCost: 150, growth: 1.45, perLevel: 0.15 },
    multiplier: { max: 10, baseCost: 200, growth: 1.5, perLevel: 0.1 },
  },
} as const;

export type UpgradeId = keyof typeof BALANCE.upgrades;

export function upgradeCost(id: UpgradeId, level: number): number {
  const u = BALANCE.upgrades[id];
  return Math.round((u.baseCost * Math.pow(u.growth, level)) / 5) * 5;
}

// ---------------------------------------------------------------- v0.2 stations & obstacles

const st = (id: StationId) => STATIONS_V2.find((x) => x.id === id)!.params as Readonly<Record<string, number | boolean | string>>;
const hz = (id: HazardId) => HAZARDS_V2.find((x) => x.id === id)!;
const num = (v: unknown, d: number) => (typeof v === 'number' ? v : d);

export const KITCHEN_STATIONS = {
  dispenserStagger: num(st('dispenser').staggerSec, 0.06),
  megaStagger: num(st('megaDispenser').staggerSec, 0.05),
  doubleGrillBonusPerCooked: num(st('doubleGrill').bonusPerCooked, 1),
  doubleGrillMaxBonus: num(st('doubleGrill').maxBonus, 4),
  toasterValue: num(st('toaster').valueMult, 0.15),
  slicerExtraPerVeg: num(st('slicer').extraPerVeg, 1),
  slicerMaxExtra: num(st('slicer').maxExtra, 6),
  bbqMultiplier: num(st('bbq').multPerPass, 0.12),
  recipeKitMaxItems: num(st('recipeDispenser').maxItems, 5),
} as const;

export const KITCHEN_HAZARDS = {
  dispenserCount: num(st('dispenser').count, 4),
  dispenserMax: num(st('dispenser').maxCount, 6),
  dispenserWidth: num(st('dispenser').defaultWidth, 3.4),
  megaDispenserCount: num(st('megaDispenser').count, 8),
  /**
   * Barrier spatula (2026-12-04 user request): a long-handled spatula hinged on a post outside one belt edge
   * (hinge axis along the track). Cycle from activation (s = 0): slam (fast ease-in drop to horizontal), hold
   * down, rise (ease-out), raised, then the telegraph wind-up (`telegraph` s before the next slam).
   * Dangerous while s < on (= slam + hold). Danger zone: from the hinge-side belt edge to the blade tip, which
   * stops `tipPastCentre` past the centre line, so the other side keeps width/2 - tipPastCentre (3.4 u) free.
   */
  spatula: {
    layers: hz('spatula').damage.layers,
    period: hz('spatula').timing!.periodSec,
    telegraph: hz('spatula').timing!.telegraphSec ?? 0.45,
    slam: 0.12,
    hold: 0.5,
    on: hz('spatula').timing!.activeSec ?? 0.62,
    rise: 0.5,
    tipPastCentre: hz('spatula').motion!.halfWidth,
    /** Hinge x from the belt centre (post just outside the belt edge) and height above the belt. */
    hingeX: 4.15,
    hingeY: 0.95,
    /** Track depth of the hit window (|d - hazard d| <), i.e. the blade width along the belt / 2. */
    depth: 0.6,
  },
  hands: { layers: hz('hands').damage.layers, period: hz('hands').timing!.periodSec, on: hz('hands').timing!.activeSec!, telegraph: hz('hands').timing!.telegraphSec ?? 0.4, reach: 1.0 },
  flambe: { layers: hz('flambe').damage.layers, period: hz('flambe').timing!.periodSec, on: hz('flambe').timing!.activeSec!, telegraph: hz('flambe').timing!.telegraphSec ?? 0.5 },
  claw: { layers: hz('claw').damage.layers, range: hz('claw').motion!.halfWidth, speed: hz('claw').motion!.speed ?? 3, ring: 0.85 },
  laser: { height: hz('laser').damage.height!, minCut: hz('laser').damage.minLayers ?? 2, period: hz('laser').timing!.periodSec, on: hz('laser').timing!.activeSec!, telegraph: hz('laser').timing!.telegraphSec ?? 0.4 },
  /** Fairness: every timed hazard leaves at least this many seconds per cycle safe (spec rule). */
  minSafeWindow: 1.2,
} as const;
