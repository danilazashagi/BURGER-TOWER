# Architecture (v0.2, implemented)

Single-page Vite app. `index.html` → `src/main.ts` boots the platform, audio, UI and `Game`, then runs a rAF loop. No framework, no physics engine.

## Modules
| Path | Responsibility |
|---|---|
| `src/config/` | All tunable data: `balance.ts` (numbers, upgrade costs), `feel.ts` (visual-only juice timings: flight, landing ripple, sway lag, hit-stop, particle budgets; never affects outcomes), `content.ts` (v0.2 source of truth: ingredients, recipes, stations, hazards, kitchens + pools), `progression.ts` (arcs, archetypes, chunks, milestones, endless), `ingredients.ts` (kinds/defs derived from content; `VARIANTS` = modelled variants, `EXT_VARIANTS` + `FALLBACK_VARIANT` = tinted placeholders; `BUN_SKINS`), `recipes.ts` (derived; `activeRecipes(kitchen, level)` ≤ 4), `segments.ts` (segment builders → entity specs, `mirrorSpec`), `levels.ts` (v0.1 levels = segment lists; `SegmentCall` may be mirrored) |
| `src/game/Game.ts` | State machine (ready / running / finishing / results / paused / empire), input → steering, collisions, station/gate/hazard effects, finish sequence, payout, upgrades (via `Economy`), meta wiring (Empire, Passive, unlock popups, level select, settings), camera, tutorial tips, dev hooks |
| `src/game/World.ts` | Builds runtime entities from `levelDef(i)`. Builds props, updates moving/lifting props and v0.2 timed hazards (`cycle()` = safe / telegraph / active from world time; `spatulaX`, `clawX`), visibility windows, dividers (`constrainX`), pickup rendering |
| `src/game/LevelComposer.ts` | `levelDef(index)`: L1–5 from `levels.ts`; L6–100 composed from `progression.ts` (seeded per level, cooldown chain, slots → chunks, pool resolution, mirroring, density/length nudges, reaction-time pacing, validator reroll); milestones fixed (padded to length); endless L101+. Deterministic and cached. `kitchenOfLevel()` |
| `src/game/LevelCheck.ts` | Pure helpers: `expandLevel`, fairness `validateLevel` (v0.1 rules for L1–5, plus v0.2 rules: reaction gap, safe window, pickup density, gate budget, 30–60 s) |
| `src/game/RecipeSolver.ts` | Best non-overlapping recipe assignment over supply classes (generic vs specific tokens), branch and bound; identical to v0.1 for the original 3 |
| `src/game/drawVariant.ts` | Draws any `AnyVariant`: the real InstancedMesh if the renderer has one, else the tinted/scaled fallback base (allocation-free) |
| `src/game/Stack.ts` | The burger tower: layers, fly-in arcs, relayout, sway (base spring + lagging upper spring), landing squash/ripple, pooled debris (styles pop/slice/crush/pull), cooking/damage ops, value/multiplier/recipes. Gameplay fields change instantly; visual-only fields (`shown*`, reveal/spread timers) animate the change and emit particles via `stack.fx` |
| `src/render/` | `Assets` (boot preload of `public/models/*.glb` with GLTFLoader + MeshoptDecoder; de-quantizes geometry; null on failure → procedural fallback; `loadEmpireAssets()` lazily loads optional `empire.glb`), `IngredientModels` (Blender geometries from `Assets`, procedural v0.1 fallback; `buildPlate`/`PLATE_TOP`), `IngredientRenderer` (InstancedMesh per visual variant), `Props` (facade: box, kiosk; stations/gates/hazards/finish delegate to `PropsCore`), `PropsKitchen` (v0.2 stations and hazards; returns parts/fx handles that World animates), `kit`/`propKit` (merged vertex-color part builder, sign textures, telescopic arch), `Environment` + `EnvKitchens` (per-kitchen decor sets as camera-windowed InstancedMeshes with LOD; `build(length, kitchen)`), `Materials`, `Particles` (pooled SoA systems: solid, smoke, glow, confetti; allocation-free `emitRaw` + effect helpers), `Icons` (UI ingredient icons, own material), `UiIcons` (offscreen 3D renders of non-food UI icons → cached data URLs, warmed in idle slices), `geo` helpers |
| `src/game/EmpireScene.ts` | Restaurant Empire 3D scene (own `THREE.Scene` + camera, same renderer; light rig mirrors the run scene so materials share programs): 7 plots (landscape = one street, portrait = 2 columns), stage models, pooled customers/cars, drag-pan with inertia, raycast picking, build FX. Placeholder models; optional `empire.glb` applied when loaded |
| `src/ui/` | DOM overlay: HUD, toasts, floating texts, pause, results (rows, next-goal strip, 5 upgrade cards), modal queue (offline claim, unlock popups, level select, settings), ready-screen side menu. `EmpireUI` = empire header, projected plot tags, business card. `glyphs.ts` = inline SVG chrome icons. `style.css` = design system tokens/components + responsive layout; font in `ui/fonts/` |
| `src/core/` | `Input` (drag + keys), `Save` (schema v2, see Meta-progression) |
| `src/meta/` | Meta-progression core, UI-free: `Economy`, `Empire`, `Passive`, `Unlocks` (unlock list derived from config; seen-tracking) |
| `src/audio/Audio.ts` | File-based player for `public/audio/manifest.json` (CC0 files, no synthesis). Manifest + SFX bytes fetched at boot, decoded on the first gesture (iOS unlock). Buses: sfx / music (user volume², mute) → master → limiter; music ducks −5 dB on big moments. SFX: random non-repeating variations, per-file trims, pitch/gain jitter, cooldowns, per-event (≤4) and global (24) voice caps, collect pitch rises with combo, `loop()` for ambience (grill). Music: 4-track playlist, one decoded at a time, seamless loop to `durationSec`, 2 s crossfade after ~2–2.5 min. Dev: `__game.audio.debugInfo()` |
| `src/platform/Platform.ts` | `Platform` interface. `LocalPlatform` is active; `CrazyGamesPlatform` is a stub (SDK v3 not wired) |

