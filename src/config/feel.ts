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
  tutorialHintTime: 1.6,   // seconds of run time before the first-level hint hides
  capFloatInterval: 1.5,   // run seconds between "MAX!" texts when pickups arrive at the layer cap
  boxFlyMaxHeight: 4,      // the boxed burger flying to the kiosk shrinks to at most this height (tall towers)
  inputGuardMs: 350,       // after results close, pointer input can't start the run for this long (double clicks)
} as const;
