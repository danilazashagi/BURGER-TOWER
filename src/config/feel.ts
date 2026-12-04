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
   * Adaptive growth curve (per level, visual only): f(k) = 0 up to the knee, then 1 - (1 - x)^p with
   * x = (k - knee) / (kFull - knee). The height ceiling rises with f from ceilingKnee to maxVisualHeight and the shown
   * count target is min(k, knee + D f). kFull comes from the level's expected good-run count (estimated at level start
   * from the spec + upgrades, `growth`): the ceiling passes reachShare of the max at reachAt of the run's growth.
   */
  tower: {
    knee: 15,              // the first 15 layers above the bun are always all shown (v0.1 look unchanged)
    plateauExtra: 27,      // D: shown count cap knee + D = 42 (only very thin layers reach it; the ceiling binds first,
                           // at ~33-36 shown for an average mix: 37 -> ~34, -10%)
    easePower: 2,          // ease-out power of the curve after the knee
    reachAt: 0.82,         // a good run reaches ~max height after this share of its layer growth
    reachShare: 0.95,      // ...meaning the ceiling is at this share of maxVisualHeight
    minSpan: 10,           // kReach >= knee + this (short runs)
    defaultExpected: 60,   // expected count when no level set one (dev stacks)
    // expected good-run count (LevelCheck.expectedRunLayers), calibrated against debugSim bot runs:
    // start + reach * r * (1 + doubleChance * dbl) + drops * d + add5 * a + x2cheese * c, then * (1 + x2patty * p)
    growth: { reach: 0.82, double: 1.0, drops: 1.1, add5: 2.6, x2cheese: 1.35, x2patty: 0.05 },
    bottomZoneY: 3.0,      // every layer whose bottom is below this (stack space) is shown at its real y (knife 2.6, laser 2.0)
    topZone: 6,            // the top 6 layers are always shown (press removes 5)
    ceilingKnee: 3.6,      // the height ceiling at the knee; it eases to maxVisualHeight along the count curve
    maxVisualHeight: 5.58, // ceiling of the shown stack while running (+ the top bun at the finish, ~6.2); 2026-12-04: 6.2 -> 5.58 (-10%)
    hysteresis: 1,         // trim/fill only when the shown count is off target by more than this
    protectAge: 0.2,       // never hide a layer younger than this (or one that is flashing / revealing); its landing squash is ~90% done
    recentKeep: 0,         // the layers just under the top zone stay shown too (a layer leaving the top zone lingers)
    slideTime: 0.08,       // critically damped close of the space a hidden layer leaves (≈ 95% after 0.38 s)
    landHidesMax: 2,       // hides per landing; their total height never exceeds the hide credit
    hideCreditMax: 0.4,    // credit = height landed since the tower went over budget (> the thickest layer, so any layer can go)
    settleDelay: 0.6,      // s after the last landing (and no items in flight) before the display converges
    settleInterval: 0.25,  // s between convergence steps (1 hide or reveal, +1 per 8 layers of excess)
    overSlack: 0.35,       // u over the ceiling at which the convergence step also runs during continuous landings
    debrisMaxPerHit: 16,   // debris pieces per loss (evenly picked from the shown removed layers)
    camMaxHeight: 6.12,    // the run camera follows the visual pending height up to this (6.8 -> 6.12 with the ceiling)
    // Run camera above camRiseFrom (blended in over camBlendLayers layers past the knee, so k <= 15 is untouched):
    // extra eye height and look-ahead per unit, so the tower top stays in the lower half of the screen and the
    // sightline over it meets the belt < 10 u ahead.
    camRiseFrom: 3.0,
    camRise: 1.2,
    camLookFar: 0.5,
    camBlendLayers: 10,
  },
  /**
   * Finish hero shot: a low 3/4 orbit framed on the drawn tower (plate to top bun, Hf = visual height + the
   * top bun until it lands). The camera distance is solved from the FOV so the subject fills `fill*` of the
   * frame height (capped by `maxWidthFill` of the frame width); when the box drops the subject blends to the box.
   */
  hero: {
    orbitDelay: 0.2,       // s after the finish line before the orbit starts
    orbitTime: 1.2,        // s of the eased orbit swing
    swing: 0.44,           // rad, eased swing (≈ 25°)
    drift: 0.05,           // rad/s, slow constant drift from orbitDelay on, so the shot never freezes (≈ 31° at the box)
    fillLandscape: 0.62,   // subject height / frame height
    fillPortrait: 0.62,
    maxWidthFill: 0.72,    // subject width / frame width (short burgers in portrait are width-limited)
    towerWidth: 2.3,       // framed width of the tower (plate Ø ≈ 2.46, bun Ø ≈ 1.7, melted cheese)
    minDistance: 4.2,      // closest eye distance (small burgers on desktop)
    pitchLow: 17,          // deg looking down at a short burger (shows the bun dome)
    pitchTall: 9,          // deg at the 6.12 u plateau: the eye sits below the top bun, a heroic look up the tower
    pitchRefHeight: 6.12,
    lookFrac: 0.52,        // look-at height as a fraction of the subject height (the pitch shifts the frame; ≈ centred)
    boxFill: 0.54,         // subject height / frame height while the open box is framed (box + lid room)
    boxBlendTime: 0.35,    // s after the box appears to blend the framing from the tower to the open box
    boxLidRoom: 2.4,       // framed height above the box for the open lid (it reaches ≈ 2.7 u above the box at landing)
    boxSilhouette: 1.55,   // the square box seen at the orbit angle (≈ 1.37× its width) plus near-side perspective
    flightPrepStart: 0.5,  // s after the box appears: while the lid shuts the frame opens up to the flight arc...
    flightPrepTime: 0.35,
    flightFrameHeight: 7.4, // ...so the subject is at least this tall (the box arc peaks ≈ 7 u)
    flightCamTime: 0.95,   // s from the box lift-off for the camera to blend from the hero frame to the kiosk view
    flightLookRate: 9,     // 1/s look smoothing while the box flies (the eye keeps the slower finish smoothing)
    boxWidth: 2.5,         // burger box footprint; its height = Hv + plate + boxHeadroom
    boxHeadroom: 0.5,
  },
  tutorialHintTime: 1.6,   // seconds of run time before the first-level hint hides
  boxFlyMaxHeight: 4,      // the boxed burger flying to the kiosk shrinks to at most this height (tall towers)
  inputGuardMs: 350,       // after results close, pointer input can't start the run for this long (double clicks)
} as const;