## Key flows
- **Boot:** `main.ts` awaits `platform.init()` and `loadAssets()` in parallel (the `#boot` text shows %), then builds `Game`.
- **Frame:** `Game.update(dt)` substeps logic at ≤ 1/60 s → `World.update` → `Stack.update` → camera → render (instanced ingredients rebuilt each frame) → UI.
- **Hit-stop:** heavy hits set `Game.hitStop`; while > 0 `update()` freezes the whole simulation and only the camera kick/shake moves, so outcomes are identical (just delayed) and `debugStep` stays deterministic.
- **Pickups/gates:** `Stack.fly()` animates an arc to the stack top; the layer lands on arrival (`onLand` → SFX/particles).
- **Damage:** `loseTop`, `cutAbove`, `burnLayers`, `spoilTop`. Removed layers become debris that falls and fades. Every hazard loss goes through `Game.protect(n)` → `Economy.protectedLoss` (≥ 1 lost; red gates bypass it).
- **Level load (v0.2):** `levelDef(i)` → kitchen (`kitchenOfLevel`) → `Environment.build(len, kitchen)`, bun skin (`Stack.reset(bottom)`), `activeRecipes` → `UI.setRecipes`. Payout × `payoutMultiplier(levelIndex)` (1 for L1–5).
- **Dev sim:** `__game.debugSim(i, mode)` runs a level headlessly at dt 1/60 (bot / idle / reckless, 0 upgrades, no save writes); `debugLevelLengths(n)`; `node tools/sim.mjs` sweeps all levels and prints the per-kitchen table.
- **Transformations:** cook/burn/spoil/quality/melt/sauce change gameplay state at once; the look sweeps through the tower (per-layer delay), then flashes, shivers and emits steam/smoke/drips.
- **Tall burgers:** overhead props (gates, sauce, press, knife frames) lift to clear the stack and retract after being passed. The finish arch moves up and hides for the hero shot.
- **Economy:** results payout is computed in `Game`, money is saved immediately, and upgrades are bought on the results screen. The HUD holds the payout as pending (`UI.holdMoney`) and credits it coin by coin with a smooth count-up; purchases update the balance instantly without overshoot.
- **Pause:** pauses on `visibilitychange` (AudioContext suspended) and on the pause menu (music keeps playing, loops stop). The pause menu holds Sound/Music mute + volume sliders → `data.sound/music` + `data.settings` (saved on release, applied at boot). UI sounds go through `UI.onSfx`.

