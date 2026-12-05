// Food Empire Rush v0.3: simulation knobs that are NOT balance (paths, timing of the functional people, save
// cadence). Balance stays in empire.ts (game-designer). Metres / seconds.

export const EMPIRE_SIM = {
  /** Customers enter through their business's wall gap (district1.json `entry`): the inner gate point is this far
   *  inside the wall. */
  gateInset: 1.3,
  /** Arrivals and leavers use two lanes this far either side of the gap centre (gaps are 2 m wide). */
  entryLane: 0.45,
  /** Arrivals turn in this far behind the last queue spot. */
  queueApproach: 1.2,
  /** Customers queue facing the vitrine; after buying they step this far sideways (toward the district centre). */
  exitStep: 1.4,
  /** Customers on their way beyond the queue spots while the vitrine holds more stock than the queue buys. */
  pipeline: 4,
  /** Customer pool per business beyond its queue spots + pipeline (people still walking out). */
  leavingPool: 4,
  /** Worker: pickup point = warehouse pickup centre offset toward the business by (pickup half width − this). */
  workerPickupInset: 0.7,
  /** Worker: point in front of the stock zone it walks through (z offset past the zone's front edge). */
  workerFront: 0.6,
  /** A dirty empire state is written at most this often (sales, transfers); purchases write at once. */
  writeEvery: 2,
  /** Player walking speed assumed by the economy sim (m/s; the real controller is TOWN.player.speed). */
  simPlayerSpeed: 7,
} as const;

/**
 * Economy-sim inputs measured in the game (2026-12-05, `__game.debugLevelLengths(20)` + `debugSim(i, 'bot')`,
 * 0 upgrades): run seconds and products (RUN_YIELD over the bot's run value) of L1-20. Re-measure after level or
 * RUN_YIELD changes. Later levels use the last entries' average. Overheads per run: start (drag), finish, results.
 */
export const EMPIRE_SIM_RUNS = {
  sec: [14.5, 27.1, 30.3, 33.0, 39.3, 29.8, 34.7, 33.6, 32.5, 35.1, 29.3, 32.2, 30.1, 35.7, 29.2, 34.1, 31.3, 33.2, 26.7, 38.0],
  products: [9, 19, 14, 16, 25, 18, 46, 31, 21, 35, 22, 13, 26, 40, 15, 27, 24, 24, 9, 37],
  startSec: 1.0,
  finishSec: 2.2,
  resultsSec: 2.0,
} as const;
