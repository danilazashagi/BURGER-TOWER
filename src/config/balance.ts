// Central balance configuration. Tweak numbers here, not in game code.

export const BALANCE = {
  track: {
    width: 7.2,            // conveyor belt width
    playerLimit: 2.85,     // max |x| of plate center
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
  kioskTiers: [0, 3, 7, 12, 18], // total upgrade levels needed per kiosk tier
} as const;

export type UpgradeId = keyof typeof BALANCE.upgrades;

export function upgradeCost(id: UpgradeId, level: number): number {
  const u = BALANCE.upgrades[id];
  return Math.round((u.baseCost * Math.pow(u.growth, level)) / 5) * 5;
}