## Meta-progression (v0.2) [I]
- **Save v2** (`burgerTower.save.v2`, backup `.v2.bak` written on the first write and every 10th). Load order: main → backup → per-field salvage of main → v1 migration (`burgerTower.save.v1`; Stand stage = v1 kiosk tier + 1; v1 key kept) → defaults. Never throws; present fields that are non-finite, negative or mistyped mark the save corrupt, over-range values clamp (money ≤ 1e15). Legacy `burgerTower.tips` is merged into `data.tips` on load. Kept for Game.ts: `data.level/money/totalEarned/upgrades/sound/music`, `write()`, `reset()`, `kioskTier` (= Stand stage − 1). New: `businesses`, `settings` volumes, `passive` bookkeeping, `seenUnlocks`, `stats`, `maxLevelReached` (bumped on every write), `recordRun()`, `addMoney()`, `spend()`, `markTip()`, `markUnlockSeen()`.
- **Economy** (`new Economy(save)`): `cost/nextCost/isUnlocked/canBuy/buy/infos` for the 5 upgrades; effects `startIngredients()`, `valueMultiplier()`, `doubleChance()`, `protectionFraction()`, `protectedLoss(n)` (hazards only, ≥ 1), `businessIncomeMultiplier()`. Pure `payoutMultiplier(levelIndex)` / `applyPayoutMultiplier(v01Payout, levelIndex)` (kitchen × milestone × endless; L1–5 = 1).
- **Empire** (`new Empire(save, economy)`): `infos()`, `buy(id)` (buy or next stage), `isUnlocked` (by `maxLevelReached`), `incomePerMin()`, `standTier`, `nextGoal(recentPayout)` → one goal for the results strip (unlock/kitchen with levels away, or business/stage with ≈ runs).
- **Passive** (`new Passive({save, incomePerMin, storage, onCredit, onExternalReload})`; clocks injectable): `start(visible)` → offline result (`claim` token / `silent` / none), `update()` every frame, `onHide()/onShow()` on visibilitychange + pagehide, `claim(seq)`, `flush()`. Cross-tab lock `burgerTower.lock`; only the holder accrues and writes.
- **Wiring (Game):** payout = `applyPayoutMultiplier` (results show kitchen / milestone rows when ≠ 1), then `save.recordRun`. `Passive.update()` runs every frame in all states; `onHide/onShow` on visibilitychange + pagehide; an offline result opens the claim modal (claimed once via the seq token). Credits tick "+$X" on the HUD. After results (and at boot) `pendingUnlocks` → popup → `markUnlocksSeen`; existing saves are seeded so they get no backlog flood. The finish kiosk model = Burger Stand stage.
- **Empire GLB contract** (`public/models/empire.glb`, optional): nodes `<id>`, `<id>_s1..sN` (stages, additive unless the root has `userData.stageMode = 'replace'`), `<id>_plot`, `locked_plot`, `prop_customer_*`, `prop_car_*`. Missing nodes → placeholders.
- Dev hooks: `debugOffline(min)`, `debugMoney(n)`, `debugUnlocks(level)`, `debugCampaign(runs, skill, minPerRun)` (scratch save, bot runs + passive, buy-cheapest policy).
- Tests: `npm run test` (`tests/meta.test.ts`, Node type stripping + `tests/ts-resolve.mjs`, no dependencies).

## Performance practices [I]
- One InstancedMesh per ingredient variant (capacity 480) sharing one atlas material (Blender GLB, meshopt, ≈ 0.93 MB incl. WebP textures); instanced environment props with merged vertex-colored geometry and shared materials.
- No per-frame allocations in hot paths (temp vectors reused); pooled particles in SoA arrays.
- A single directional shadow follows the player. Decor props don't cast shadows.
- Pickups render only within ~85 units ahead.
- Measured (dev sim): ~85 draw calls and ~270k triangles in L5; CPU 0.65–0.8 ms/frame including 220 layers.
- Bundle ≈ 972 KB JS / 267 KB gzip, one chunk.

## Extension points
- New level content: add chunks/milestones in `progression.ts` (the composer and validator pick them up).
- New segment: add a builder in `segments.ts`.
- New entity type: spec in `segments.ts` + build in `World` + visuals in `PropsKitchen` + effect in `Game` (+ `LevelCheck` rules).
- New business: add it to `economy.ts`; `EmpireScene` needs a placeholder entry (or GLB nodes) and a plot slot.
- New ingredient model: add the mesh named as its `ExtVariant` to the GLB; once the renderer builds an InstancedMesh for it, `drawVariant` uses it instead of the fallback.
- Platform SDK: implement `CrazyGamesPlatform` and switch in `createPlatform()` (only on request).
