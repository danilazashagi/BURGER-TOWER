// Food Empire Rush v0.3: visual / camera / UI knobs of the empire district (not balance: balance lives in
// empire.ts, simulation timing in empireSim.ts). Metres, seconds, 1 u = 1 m, north = −z, the camera looks north.

export const EMPIRE_VIEW = {
  /** Vitrine counter top heights (items stand on it). */
  vitrineTop: 1.0,
  vitrineTopMini: 0.92,
  /** Warehouse stock layers drawn (cols × rows per layer come from the stock area / district.glb). */
  stockLayers: 4,
  /** Build moment: the new stage rises with easeOutBack + squash over this time. */
  buildRise: 0.6,
  /** Box flights (warehouse → arms, arms → vitrine, machine → stock): duration range by distance, arc height. */
  flight: { min: 0.22, max: 0.42, perMetre: 0.04, arc: 1.1, pool: 64 },
  /** Carried stack: per-box lateral lag spring (rad-free sway): stiffness, damping ratio, max lean per box (m). */
  carry: { stiffness: 90, damping: 0.55, lagPerBox: 0.045, maxLag: 0.35, gap: 0.01, accelGain: 0.018 },
  /** Fallback carry anchor when player.glb has no `player_carry` (local to the player root). */
  carryAnchor: [0, 1.0, 0.42] as const,
  /** Customers / workers (people.glb) are scaled to this (the finish characters are 2.4 u tall). */
  peopleScale: 0.68,
  /** people.glb walk time scale = speed / (walkSpeed × scale) (lead: no sliding); this is only a safety cap. */
  walkTimeScaleMax: 8,
  /** Customer looks: people.glb customer ids cycled by SimCustomer.look. */
  customerIds: ['customer_a', 'customer_b', 'customer_c', 'customer_d', 'customer_e', 'customer_f', 'customer_g', 'customer_h', 'customer_i'] as const,
  workerId: 'worker_classic',
  /** Spin icon on top of a business (product scale). */
  spinIconScale: 2.6,
  /** Customer's bought item in hand (product scale). */
  handItemScale: 0.75,
  /** Phones (shorter viewport side below this, px; either orientation) show the name line only on the pad nearest
   *  the player (within padNameNear m): the tags of neighbouring pads overlap at phone scale. */
  padNameMinSide: 500,
  /** Pad tag scale on phones. */
  padTagScaleCompact: 0.82,
  padNameNear: 4.5,
  /** Onboarding (EmpireUI): "Earn Money" stays this long after the first coin before the restock hint returns;
   *  "Make more burgers!" shows this long after the first purchase (later only when the burgers ran out). */
  earnHintTime: 3.5,
  moreHintTime: 6,
} as const;

/** Follow camera (critically damped exact spring, fixed yaw). Desktop shows nearly the whole district. */
export const EMPIRE_CAM = {
  pitch: 52,
  fovDesktop: 38,
  fovPortrait: 52,
  /** Metres across the screen at the focus: desktop ≈ the whole district, phones a strip around the player. */
  viewWidthDesktop: 34,
  viewWidthPortrait: 15,
  /** Landscape phone (short height): metres of district visible vertically at the focus. */
  viewHeightMin: 15,
  distMin: 14,
  distMax: 44,
  follow: 0.22,
  lookAhead: 0.3,
  /** Focus is this far north of the player (more of the district ahead). */
  lead: 1.2,
  /** Desktop: the focus is pulled toward the district centre by this share (0 = player, 1 = fixed centre). */
  centrePull: 0.6,
  /** Camera focus clamp (x0, z0, x1, z1). */
  clamp: [-9, -12, 9, 4] as const,
} as const;

/** Onboarding hint texts (EmpireUI state machine, `empire.tut`); one place for all copy. */
export const EMPIRE_HINTS = {
  pickup: 'Pick up burgers',
  stock: 'Stock Your Shop',
  earn: 'Earn Money',
  upgrade: 'Upgrade Your Business',
  more: 'Make more burgers!',
  /** Shown on the RUN pad / button. */
  run: 'RUN',
  /** Warehouse tag when it is over capacity. */
  full: 'FULL',
  empty: 'EMPTY',
  max: 'MAX',
} as const;
