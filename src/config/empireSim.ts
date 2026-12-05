// Food Empire Rush v0.3: simulation knobs that are NOT balance (paths, timing of the functional people, save
// cadence). Balance stays in empire.ts (game-designer). Metres / seconds.

export const EMPIRE_SIM = {
  /** Customers enter through the gate: inner gate point is this far inside the south wall. */
  gateInset: 1.3,
  /** Customers queue facing the vitrine; after buying they step this far sideways (toward the district centre). */
  exitStep: 1.4,
  /** Customer pool per business beyond its queue spots (people still walking out). */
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
