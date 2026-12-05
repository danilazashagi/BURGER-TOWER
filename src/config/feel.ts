// Game-feel ("juice") tuning: purely visual timings and amplitudes.
// Nothing here changes gameplay outcomes; gameplay numbers live in balance.ts.

import type { Kind } from './ingredients';
import { TALL } from './towerMode';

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
    squash: 0.34,          // squash of the landed layer at impact (juice pass: 0.3 -> 0.34)
    squashDecay: 9.5,      // (11 -> 9.5: one more visible wobble)
    squashFreq: 34,
    rippleAmp: 0.09,       // compression wave traveling down the tower
    rippleDelayPerUnit: TALL ? 0.035 : 0.045, // seconds per unit of depth from the top (tall: reaches the plate of 12.5 u in 0.44 s)
    rippleFalloff: TALL ? 0.12 : 0.22, // amplitude falloff per unit of depth (tall: the wave travels ~8 u deep)
    rippleDecay: 9,
    rippleFreq: 28,
    finishAmp: TALL ? 0.3 : 0.22, // ripple when the top bun lands at the finish
  },
  sway: {
    lagStiffness: TALL ? 0.45 : 0.55, // upper-tower spring stiffness relative to BALANCE.stack.swayStiffness
    lagDamping: TALL ? 3.4 : 2.9, // (juice pass: 3.6 / 3.2 -> 3.4 / 2.9) underdamped -> slight overshoot on direction changes
    lagRefHeight: TALL ? 7 : 5, // towers taller than this get a softer (heavier) upper section
    lagMinSoft: TALL ? 0.3 : 0.35,
    lagWeight: 0.9,        // how much the upper section whips relative to the base lean
    lagFullHeight: TALL ? 12 : 9, // height at which the whip reaches full weight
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
  /** Juice pass 2026-12-05 (visual/audio only; every count is a per-event particle budget from the pools). */
  juice: {
    // tower spring (whole drawn tower squash): lower damping = a little more bounce after landings
    springK: 260,
    springDamp: 11,        // was 14 (hard-coded)
    landImpulse: TALL ? 8 : 9.5, // squash impulse factor per landing (was 9; tall keeps the 12 u tower calm)
    // pickup: anticipation pop (glow ring at the item) + kind-tinted trail
    pickupRing: 7,         // glow ring particles at the pickup point
    pickupRingSpeed: 2.6,
    trailTint: 0.55,       // trail colour = white lerped toward the kind colour by this much
    // landing splat per kind family (on top of the crumbs/dust in Game.onLand)
    wetDrips: 2,           // tomato / cheese / egg / pickle / jalapeño / swiss: drips + a glint
    pattySpits: 3,         // cooked patties: tiny grease spits
    comboRing: 12,         // every 5th combo: a gold ring around the tower top
    // stations
    grillSparks: 10,       // upward ember fountain from the grill bed
    grillSteam: 4,         // steam burst at the tower base
    cheeseShine: 10,       // gold shine ring around the tower top
    sauceSplat: 9,         // flat splat crumbs at the top (ketchup)
    toastEmbers: 6,
    slicerChips: 8,        // veg chips flying from the slicer
    // UI (DOM; skipped under prefers-reduced-motion)
    moneyPunch: 1.22,      // money pill peak scale per coin
    moneyGlowMs: 420,
    buySparks: 12,         // pooled DOM sparks from a bought upgrade card
    buySparkMs: 620,
    floatPopOvershoot: 1.45, // floating text pop peak scale (combo texts)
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
    plateauExtra: TALL ? 95 : 27, // D (tall: cap 110 shown): shown count cap knee + D = 42 (only very thin layers reach it; the ceiling binds first,
                           // at ~33-36 shown for an average mix: 37 -> ~34, -10%)
    easePower: TALL ? 1.5 : 2, // ease-out power of the curve after the knee (tall: flatter end, growth visible to the end)
    reachAt: 0.86,         // a good run reaches ~max height after this share of its layer growth
    reachShare: 0.95,      // ...meaning the ceiling is at this share of maxVisualHeight
    minSpan: 10,           // kReach >= knee + this (short runs)
    defaultExpected: 60,   // expected count when no level set one (dev stacks)
    // expected good-run count (LevelCheck.expectedRunLayers), calibrated against debugSim bot runs:
    // start + reach * r * (1 + doubleChance * dbl) + drops * d + add5 * a + x2cheese * c, then * (1 + x2patty * p)
    growth: { reach: 0.82, double: 1.0, drops: 1.1, add5: 2.6, x2cheese: 1.35, x2patty: 0.05 },
    bottomZoneY: 3.0,      // every layer whose bottom is below this (stack space) is shown at its real y (knife 2.6, laser 2.0)
    topZone: 6,            // the top 6 layers are always shown (press removes 5)
    ceilingKnee: 3.6,      // the height ceiling at the knee; it eases to maxVisualHeight along the count curve
    maxVisualHeight: TALL ? 12.5 : 5.58, // (tall mode: 12.5, 2.24x) ceiling of the shown stack while running (+ the top bun at the finish, ~6.2); 2026-12-04: 6.2 -> 5.58 (-10%)
    hysteresis: 1,         // trim/fill only when the shown count is off target by more than this
    protectAge: 0.2,       // never hide a layer younger than this (or one that is flashing / revealing); its landing squash is ~90% done
    recentKeep: 0,         // the layers just under the top zone stay shown too (a layer leaving the top zone lingers)
    gapMax: 0.3,           // u: open gaps (hidden layers still closing) never add more than this to the drawn top
    slideTime: 0.08,       // critically damped close of the space a hidden layer leaves (≈ 95% after 0.38 s)
    landHidesMax: 2,       // hides per landing; never below min(drawn height before it, ceiling)
    settleDelay: 0.6,      // s after the last landing (and no items in flight) before the display converges
    settleInterval: 0.25,  // s between convergence steps (1 hide or reveal, +1 per 8 layers of excess)
    overSlack: 0.35,
    settleSlack: 0.25,     // u over the ceiling a settle step tolerates (< 1 thick layer a thin landing could not pay back)
    settleUnder: 0.12,     // u a settle trim may leave the drawn tower under the ceiling (it never trims the count)       // u over the ceiling at which the convergence step also runs during continuous landings
    debrisMaxPerHit: TALL ? 24 : 16, // debris pieces per loss (evenly picked from the shown removed layers)
    camMaxHeight: TALL ? 13.1 : 6.12, // (tall: 12.5 + the top bun) the run camera follows the visual pending height up to this (6.8 -> 6.12 with the ceiling)
    // Run camera above camRiseFrom (blended in over camBlendLayers layers past the knee, so k <= 15 is untouched):
    // extra eye height and look-ahead per unit, so the tower top stays in the lower half of the screen and the
    // sightline over it meets the belt < 10 u ahead.
    camRiseFrom: 3.0,
    camRise: 1.2,
    camLookFar: 0.5,
    camBlendLayers: 10,
  },
  /**
   * Finish hero shot, phase 1 (crossing the line, the top bun drop): a low 3/4 orbit framed on the drawn tower
   * (plate to top bun, Hf = visual height + the top bun until it lands). The camera distance is solved from the
   * FOV so the subject fills `fill*` of the frame height (capped by `maxWidthFill` of the frame width).
   */
  hero: {
    orbitDelay: 0.2,       // s after the finish line before the orbit starts
    orbitTime: 1.2,        // s of the eased orbit swing
    swing: 0.44,           // rad, eased swing (≈ 25°)
    drift: 0.05,           // rad/s, slow constant drift from orbitDelay on, so the shot never freezes
    fillLandscape: 0.62,   // subject height / frame height
    fillPortrait: 0.62,
    maxWidthFill: 0.72,    // subject width / frame width (short burgers in portrait are width-limited)
    towerWidth: 2.3,       // framed width of the tower (plate Ø ≈ 2.46, bun Ø ≈ 1.7, melted cheese)
    minDistance: 4.2,      // closest eye distance (small burgers on desktop)
    pitchLow: 17,          // deg looking down at a short burger (shows the bun dome)
    pitchTall: 9,          // deg at the 6.12 u plateau: the eye sits below the top bun, a heroic look up the tower
    pitchRefHeight: 6.12,
    lookFrac: 0.52,        // look-at height as a fraction of the subject height (the pitch shifts the frame; ≈ centred)
  },
  /**
   * Finish = order pickup (visual only; the payout is computed exactly as before and only distributed here).
   * The belt ends at a pickup counter; the burger hops onto it, splits into wrapped portions that fly to the
   * customers, who receive, cheer and pay; their coins fly into the HUD counter, then the results open.
   */
  finish: {
    counterGap: 9,         // min track distance from the finish line to the counter (snapped up to a conveyor module end)
    glbSwapAhead: 90,      // finish.glb / people.glb may swap in mid-run only while the counter is at least this far ahead
    deckFront: 2.8,        // the pickup deck reaches this far toward the player past the belt end (finish.glb `_deck`): side counters stop under it
    beltTop: 0.62,         // belt top height in counter space (asset contract): the zone sits at y = -beltTop
    plateStop: 1.35,       // the burger stops this far before the belt end (plate radius ≈ 1.23)
    archRise: 110,         // u/s the finish arch rises from the line (hidden above 25 u: gone after ≈ 0.23 s)
    glideMin: 0.8,         // s: the burger decelerates from run speed to the belt end (2 × distance / speed, clamped)
    glideMax: 1.1,
    bunAt: 0.45,           // s after the line: the top bun drops (once nothing else is in flight)
    hopTime: 0.3,          // s: belt end -> handoff tray on the counter
    hopArc: 0.7,
    serveDelay: 0.2,       // s after the hop before the first portion pops off
    gapSpan: 1.0,          // portion launch interval = clamp(gapSpan / N, gapMin, gapMax)
    gapMin: 0.15,
    gapMax: 0.4,
    popTime: 0.16,         // a section of the drawn tower pops into a wrapped portion...
    flyTime: 0.3,          // ...that arcs into the customer's hand
    flyArc: 1.3,
    anticipation: 2.6,     // squash impulse on the burger when it lands on the pad (before the first portion)
    tray: [0.85, 0.12, -1.15] as const, // serving tray point (relative to the hand-off): each portion plops here first
    trayTime: 0.18,        // s hop burger -> tray (with spin)
    trayArc: 0.6,
    trayHold: 0.06,        // s on the tray (a little plop) before it flies to the customer's hand
    plateDelay: 0.3,       // s after the last portion leaves: the empty plate swells and pops away (puff)
    plateTime: 0.3,
    receiveTime: 0.28,     // customer beats after the catch: receive -> cheer -> pay (coin at coinAt into pay)
    cheerTime: 0.5,
    payTime: 0.42,
    coinAt: 0.12,
    coinsPerCustomer: 4,   // HUD coins per paying customer (3D coins: 2)
    resultsDelay: 0.35,    // s after the last coin leaves a hand before the results open
    maxTime: TALL ? 7.0 : 6.5, // safety: results open by then whatever happens
    skipGuard: 0.3,        // s after the line before a tap / Space / Enter skips to the results
    walkSpeed: 1.8,        // u/s customers walk (join the queue, leave); people.glb walk clip = 0.79 u/s → timeScale ≈ 2.3
    walkClipSpeed: 2.0,    // u/s the placeholder walk clip covers at timeScale 1 (GLB: scene.userData.walkSpeed × figure scale)
    leaveSpacing: 1.3,     // u a leaving customer keeps behind the one ahead (they leave up the queue in single file)
    enterStagger: 0.15,    // s between newcomers leaving the entry
    stepUp: 0.35,          // u a customer steps toward the counter when its portion pops
    turnRate: 12,          // 1/s heading damping
    preQueue: 8,           // customers already waiting in the queue when the level starts (no walk-ins needed during the finish)
    showDistance: 120,     // u: the zone (people, mixers) only updates/draws within this distance
    /** Customers served N = clamp(min, max, round(base + layers/layersPer + recipeWeight*min(recipes, recipeMax)
     *  + (burger multiplier >= qualityAt ? qualityBonus : 0))). 10 layers -> 1-2, 50 -> 4-6, 220 -> 8. */
    serve: { min: 1, max: 8, base: 1, layersPer: 16, recipeWeight: 0.75, recipeMax: 3, qualityAt: 1.2, qualityBonus: 1 },
    /** Pickup "money shot" (phase 2): low, from the belt side (the customers face the belt), an exact fit over the burger column, (optionally) the
     *  worker and the front customers (Game.pickupShot); then a small push-in + drift toward the queue while serving. */
    cam: {
      blendTime: 0.9,      // s from the bun landing: hero orbit -> money shot (smoothstep)
      drift: -0.02,        // rad/s slow yaw drift
      minDistance: 6,
      headY: 2.5,          // framed head height of the people (≈ 2.4 u figures)
      push: 0.08,          // distance pushed in while serving...
      pushFrom: 0.6,       // ...from this long after the landing
      pushTime: 2.2,
      landscape: { yaw: -0.12, pitch: 24, fillW: 0.9, fillH: 0.84, frontSlots: 5, worker: false, lookLift: 0, lowBias: 0.6, nearDistance: 7 },
      portrait: { yaw: -0.5, pitch: 26, fillW: 0.92, fillH: 0.8, frontSlots: 6, worker: false, lookLift: 0, lowBias: 0.95, nearDistance: 6.5 },
    },
  },
  /**
   * TALL tower mode only (src/config/towerMode.ts, experimental, not approved): run camera rule B above the classic
   * plateau, sway lean limit, chunk debris, finish spectacle. Never read in classic mode.
   */
  tall: {
    /** Run camera above the classic plateau (H = drawn pending height). Rule A (classic formula) up to camFrom,
     *  smoothstep blend into rule B over camFrom..camFrom + camBlend. h = H - camFrom. */
    cam: {
      from: 6.12,
      blend: 1.38,
      dist: 11.68, distPerUnit: 0.05,        // horizontal distance behind the plate (portrait x 1.12)
      // shadow length a(H): how far ahead of the plate the sightline over the top meets the belt
      shadowL: 5.7, shadowLPerUnit: 1.48, shadowLMax: 14.6, // desktop; with the 6.5 side offset the hidden strip runs off the belt diagonally: any-lane <= 13 u measured
      shadowP: 6.39, shadowPPerUnit: 0.97, shadowPMax: 12.2,
      plateFrac: 0.86,                       // desktop: plate centre on screen (fraction from the top)
      topFracLo: 0.56, topFracHi: 0.5,       // portrait: tower top on screen at H 8 -> 12.5
      side: 6.5, sideFrom: 7, sideSpan: 3,   // desktop lateral 3/4 offset s = side * smoothstep((H - sideFrom) / sideSpan), to +x
      sidePortrait: 3.2,                     // portrait (narrow view: a bigger yaw turns the belt out of frame)
      followLo: 0.55, followHi: 1.4,         // lateralFollow with the same smoothstep (desktop > 1: a tower on the right lane
      followHiPortrait: 0.85,                // gets more yaw, so its hidden strip still leaves the belt)
      sideRate: 0.8,                         // exponential smoothing of s and lateral follow (1/s)
      aimLandscape: 0.4,                     // desktop: look x = eye x + aim * (tower x - eye x) * R / D (0 = straight ahead)
      aimPortrait: 1.0,                      // portrait: full yaw onto the tower (narrow horizontal FOV)
      lookAhead: 8,                          // look point this far ahead of the plate (sets only the yaw lever)
      zoomFall: 1.4,                         // zoom smoothing while the drawn tower falls (rising keeps BALANCE 2.2)
    },
    /** Sway lean limit: top displacement <= 0.075 min(H, ref) + leanAbove (H - ref) at full sway. */
    leanRef: 6.12,
    leanAbove: 0.035,
    /** Knife / press on a tall tower: besides debrisMaxPerHit single pieces, up to chunkMax rigid chunks of
     *  chunkLayers consecutive drawn layers topple outward (only when chunkFrom+ shown layers are removed). */
    chunkMax: 3,
    chunkLayers: 9,
    chunkFrom: 30,
    chunkLife: 1.7,
    /** Finish spectacle, size factor z = smoothstep((Hd - zFrom) / (zTo - zFrom)), Hd = drawn height at the line. */
    finish: {
      zFrom: 7, zTo: 12.5,
      extra: 0.42,          // s added after the bun (bun drop, hop, serve) at z = 1
      bunHigher: 1.5,      // u higher bun drop at z = 1
      craneFrom: 0.2, craneTo: 1.0, // s: crane tilt-up (eye + look rise from the plate to the drawn top)
      craneEyeY: 1.2,      // u above the plate at the start
      craneDist: 6.5, craneDistPortrait: 6.0,
      craneYaw: 0.44,      // rad, 3/4 angle
      craneDrift: 0.05,
      confetti: 40,        // confetti at the top when the bun lands (x (1 + z))
      scaleTime: 0.5,      // s: pull-back to the scale shot after the landing
      scalePitch: 6,       // deg
      scaleFillH: 0.8,
      scaleFillW: 0.86,
      workerStep: 0.5,     // u the worker steps back (away from the tower) during the scale shot
      lookUp: 0.35,        // rad head tilt of the queue (looking up at the tower)
      readoutTime: 0.8,    // s count-up of "N LAYERS!"
      chefHeight: 2.4,
    },
    /** Finish tape (visual): checkered tape across the belt at this height that tears on contact. */
    tapeY: 1.4,
    /** Shadow frustum: sized as at the classic plateau whatever the drawn height (texel density at the plate =
     *  classic; the tall tower still fits: it projects only ~4 u across the light at the 22-28 u sun). */
    shadowMaxH: 5.58,
  },
  /**
   * v0.3 finish (visual only; the product count is computed once when the top bun lands): the burger glides to the
   * belt end, the top bun drops, the whole burger pops into boxed products that burst out, land in a neat pile on
   * the belt end and whoosh off to the side ("to the warehouse"). Total <= ~2.5 s, skippable (Game.updateFinish).
   */
  boxes: {
    beltPast: 7,           // the belt ends at the first conveyor module edge >= this far past the finish line
    plateStop: 2.2,        // the burger stops this far before the belt end (room for the pile)
    glideMin: 0.5,         // s: run speed -> stop (2 x distance / speed, clamped)
    glideMax: 0.75,
    bunAt: 0.1,            // s after the line: the top bun drops (once nothing else is in flight; forced after +0.3 s)
    popDelay: 0.22,        // s after the bun lands: the burger pops into boxes
    maxVisible: 16,        // 3D boxes drawn at most (the readout shows the real count)
    boxWidth: 1.1,         // u (the GLB `prod_burger` is scaled to this width)
    spacing: 1.2,          // u between pile slots
    flyTime: 0.42,         // s tower -> pile slot (arc)
    flyArc: 1.6,           // u extra arc height
    stagger: 0.022,        // s between box launches (bottom slots first)
    squash: 9,             // landing squash impulse
    squashK: 260,          // squash spring stiffness (1/s^2) ...
    squashDamp: 11,        // ... and damping (1/s)
    holdTime: 0.3,         // s the pile rests after the last box landed
    leaveTime: 0.42,       // s pile -> off-screen (ease-in whoosh)
    leaveStagger: 0.02,    // s between departures (top boxes first)
    leaveTo: [15, 6, 7] as const, // u offset of the departure point from the pile centre (+x side, up, toward the camera)
    resultsAfterLeave: 0.3, // s after the first box leaves before the results open (the last boxes whoosh behind the sheet)
    maxTime: 3.0,          // safety: results open by then whatever happens
    skipGuard: 0.3,        // s after the line before a tap / Space / Enter skips
    readoutTime: 0.9,      // s count-up of "+N Burgers"
    pileFrameW: 2.95,      // u half extents of the framed pile footprint around the plate (4 slots x 1.2 + a box)
    pileFrameD: 1.3,
    pileFrameH: 1.9,       // u framed pile height (2 box layers + the bounce)
    /** Finish camera (Game.boxShot): exact frustum fit over the tower column, then the pile. */
    cam: {
      desktop: { yaw: 0.32, pitch: 21, fillW: 0.78, fillH: 0.7, lowBias: 0.55, nearDist: 6.5 },
      portrait: { yaw: 0.22, pitch: 23, fillW: 0.86, fillH: 0.62, lowBias: 0.78, nearDist: 6.5 },
      blendTime: 0.35,     // s tower frame -> pile frame after the pop
      follow: 3.2,         // 1/s camera smoothing toward the finish frame
    },
  },
  /** First-level run hints (Game.updateRunTut): "Drag to Move" stays until the player has steered `dragDone` u;
   *  "Collect Food" shows once (save tip 'collect') when the next pickup is `collectLead` s ahead and hides after
   *  `collectPicks` pickups or `collectMax` s. */
  runHints: { dragDone: 0.6, collectLead: 1.4, collectPicks: 3, collectMax: 4 },
  inputGuardMs: 350,       // after results close, pointer input can't start the run for this long (double clicks)
} as const;
