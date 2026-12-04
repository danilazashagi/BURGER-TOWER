// Game-feel ("juice") tuning: purely visual timings and amplitudes.
// Nothing here changes gameplay outcomes; gameplay numbers live in balance.ts.

import type { Kind } from './ingredients';

/** Particle colors per ingredient (crumbs, sparkles, splats). */
export const KIND_FX_COLOR: Record<Kind, string> = {
  bunBottom: '#ffb347', bunTop: '#ffb347', patty: '#ff8a7a', cheese: '#ffd23f', lettuce: '#8fe35a',
  tomato: '#ff5a4a', bacon: '#ff8f6a', pickle: '#9ccc65',
  onion: '#f2c46a', chicken: '#f2c14e', egg: '#fff3c0', swiss: '#fff1a0', jalapeno: '#5fd13a', wagyu: '#d98a7a',
  mushroom: '#b98a64', clubBun: '#ffc27a', plant: '#9be36a',
  briocheBottom: '#e8933a', briocheTop: '#e8933a', charcoalBottom: '#6a6a72', charcoalTop: '#6a6a72',
};

export const FEEL = {
  flight: {
    popTime: 0.16,         // fraction of the flight spent in the launch pop (anticipation squash -> stretch)
    arcBoost: 1.25,        // extra arc height factor over BALANCE.stack.flyArc
    settleAt: 0.78,        // flight fraction by which tumbling has settled flat
    tumble: 0.85,          // max tumble angle (rad) mid-flight
    trailRate: 22,         // trail sparkles per second per flyer (capped per frame)
    trailBudget: 6,        // max trail sparkles per frame
  },
  land: {
    squash: 0.3,           // squash of the landed layer at impact
    squashDecay: 11,
    squashFreq: 34,
    rippleAmp: 0.09,       // compression wave traveling down the tower
    rippleDelayPerUnit: 0.045, // seconds per unit of depth from the top
    rippleFalloff: 0.22,   // amplitude falloff per unit of depth
    rippleDecay: 9,
    rippleFreq: 28,
    finishAmp: 0.22,       // ripple when the top bun lands at the finish
  },
  sway: {
    lagStiffness: 0.55,    // upper-tower spring stiffness relative to BALANCE.stack.swayStiffness
    lagDamping: 3.2,       // underdamped -> slight overshoot on direction changes
    lagRefHeight: 5,       // towers taller than this get a softer (heavier) upper section
    lagMinSoft: 0.35,
    lagWeight: 0.9,        // how much the upper section whips relative to the base lean
    lagFullHeight: 9,      // height at which the whip reaches full weight
    idleAmp: 0.0065,
  },
  fx: {
    sweepPerLayer: 0.022,  // transformation sweep delay per layer
    sweepMax: 0.55,        // max total sweep time for the whole tower
    revealTime: 0.42,      // shiver / pulse duration after a layer transforms
    spreadTime: 0.3,       // melted cheese / sauce spread duration
    steamTime: 0.9,        // cooked patties keep steaming this long
    smokeTime: 1.6,        // burnt layers keep smoking this long
    steamBudget: 3,        // max lingering steam/smoke puffs per frame
  },
  debris: {
    life: 1.35,
    bounce: 0.38,
  },
  hit: {
    stopKnife: 0.075,      // hit-stop (whole simulation frozen) in seconds
    stopPress: 0.09,
    stopLose: 0.07,
    stopSpoiled: 0.04,
    stopFinish: 0.05,
    kickStiffness: 260,
    kickDamping: 16,
  },
  money: {
    countRate: 12,         // money counter exponential count-up rate
  },
  /**
   * Visual stack (display list): only a sample of the real layers is drawn, each at full thickness.
   * Gameplay (count, height, cuts, value, recipes) always uses the real stack; these knobs are visual only.
   * Shown layers above the bun: m(k) = k for k <= knee, then knee + plateauExtra * (1 - e^(-(k - knee) / tau)).
   */
  tower: {
    knee: 15,              // the first 15 layers above the bun are always all shown (v0.1 look unchanged)
    plateauExtra: 22,      // D: the shown count approaches knee + D = 37
    tau: 22,               // must be >= D (slope 1 at the knee, never more shown than real)
    bottomZoneY: 3.0,      // every layer whose bottom is below this (stack space) is shown at its real y (knife 2.6, laser 2.0)
    topZone: 6,            // the top 6 layers are always shown (press removes 5)
    maxVisualHeight: 6.2,  // ceiling of the shown stack while running (+ the top bun at the finish, ~6.8)
    hysteresis: 1,         // trim/fill only when the shown count is off target by more than this
    protectAge: 0.45,      // never hide a layer younger than this (or one that is flashing / revealing)
    slideTime: 0.12,       // layers above a hidden layer slide down over about this long
    ceilingHidesPerEvent: 3, // extra hides allowed per landing to hold the height ceiling (thick bursts)
    debrisMaxPerHit: 16,   // debris pieces per loss (evenly picked from the shown removed layers)
    camMaxHeight: 6.8,     // the run camera follows the visual pending height up to this
  },
  /** Finish hero shot: low 3/4 orbit around the visual tower (Hv = visual height incl. the top bun). */
  hero: {
    orbitDelay: 0.2,       // s after the finish line before the orbit starts
    orbitTime: 1.2,        // s of the eased orbit
    swing: 0.55,           // rad, final orbit angle (≈ 31°)
    radiusMin: 7.5,
    radiusBase: 5,         // radius = max(radiusMin, radiusBase + radiusPerUnit * Hv); ≤ 12.5 at the 6.8 ceiling
    radiusPerUnit: 1.1,
    portraitRadius: 1.25,  // portrait: radius × this, capped at portraitMaxRadius
    portraitMaxRadius: 10.4, // = the v0.1 portrait radius at k = 15 + top bun; taller towers stop backing off (tall FOV)
    eyeBase: 2.4,          // eye height = eyeBase + eyePerUnit * Hv
    eyePerUnit: 0.55,
    lookBase: 0.5,         // look-at height = lookBase + lookPerUnit * Hv
    lookPerUnit: 0.45,
    boxWidth: 2.5,         // burger box footprint; its height = Hv + plate + boxHeadroom
    boxHeadroom: 0.5,
  },
  tutorialHintTime: 1.6,   // seconds of run time before the first-level hint hides
  capFloatInterval: 1.5,   // run seconds between "MAX!" texts when pickups arrive at the layer cap
  boxFlyMaxHeight: 4,      // the boxed burger flying to the kiosk shrinks to at most this height (tall towers)
  inputGuardMs: 350,       // after results close, pointer input can't start the run for this long (double clicks)
} as const;
