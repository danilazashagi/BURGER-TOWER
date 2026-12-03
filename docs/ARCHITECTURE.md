# Architecture (v0.1, implemented)

Single-page Vite app. `index.html` → `src/main.ts` boots the platform, audio, UI and `Game`, then runs a rAF loop. No framework, no physics engine.

## Modules
| Path | Responsibility |
|---|---|
| `src/config/` | All tunable data: `balance.ts` (numbers, upgrade costs), `ingredients.ts` (kinds, heights, values), `recipes.ts`, `segments.ts` (segment builders → entity specs), `levels.ts` (levels = segment lists) |
| `src/game/Game.ts` | State machine (ready / running / finishing / results / paused), input → steering, collisions, station/gate/hazard effects, finish sequence, payout, upgrades, camera, tutorial tips, dev hooks |
| `src/game/World.ts` | Expands a level into runtime entities and validates fairness. Builds props, updates moving/lifting props, visibility windows, dividers (`constrainX`), pickup rendering |
| `src/game/Stack.ts` | The burger tower: layers, fly-in arcs, relayout, sway/squash spring, debris, cooking/damage ops, value/multiplier/recipes |
| `src/render/` | `IngredientModels` (procedural merged geometry), `IngredientRenderer` (InstancedMesh per visual variant), `Props` (stations, gates, hazards, finish, box, kiosk), `Environment` (kitchen, instanced decor), `Materials`, `Particles` (pooled), `Icons` (UI ingredient icons, own material), `geo` helpers |
| `src/ui/` | DOM overlay: HUD, toasts, floating texts, pause, results/upgrades. `style.css` handles responsive layout |
| `src/core/` | `Input` (drag + keys), `Save` (localStorage `burgerTower.save.v1`, tips in `burgerTower.tips`) |
| `src/audio/Audio.ts` | WebAudio-synthesized SFX and music loop; unlocks on first gesture |
| `src/platform/Platform.ts` | `Platform` interface. `LocalPlatform` is active; `CrazyGamesPlatform` is a stub (SDK v3 not wired) |

## Key flows
- **Frame:** `Game.update(dt)` substeps logic at ≤ 1/60 s → `World.update` → `Stack.update` → camera → render (instanced ingredients rebuilt each frame) → UI.
- **Pickups/gates:** `Stack.fly()` animates an arc to the stack top; the layer lands on arrival (`onLand` → SFX/particles).
- **Damage:** `loseTop`, `cutAbove`, `burnLayers`, `spoilTop`. Removed layers become debris that falls and fades.
- **Tall burgers:** overhead props (gates, sauce, press, knife frames) lift to clear the stack and retract after being passed. The finish arch moves up and hides for the hero shot.
- **Economy:** results payout is computed in `Game`, money is saved immediately, and upgrades are bought on the results screen.
- **Pause:** pauses on `visibilitychange` and on the pause menu; audio is suspended.

## Performance practices [I]
- One InstancedMesh per ingredient variant (capacity 480) and instanced environment props. Merged vertex-colored geometry with shared materials.
- No per-frame allocations in hot paths (temp vectors reused); pooled particles in SoA arrays.
- A single directional shadow follows the player. Decor props don't cast shadows.
- Pickups render only within ~85 units ahead.
- Measured (dev sim): ~85 draw calls and ~270k triangles in L5; CPU 0.65–0.8 ms/frame including 220 layers.
- Bundle ≈ 683 KB JS / 180 KB gzip, one chunk.

## Extension points
- New level: append a segment list in `levels.ts`.
- New segment: add a builder in `segments.ts`.
- New entity type: spec in `segments.ts` + build in `World` + visuals in `Props` + effect in `Game`.
- Platform SDK: implement `CrazyGamesPlatform` and switch in `createPlatform()` (only on request).
