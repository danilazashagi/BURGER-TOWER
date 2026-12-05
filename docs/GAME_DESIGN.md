# Game Design (v0.2 spec)

Legend: **[I]** implemented · **[A]** approved (user-confirmed or user-requested scope) · **[P]** proposed, needs approval.
v0.1 rules are **[I][A]** and stay. v0.2 items were requested by the user (2026-12-03) and are **[A]**; those marked **[I]** are implemented.
Exact numbers live in `src/config/`. v0.1: `balance.ts`, `ingredients.ts`, `recipes.ts`, `segments.ts`, `levels.ts`. v0.2: `content.ts`, `economy.ts`, `progression.ts`. All money and time figures in the v0.2 sections are **estimates**. The economy tables are the measured v0.2 campaign sim scaled by hand to the stage-7 knobs. They have not been re-simulated yet.

## Core loop [I][A]
The burger moves forward automatically. The player steers it, picks up food, passes stations, chooses gates and dodges hazards. At the finish the burger is closed and served at a pickup counter: the customers take their portions and pay. The money buys upgrades and businesses, then the next level starts.
- Errors cost layers or value. They never end a run.
- Runs last 30–60 s, and the transitions between levels stay fast. The pillar is that collecting and cooking food feels great; the game must not become a math-gate runner.
- Controls [I][A]: free horizontal drag, or A/D and the arrow keys. Esc/P pauses. Space/Enter starts the next level.

## Ingredients (19) [A][I]
All 19 are in the game (BBQ Sauce removed 2026-12-05 with the BBQ Smoker, user decision; its food.glb variant is unused). Kinds without a model yet render as a tinted, height-scaled existing model until the artist adds them.
Patty family = raw / cooked / burnt. Grills, the Quality gate and the ×2-patties gate treat every patty the same way. Every cheese counts as "cheese". Each layer fills one recipe slot.

| # | Ingredient | Kitchen / unlock | Value $ | Height | Rule |
|---|---|---|---|---|---|
| 1 | Sesame Bun (bottom/top) | Classic L1 [I] | 2 / 4 | 0.34 / 0.62 | start/finish bun |
| 2 | Beef Patty | Classic L1 [I] | 2 / 7 / 1 | 0.25 | patty |
| 3 | Cheddar | L1 [I] | 3 | 0.06 | melts |
| 4 | Lettuce | L1 [I] | 2 | 0.10 | — |
| 5 | Tomato | L1 [I] | 2 | 0.11 | — |
| 6 | Pickles | L1 [I] | 2 | 0.07 | — |
| 7 | Ketchup (coating) | L3 [I] | 2 | 0.025 | sauce station; a coated patty is the ketchup slot of BBQ Smokehouse |
| 8 | Bacon | L4 [I] | 5 | 0.10 | — |
| 9 | Onion Rings | Classic L7 | 3 | 0.09 | — |
| 10 | Crispy Chicken | Diner L21 | 2 / 8 / 1 | 0.24 | patty family |
| 11 | Fried Egg | Diner L25 | 4 | 0.08 | — |
| 12 | Swiss Cheese | Diner L29 | 4 | 0.06 | counts as cheese, melts |
| 13 | Jalapeños | Diner L33 | 3 | 0.06 | — |
| 14 | Brioche Bun (skin) | Premium L41 | 3 / 6 | 0.36 / 0.66 | kitchen start/finish bun |
| 15 | Wagyu Patty | Premium L45 | 4 / 14 / 1 | 0.27 | patty family |
| 16 | Mushrooms | Premium L48 | 4 | 0.09 | — |
| 17 | Club Bun | Factory L66 | 3 | 0.22 | middle bun; the toaster toasts it |
| 18 | Plant Patty | Future L81 | 3 / 11 / 1 | 0.25 | patty family |
| 19 | Charcoal Bun (skin) | Future L81 | 4 / 8 | 0.34 / 0.62 | kitchen start/finish bun |

The tower cap stays at 220 layers [I]. At the cap, items still fly in with their sounds and FX and are absorbed into the top [A][I] (2026-12-04 user request). They add no layer, but their value counts like a layer's: the value pill and payout, with the run multipliers applied. Recipes, the cooked bonus and the height bonus ignore them. There is no cap text. This applies to every arrival (pickups, Ingredient Multiplier doubles, stations, gates); only the finish top bun ignores the cap.

## Recipes (12) [A]
The rule is the v0.1 rule: recipes are order-free, and the game assigns the best non-overlapping set. The HUD recipe chips were removed (user request 2026-12-04) [I]; recipes still score, and a toast above the value pill announces each completed recipe.

| Recipe | Needs | Bonus | Unlock |
|---|---|---|---|
| Double Cheeseburger [I] | 2 cooked patty + 2 cheese | 18 | L1 |
| Bacon Burger [I] | patty + cheese + bacon | 16 | L1 |
| Classic [I] | patty + cheese + lettuce + tomato | 12 | L1 |
| Onion Crunch [I] | patty + 2 onion + pickle | 15 | L9 |
| Crispy Chicken [I] | chicken + lettuce + pickle | 18 | L22 |
| Diner Breakfast [I] | patty + egg + bacon | 22 | L26 |
| Spicy Chicken [I] | chicken + 2 jalapeño + cheese | 22 | L35 |
| Wagyu Deluxe [I] | wagyu + 2 cheese + lettuce | 30 | L46 |
| Mushroom Swiss [I] | patty + swiss + 2 mushroom | 26 | L49 |
| BBQ Smokehouse [I] | patty + bacon + onion + ketchup (was BBQ until 2026-12-05) | 30 | L62 |
| Big Stack [I] | 2 patty + club bun + cheese + lettuce | 34 | L67 |
| Green Future [I] | plant + lettuce + tomato + onion | 32 | L82 |

## Stations [A]
The BBQ Smoker was removed 2026-12-05 (user decision "replace with Ketchup"): every Factory/Future slot that used it is the Ketchup station (same +12% per pass, 3-pass cap); chunks `ck_bacon_ketchup`, `teach_factory_ketchup` (the L61 teach), `fin_ketchup_gates`.
| Station | Unlock | Behaviour (one line, shown in the tip) |
|---|---|---|
| Grill [I] | L1 | cooks raw patties |
| Hot Grill [I] | L3 | cooks raw patties and burns cooked ones (risk route) |
| Ketchup [I] | L3 | +12% value per pass, max 3 passes |
| Cheese Melter [I] | L4 | melts all cheese; with no cheese it drops 2 slices |
| Dispenser [I] | L6 | drops 4 of the shown kind (max 6); a pair of dispensers = a choice where both sides are good |
| Double Grill [I] | L11 | cooks raw patties and adds +1 cooked patty per patty it cooked (max +4) |
| Toaster [I] | L23 | toasts all buns: +15% value, once per run |
| Auto Slicer [I] | L42 | each vegetable layer becomes 2 (max +6). Enclosed machine with a green sign, so it never reads as the knife |
| Mega Dispenser [I] | L69 | full-width, drops 8 |
| Recipe Printer [I] | L85 | drops one cooked featured-recipe kit (max 5 items) |

## Gates [I][A]
Unchanged from v0.1. Good: +5, ×2 patties, ×2 cheese, Quality, +25%. Bad: −4 layers, −20%, Burn.
New budget rule (v0.2): a level has at most 4 gate segments, and gates take at most 15% of its length.

## Obstacles (9) [A]
Every hazard keeps red/striped danger cues in every kitchen. Every hazard is protectable (see Obstacle Protection).
**Readability [I] (user request 2026-12-04):** no floor indicators under obstacles (no danger rings, glows, zones, arcs, target rings, crosshairs, rail decals, warning floor plates or fake shadow planes). A hazard reads through its model, its animation and its real sun shadow. Telegraphs on the model itself stay (laser dotted beam, burner pilot flame, hands wiggle, press/spatula motion). Collisions, timings and telegraph timing are unchanged.

| Obstacle | Unlock | Behaviour / damage | Counterplay | Visual identity |
|---|---|---|---|---|
| Knife [I] | L2 | cuts every layer above 2.6 (at least 2) | dodge it, or stay short | v0.1 blade |
| Spoiled Food [I] | L2 | spoils the top 3 | spot it; the Quality gate repairs | v0.1 green stink |
| Hot Plate [I] | L3 | chars 4 layers (from the bottom) | change lane | v0.1 glowing plate |
| Press [I] | L4 | removes the top 5 when down (2.4 s period). **Side only [A][I] (user request 2026-12-04):** flush to one belt edge, w 3.8 (`pressWidth`): edge to 0.2 u past the centre, the hit reach of the old x ±1.7 press; ≥ 3.4 u free on the other side (validator rule). A fork-lane press stays w 3.0 inside its lane | take the free side, or time it | v0.1 ram; a side press stands on its outer post only (cantilever + brace), no post in the free lane |
| Swinging Spatula [I][A] (barrier, user request 2026-12-04) | L13 | long-handled spatula hinged on a post just outside one belt edge (`side`); like a level-crossing barrier it winds up (telegraph 0.45 s, lifts further back and shivers), slams down in 0.12 s (ease-in) flat over its side with a bounce, holds 0.5 s, rises in 0.5 s. Dangerous for slam + hold (0.62 s of a 2.4 s cycle, teach 2.8 s; safe window ≥ 1.78 s). Covers from its belt edge to 0.2 u past the centre; flips off the top 3 toward the free side | take the other side (≥ 3.4 u free), or pass while it is up | red handle, slotted steel blade facing the camera, striped post, counterweight; real shadow only. Impact: the arm rests on the burger top (hit) or thuds on the empty belt with dust; the thud SFX and a small kick only when it is close ahead |
| Hungry Hands [I] | L27 | edges (abs x ≥ 1.0) are grabbed for 1.0 s of every 2.4 s; top 3 removed | stay in the centre while the hands are out | gloved hands from the diner counter that wiggle 0.4 s first |
| Flambé Burner [I] | L43 | lane flame, on 0.8 s of every 2.2 s; chars the top 3 | pass between bursts | copper ring, blue pilot flicker, then a tall flame |
| Robot Claw [I] | L63 | rail claw sweeps ±2.4 at 3 u/s; removes the top 4 | watch the claw head and its shadow on the rail sweep | orange arm on a yellow/black rail |
| Laser Gate [I] | L83 | beam at 2.0 over one lane (w 4.4), on 0.8 s of every 2.0 s (clamped so the safe window stays ≥ 1.2 s); cuts above it (at least 2) | take the free lane, or cross while it is off (a dotted beam warns first). Never full-width: speed is fixed, so a full-width timed beam can't be dodged | chrome posts, magenta beam (never red or green) |

## Visual stack & camera [A][I] (2026-12-04 user request)
Implemented 2026-12-04 (knobs in `feel.ts`: `FEEL.tower`, `FEEL.hero`). All visual-only. Second user pass 2026-12-04 [A][I]: max visual height −10% (6.2 → 5.58 u); the curve adapts per level so a good run tops out over the last 15–20% of the track.

**Rules [A]**
- **Real stack = gameplay truth:** the layer list, real height, value, recipes, payout, the 220-layer cap and every hazard rule: knife cut at 2.6, laser height test, top removal, hot plate from the bottom, Protection.
- **Visual stack = a display list of real layers.** Each shown layer is drawn at full thickness in its real state (cook, melt, sauce, spoil, char). Hidden layers are skipped. Nothing is squashed or rescaled.
- **Always shown:**
  - **Bottom zone:** the bottom bun plus every layer whose bottom is below **3.0 u**. That is the knife at 2.6 plus 0.4, because the thickest coated layer is about 0.36. Here visual y = real y, so knife and laser cuts (2.0–2.6) happen exactly at the blade or beam. The zone is defined by height, not by a count: 2.66 u holds about 11 patties, about 19 average layers or about 44 cheese slices.
  - **Top zone:** the top **6** layers. The press removes 5, the most of any top hazard; the claw and bad gate remove 4, the rest 3. Fresh pickups and top-layer losses always match what is seen.
  - **Middle:** a stable, roughly even sample of the rest.
- **What reads visual height:** camera, overhead prop lifts, the finish arch, hero and pickup shots, the portion split, floating texts, the shadow frustum, sway/bend/ripple, station streams and the flyer landing target. Debris and FX from a hidden layer spawn at the nearest shown layer.
- **What never reads visual height:** gameplay checks (cut counts, laser hit test).
- **Cap:** the 220-layer cap stays (overflow is absorbed, see Ingredients). 500/1000-layer tests use a dev-only hook (`__game.debugStack(n)`) that bypasses it.

**Adaptive growth curve [I].** k = real layers above the bottom bun. Curve progress f(k) = 0 for k ≤ 15, then 1 − (1 − x)², x = (k − 15)/(kFull − 15), capped at 1.
- **Height ceiling** C(k) = H0 + (5.58 − H0)·f(k), plus the top bun at the finish. H0 = max(3.6, real height at the knee), and C never drops below the highest bottom-zone + top-zone height since the last loss (so a thick start burst sets the start, and a thinner top zone later never lowers it). The ceiling is what normally stops the drawn tower, so thick and thin towers top out at the same point of the run.
- **Shown count** = min(k, 15 + 27·f(k)), never below bottom zone + top zone. The count cap (42) only binds for very thin layers; an average mix tops out at about 33–36 shown (was 37).
- **kFull per level:** at level start, `expectedRunLayers` estimates a good run's final count E. It uses the level spec (lane-reachable pickups, station drops, good gates), the run's start items and the Ingredient Multiplier chance. It was fitted to the bot: median error 6%. kFull is set so that C passes 95% of the max once the run has made 86% of its expected growth (start + 0.86·(E − start); was 0.82 before the no-shrink rules).
- **Measured** (bot, 110 levels, 2026-12-04, after the QA stability fixes), first touch of ≥ 95% of 5.58 u:
  - Median at 0.85 of the track with 0 upgrades, and 0.81 with max multipliers (start 12, multiplier 10); held reach median 0.85 for both.
  - Only about 0.5% of samples between 5% and 55% of the track are at ≥ 95%. Early touches are short spikes from bursts.
  - Late or never: the bot hits a knife that the estimate assumes a good run dodges (L4, L5, L104…).
- **Floor:** bottom zone (3.0 u real) + top 6 layers = 3.9–4.9 u (70–88% of the max). Patty-heavy towers therefore look nearly full from about 20 layers, and only the last 0.5–1 u grows late.

| Knob | Value | Why |
|---|---|---|
| knee | 15 | user: the first 15 add full height (k ≤ 15 framing unchanged) |
| plateauExtra (D) | 27 | shown-count cap 42; the ceiling binds first |
| maxVisualHeight | 5.58 u (≈ 6.2 with the top bun) | user: −10% (was 6.2) |
| ceilingKnee | 3.6 u | ceiling at the knee |
| easePower / reachAt / reachShare | 2 / 0.86 / 0.95 | ease-out; a good run reaches 95% height at ~86% of its growth |
| growth | reach 0.82, double 1.0, drops 1.1, add5 2.6, x2cheese 1.35, x2patty 0.05 | `expectedRunLayers` coefficients (bot fit) |
| bottomZoneY | 3.0 u | knife 2.6 + the thickest layer |
| topZone | 6 layers | press 5 + 1 |
| hysteresis | 1 layer | see Stability |
| debrisMaxPerHit | 16 | readable cuts on huge towers |

- **Bun diameter:** radius 0.817 (bottom) and 0.853 (top) in `art/source/food_report.json`, so Ø ≈ 1.7 u. The 5.58 u max is ≈ 3.3 Ø while running and ≈ 3.6 Ø with the top bun.
- **Average layer thickness (estimate):** kitchen pools weighted by the chunk slot mix in `progression.ts` (about 30% patty, 27% cheese with half of it melted, 25% veg, 18% extra) give 0.13–0.15 u in every kitchen, so h̄ = 0.14. Patty-heavy stacks reach about 0.18; that is the "220 ≈ 40 u" figure in `balance.ts`.

Up to k = 15 nothing changes, so the v0.1 framing and the feel of L1–5 stay. Measured at the 220 cap (first pass, 37 shown): scene tris avg 0.75M → 0.38M, finish 0.51M → 0.22M, draw calls max 116 → 96.

**Stability (no popping) [A][I]** (QA pass 2026-12-04)
- Selection is sticky per layer. The middle is trimmed only when it is over budget by more than 1 (or above the ceiling) and filled only when it is short by more than 1.
- **No shrink while collecting [A] (lead decision 2026-12-04):** the drawn height only goes down on a real loss (hazard, bad gate). A landing may hide at most 2 layers and never below min(the drawn height before it, the ceiling): it takes back at most its own height, or an overshoot above the ceiling. A thin landing that cannot pay for a thick layer leaves less than one layer over the ceiling. Melt / sauce / slicer (Change) may grow the tower up to the ceiling; what they push above max(ceiling, the height before) is hidden at once, so it is never trimmed later.
- **Items land in order of arrival:** a finished flyer no longer waits behind a slower one, so a ×2 gate stream plus pickups no longer lands 20+ layers in one frame (gameplay-neutral: 330-run sim identical).
- **Bursts:** if every fitting middle layer is busy (a station sweep), a deep sweeping layer may be hidden; more than 0.35 u over the ceiling, even a layer younger than 0.2 s. Open slide gaps add at most 0.3 u to the drawn top (`gapMax`).
- **Hides go deep:** always the lowest eligible middle layer (first in, first out), just above the bottom zone. `recentKeep` is 0 (was 6); the top zone alone protects the visible top.
- **Settle trim:** every 0.25 s. It runs once 0.6 s pass with no landing and nothing in flight, or at once while the drawn tower is > 0.35 u over its ceiling (`overSlack`). It only trims height more than 0.25 u above the ceiling (`settleSlack`), down to the ceiling (at most 0.12 u under it), never the shown count; below the curve it waits for the curve. A loss trims at once.
- Never hide a layer that is flashing, revealing or younger than 0.2 s (was 0.45; the landing squash is ~90% done by then). Fills reveal at most one layer per event (a loss: as many as needed) and only while ≥ 0.5 u under the ceiling.
- Layers above a hidden one close the gap with a critically damped slide (`slideTime` 0.08 s, ≈ 95% after 0.38 s). Sampling never moves the bottom zone.
- After a big loss (knife, press) the selection may be rebuilt at once; the hit-stop and debris mask it.
- Transformation sweeps run over the shown layers only, so sweepMax stays 0.55 s.

**Camera framing [A][I]** (the v0.1 formula fed with visual pending height capped at 6.12, plus a tall-tower lift)
- The camera reads visual pending height (shown + in flight; items absorbed at the cap don't count), capped at 6.12 u (was 6.8, scaled with the ceiling). Above 3.0 u the eye rises 1.2 u and the look moves 0.5 u further ahead per unit (`camRise`, `camLookFar`). The lift blends in over the 10 real layers after the knee, so k ≤ 15 framing is bit-identical to v0.1.
- **Occlusion:** the sightline over the tower top meets the belt **≤ 10 u** ahead of the plate. Measured (QA `sizes`, k = 30–1000): 6.5–8.5 u on desktop and 7–9.5 u on portrait (k = 10: 3 u). Hazards render from 140 u and pickups from 102 u ahead (85 authored u), so everything is visible ≥ 5 s ahead even at the 16.2 u/s endless cap, down to 10 u. Side lanes are never covered.
- **Screen space:** the tower top stays in the lower half of the viewport: measured 53–55% from the top on desktop and 51–52% on portrait for k ≥ 30. The plate stays above the value pill (bottom ≤ 88.6% on desktop).
- **Desktop vs portrait:** desktop keeps FOV 52°. Portrait keeps FOV 66° and ×1.12 distance; the full 7.2 u belt must stay in view at the plate.
- The tall-tower keys (`tallSightAhead`, `tallMaxDistance`, `heroFit*`, `maxZoomHeight`), the fog push-back and the hanging-lamp sight culling were removed (lead decision): with a bounded tower they never trigger.

**Finish: order pickup [I] (user request 2026-12-04, replaces the box flight and the run kiosk)**
Visual only: the payout is computed exactly as before (once, when the top bun lands) and only handed out here. Knobs: `FEEL.finish`.
- **Place:** the belt ends 9–15 u after the finish line (snapped to a conveyor module end) at a themed pickup counter (`finish.glb`, one per kitchen) with a worker beside the belt end and 8 customers already queueing in single file on the service side, facing the belt.
- **Timeline** (measured with `debugFinish`, s after the line): the finish arch rises out of frame from the line (`archRise`) · the burger glides to the belt end (0.8–1.1 s) · top bun drops at 0.45, lands ≈ 0.85 · hop onto the hand-off pad 1.1–1.4 · anticipation squash, then the first portion pops at ≈ 1.62 and one more every clamp(1.0/N, 0.15, 0.4) s: each section of the drawn tower becomes a wrapped portion that pops with spin and sparkles, hops onto the serving tray (0.18 s), then arcs into a customer's hands (worker `w_present`, then `w_serve`) · after the last portion the empty plate swells and pops with a puff · each customer receives (0.28), cheers (0.5), pays (coin 0.12 into `pay`): two 3D coins fly out of the hand toward the camera (clear of the face) and a coin burst arcs from the hand into the HUD counter · results 0.35 s after the last coin. Total: 3.63 s (N = 1), 4.33 s (N = 3), 4.5 s (N = 5), 4.55 s (N = 6), 4.8 s (N = 8); hard cap 6.5 s. Served customers then leave up the queue in single file (≥ 1.3 u apart) behind the results.
- **Customers served:** N = clamp(1, 8, round(1 + layers/16 + 0.75·min(recipes, 3) + (burger multiplier ≥ 1.2 ? 1 : 0))). 10 layers → 1–3, 50 → 4–6, 120+ → 8. The payout is split into integer shares that sum exactly to the total.
- **Camera:** phase 1 is the hero orbit on the drawn tower (low 3/4, unchanged knobs `FEEL.hero`) during the glide and bun drop; from the bun landing it blends (0.9 s) to the pickup "money shot" (`FEEL.finish.cam`): a low 3/4 view from the belt side (desktop 24° down; portrait 26° down and yawed 0.5 rad so the queue recedes into depth instead of running off the right edge), an exact frustum fit over the burger column and the front 5 (desktop) / 6 (portrait) queue slots, never closer than 7 / 6.5 u to the pad, spare height above the content; while serving the fill grows 8% (push-in) with a slow yaw drift. The heat lamps and signs stay above the queue heads (checked in all 5 kitchens at 10/50/220 layers).
- **Skip:** tap, click, Space or Enter from 0.3 s after the line: everything lands at once, the payout is credited once and the results open. Rapid taps, a skip mid-flight of the HUD coins and a tab hide/show mid-finish never credit twice (dev check `__game.debugFinishCheck()`).
- **Sound:** `finish_bun`, `serve`, `cheer`, `pay`, `coin_burst`, `serve_done` (manifest events; existing SFX as fallbacks).

**Readability [A][I]**
- The value pill and results rows use the real stack and are unchanged. Results already list the real count ("Layers N"), and loss texts show the real number (e.g. "−200").
- [P] An informational "N layers" counter in the value pill once k > 15. It has no gameplay effect.

**Risks**
- **Knife on a plateau tower:** every shown layer above 3.0 (about 18) flies off, capped at 16 debris pieces plus crumbs. The tower visibly drops from 5.5 to about 2.7 u while the text shows the real loss. QA must check a cut at 220 and at a dev 1000 for hitches.
- **×2 patties or a Mega Dispenser at the plateau:** many landings in a row each hide one layer, which can shimmer. A burst of busy layers can briefly spike the drawn tower (up to ≈ 6.4 u measured) until the trim catches it.
- **Felt growth:** near the end of a run the burger hardly grows. Patty-heavy towers sit near the floor (≈ 85–90% of the max) from about 20 layers. Squash, ripple, combo pops and the value pill must carry the feeling of growth; the playtest decides. The "Tower height" payout row is count-based, so it is unaffected.
- **Dev 500/1000 stacks:** value and RecipeSolver still run over every real layer, so check the frame time. Shipping builds stay at 220.
- **h̄ is an estimate:** measure height per layer with `debugInfo()` on L20/L60/L100, then retune D or the ceiling.
- **Test matrix:** k = 10/30/50/100/500/1000 at 1280×720 and 375×812. Cover running framing, a knife cut, the press and the hero shot.

## Tall tower experiment [P] (user request 2026-12-04; experimental, not approved)
- **Status:** experimental. It is gated by `TOWER_MODE` (`src/config/towerMode.ts`, `?tower=tall|classic`), and `classic` = the spec above. The user decides after a playtest. Full numbers are in the lead's tall-mode spec; nothing here is applied unless `TALL`.
- **Scope:** visual only. The real stack, the 220 cap, hazard rules, flight times, payout, customers served and sims are identical in both modes.
- **Visual height:**
  - Max visual height 5.58 → 12.5 u (2.24×). The shown-count cap is 110 (plateauExtra 95); the knee (15), the ceiling knee (3.6), the zones and reachAt stay.
  - easePower 2 → 1.5, so the tower keeps visibly growing late.
  - The tower is drawn = real until the real height passes ≈ 12.5 u (≈ 89 average layers) (estimate).
- **Sway:** the top displacement is capped at 0.075·min(H, 6.12) + 0.035·(H − 6.12), and the upper section is heavier and more damped, so the tower is not rubbery.
- **Run camera:**
  - Identical to classic up to a drawn height of 6.12 u.
  - Above it, the eye rises so the shadow over the top stays ≤ 14 u ahead.
  - A fixed 3.2 u side offset (3/4 view) keeps the player's own lane clear from ≤ 10 u ahead.
  - The distance barely grows (11.7 → 12.0 u desktop).
  - Estimated on-screen tower size: about 2× the classic plateau.
- **Structures:** open-top only. Stations and gates use side pylons and side applicators; the finish arch becomes pillars with a tape; claw, press, spatula, hands and flambé act at the drawn top from one side; nothing crosses a free lane.
- **Finish:** for tall towers, a crane tilt-up and a higher bun drop, then a wide shot with the chef for scale and a "N LAYERS!" readout (+0.5 s at most, total ≤ 5.3 s, skippable). Small burgers keep the classic finish plus the readout.
- **Perf target:** run tris ≤ 0.65M, draw calls ≤ classic + 5. Shadow frustum growth needs a decision (it would reduce shadow texel density).

### Camera presets [P] (user request 2026-12-05, centred rework after user feedback the same day; experimental, tall mode only)
- Switch `?cam=a|b|c|legacy` or Settings/Pause "Camera (experimental)"; default A; Old = the tall run camera above. Numbers: `src/config/camera.ts`.
- **Centred:** no lateral offset and no yaw; the burger stays near the frame centre (eye and look follow the plate x by the same 0.55, so steering translates the view and never rotates it); the look point is straight down the belt. FOV unchanged (52° / 66°).
- Up to 3 u drawn height (≈ k ≤ 15–20) the classic framing; then a smooth saturating curve of the drawn height raises the pitch, pulls the eye back (capped) and lifts it; the plate sits low (≈ 0.8 of the height from the top on desktop, ≈ 0.67–0.75 on portrait, above the value pill). A loss lowers the camera at 1/s.
- **A Centered balanced:** desktop pitch 32→50°, distance 9.5→11 u, look 9 u ahead (portrait 31→57°, 11 u, 7 u). **B Centered + forward look:** the look point runs to 12–13 u ahead, plate lower (0.85 / 0.75), more belt above the tower. **C Centered + adaptive zoom:** A with a pull-back to 12 u plus a level-speed term (11 → 16.2 u/s adds up to +1.5 u distance, +3° pitch, +3 u look-ahead; distance ≤ 13.5 u).
- Trade-off (accepted by the user's request): centred, the tower hides a strip of belt straight behind it in the player's own lane (≈ 10–13 u at the plateau, see PROJECT_STATE); neighbour lanes stay visible. The higher eye reads the tower shorter than Old.
- Finish: from the line to the bun landing a whole-burger shot (plate to the landing top bun, low 3/4) replaces the crane tilt-up; then the scale and pickup shots as before. Timeline unchanged.

## Kitchens [A][I]
Implemented: pools, featured recipes, bun skin, menu multiplier and a palette swap (floor, walls, belt body, trims, counters, sky). Themed props are art follow-up.
| # | Kitchen | Levels | Palette / props (art hints) | Unlocks | Menu × |
|---|---|---|---|---|---|
| 1 | Classic Burger Kitchen | 1–20 | the v0.1 look: cream tiles, ketchup red, mustard yellow | v0.1 set, onion, dispenser, double grill, spatula; Food Truck | ×1 |
| 2 | American Diner | 21–40 | b/w checkerboard, teal + cherry red, chrome, neon, jukebox | chicken, egg, swiss, jalapeño, toaster, hands; Fast Food, Drive-Thru | ×1.6 |
| 3 | Premium Restaurant | 41–60 | walnut, black/gold marble, brass, dim warm spots (keep the belt bright) | brioche, wagyu, mushrooms, slicer, flambé; Premium House | ×3.2 |
| 4 | Burger Factory | 61–80 | steel, safety yellow/black, machine blue, robot orange | club bun, mega dispenser, claw; Factory | ×5.6 |
| 5 | Future Kitchen | 81–100 | navy gloss, cyan/magenta/lime neon, white panels | plant patty, charcoal bun, recipe printer, laser; Franchise | ×10 |

Each kitchen has weighted ingredient pools (`content.ts`). The same chunk therefore yields different food in each kitchen.

## Level progression [A][I]
**Structure.** L1–5 are the v0.1 levels, unchanged. L6–100 are built from authored **chunks** (`progression.ts`, 75 chunks = short multi-segment sequences, each with an intent). A level is never placed at random:
1. `LEVEL_ARCS` hand-assigns every level an archetype, plus an optional *teach* (a new unlock) or *debut* (a new combo chunk).
2. The archetype's slot list (opener, collect, cook, hazard, choice, teach, finale) picks chunks that are eligible (every referenced id unlocked, difficulty window, not used in the previous 2 levels). The pick is weighted and uses a deterministic per-level seed (same level = same layout). Chunks may be mirrored.
3. Slots `@patty/@cheese/@veg/@extra/@new` resolve from the kitchen pools. `@new` stays the newest ingredient for 5 levels.
4. The existing fairness validator checks the result. A failed check rerolls (seed + 1000, at most 5 times).

**Milestones** (L5, 10, 20, …, 100) are fixed chunk sequences, with no RNG [I]. If an authored list is shorter than the archetype length at its speed, the composer pads it with kitchen collect chunks before the finale. x0 levels at kitchen ends are **bosses**: they combine everything taught in that kitchen and end in a giant tower. They never introduce new content. Balance pass (stage 7): no payout multiplier (the bigger burger is the reward). Bosses keep the 20-item feast pile; plain milestones use a normal collect chunk; each milestone has at most one sauce pass plus the finale's value gate. L10, L90 and L100 end on the plain grill-and-veg finale (no value gate), which brings them toward ≤ 2× their neighbours.

**Archetypes**
| Archetype | Speed | Length | Hazards | Intent |
|---|---|---|---|---|
| teach | −0.5 | 36–42 s | ×0.6 | one new thing, shown safe, repeated twice |
| standard | 0 | 40–48 s | ×1.0 | balanced |
| feast | +0.3 | 42–50 s | ×0.7 | huge tower, power fantasy |
| gauntlet | −0.3 | 34–42 s | ×1.4 | skill test |
| cook | −0.2 | 40–48 s | ×0.8 | station chains, recipes (the cooking pillar) |
| route | 0 | 38–46 s | ×1.0 | forks, greedy vs safe |
| breather | −0.4 | 30–36 s | ×0.5 | quick payout after a hard level |
| milestone / boss | +0.2 / +0.3 | 44–52 / 46–56 s | ×1.1 / ×1.2 | authored |

**Difficulty curve.** Speed (u/s) and hazard density (per 100 authored u) rise inside each kitchen and partly reset at each new kitchen (a sawtooth) while new mechanics are taught.

**Speed +20% [A][I] (user request 2026-12-04).** Config keeps the authored speeds and distances; the game runs every level at authored speed × 1.2 (`BALANCE.track.speedScale`) and stretches every along-track distance × 1.2 (`zScale`: segment positions, gaps, pickup spacing, hazard/station positions, level length). Object sizes and collision depths stay. So seconds are unchanged: run length, pickups per second, reaction gaps, telegraphs and safe windows; only the on-screen speed is higher. Lateral steering is untouched. Speeds below are runtime (authored in brackets); archetype offsets above are authored (× 1.2 at runtime).

| Kitchen | Speed (runtime) | Hazards /100 authored u | Chunk difficulty |
|---|---|---|---|
| Classic | 10.1–12.7 (v0.1 8.4–10.6), then 11.0→13.2 (9.2→11.0) | 0.8→2.0 | 1–2 → 2–4 |
| Diner | 12.0→13.9 (10.0→11.6) | 1.6→2.4 | 1–3 → 2–4 |
| Premium | 12.5→14.4 (10.4→12.0) | 1.8→2.6 | 1–3 → 3–5 |
| Factory | 13.0→14.9 (10.8→12.4) | 2.0→2.8 | 2–4 → 3–5 |
| Future | 13.4→15.4 (11.2→12.8) | 2.2→3.0 (cap 3.0) | 2–4 → 3–5 |

Fairness rules: forced lane changes are at least 1.0 s apart at level speed (target 1.25 s); the spatula counts as a side hazard here; at least 18 × 0.7 = 12.6 pickups per 100 authored u (÷ 1.2 per world u); timed hazards always have a telegraph and a safe window of at least 1.2 s; a press or a down spatula never passes the centre by more than 0.2 u and leaves ≥ 3.4 u free.

**Unlock schedule** (something new every 1–3 levels through L20; in the second half of each kitchen a combo debut or milestone every 2–4 levels):
L2 knife, spoiled, ×2 gates · L3 hot plate, forks, sauce, hot grill, Protection · L4 bacon, press, melter · L5 Mega Burger, Burger Plaza · L6 dispenser · L7 onion · L8 Food Truck · L9 Onion Crunch · L10 Lunch Rush · L11 Double Grill · L12 debut double-vs-hot · L13 spatula · L15 Spatula Alley · L17 dispenser pairs · L18 Hazard Alley · L20 boss · L21 Diner, chicken, Fast Food · L22 recipe · L23 toaster · L25 egg · L26 recipe · L27 hands · L29 swiss · L30 Rush Hour · L31 Drive-Thru · L32 debut · L33 jalapeño · L35 recipe · L36 debut · L40 boss · L41 Premium, brioche, Premium House · L42 slicer · L43 flambé · L44 debut · L45 wagyu · L46 recipe · L48 mushrooms · L49 recipe · L50 Chef's Table · L53, L56 debuts · L60 boss · L61 Factory, Burger Factory (ketchup line teach) · L62 recipe · L63 claw · L66 club bun · L67 recipe · L69 mega dispenser · L70 Assembly Line · L72, L73, L76 debuts · L80 boss · L81 Future, plant, charcoal bun, Franchise · L82 recipe · L83 laser · L84 debut · L85 recipe printer · L87 debut · L90 Orbit Diner · L93 debut · L100 Burger Galaxy → Endless.

## Endless mode [A][I]
Starts after L100. All content is unlocked. The visual kitchen rotates every 5 levels. Archetypes cycle (standard, feast, gauntlet, route, cook, standard, breather, feast, gauntlet). Every 10th endless level remixes a milestone or boss at endless speed. Speed starts at 14.4, adds 0.024 per level and caps at 16.2 (authored 12.0 + 0.02, cap 13.5, × 1.2 since 2026-12-04). Hazard density is 2.8. Payout uses ×10, plus 5% per 10 endless levels (at most ×2 extra).

## Economy [A]
**Payout** [I] = v0.1 payout × kitchen menu multiplier (1 / 1.6 / 3.2 / 5.6 / 10).
- **Pickup density** [A][I] (2026-12-04 user request): track pickups −30% on every level (`BALANCE.track.pickupDensity` 0.7). Each line keeps an even pick respaced over the same span, and clusters keep an even scatter. Stations, gates and start items are unchanged; layouts and lengths are identical.
- **Compensation:** `PAYOUT.densityPayoutComp` 1.29 scales the four value rows (layers, recipes, cooked, height) before the multipliers.
- **Measured** (110-level sim, 0 upgrades):
  - Bot total is +0.0% vs before; idle −8%, reckless −2%; kitchens within ±7%.
  - L1–5 bot: 451/698/588/526/1115 (was 475/716/676/441/1129).
  - `debugCampaign(110)` cumulative at runs 10/30/50/100: 14.0k / 101k / 353k / 3.11M (was 14.1k / 100k / 347k / 2.95M). First buys are unchanged (Franchise run 81 vs 82). Stage-7 balance pass: menu was 1/2/4/7/12 plus milestone ×1.25; the 110-run sim ran 40–50% ahead of plan.

**Upgrades** (cost = base × growth^level, rounded to $5 — the v0.1 formula)
| Upgrade | Max | Base | Growth | Per level | Unlock | Visible effect |
|---|---|---|---|---|---|---|
| Starting Ingredients [I] | 12 | 120 | 1.42 | +1 item | L1 | layers fly in at start |
| Burger Value [I] | 25 | 150 | 1.45 | +15% | L1 | HUD multiplier |
| Ingredient Multiplier [I] | 10 | 200 | 1.5 | +10% chance ×2 | L1 | "x2" pops |
| Obstacle Protection [I] | 8 | 300 | 1.6 | −5% of the layers lost to hazards (max −40%, always ≥ 1 lost; red gates unaffected) | L3 | shield flash, "Saved N!" |
| Business Income [I] | 12 | 2000 | 1.5 | +7% of all passive income | own 3 big businesses | $/min counter |

Totals to max: v0.1 three ≈ $129k; Burger Value 16–25 ≈ $3.5M more ($39.5k → $1.12M per level: the late/endless sink); Protection ≈ $21k; Business Income ≈ $515k.

**Burger Plaza [A][I]** (Empire v2, user-approved 2026-12-05; replaces the Burger Town map). An island plaza on calm water (`src/config/town.ts`, layout `plazaLayout.ts`, numbers `economy.ts`). Kept from Burger Town: walking (WASD / arrows, mouse hold; floating joystick on touch), the fixed-yaw follow camera (~50° down; the distance fits ≈ 32 m across on desktop, ≈ 14.5 m on phones), pads as the only way to buy, saved partial deposits, the Play button / stop, Space / Enter / Esc back to the runs. The 5 upgrades stay on the results screen.
- **Zones** (6, behind low toy walls, joined by bridges; zone 1 in the south with the arrival pier and the Play stop, zone 2 north of it, 3 / 4 east / west of zone 2, 5 and 6 further north; open free with their level; a closed zone stays visible in grey with a lock tag "Lv N" at its gate): 1 Burger Street L5 · 2 Diner Boulevard L21 · 3 Piazza L41 · 4 Harbour Market L61 · 5 Skyline L81 · 6 Grand Pier L101 (endless). First visit after an opening: a skippable moment (camera eases over, the gate wall sinks in a wave with dust and confetti, the floor tiles flip from grey to colour, banner "NEW ZONE! <name>"), once per zone (save bit = zone − 1).
- **Roster** (36 = 16 big with 4 stages (Stand 5) + 20 mini with 3 stages; ★ = the 7 old businesses, numbers unchanged; S1 price in brackets): Z1 ★Stand (owned), Soda L5 ($200), Hot-Dog L7 ($800), ★Food Truck L8 ($3k), Popcorn L11 ($2k), Burger Joint L14 ($8k), Ice-Cream L17 ($5k) · Z2 Coffee L21 ($4k), ★Fast Food L21 ($8k), Milkshake L24 ($6k), Sunny Café L26 ($12k), Donut L29 ($9k), ★Drive-Thru L31 ($12k), Cotton Candy L35 ($14k) · Z3 Juice L41 ($20k), ★Premium House L41 ($25k), Pizza Forno L44 ($40k), Gelato L47 ($30k), Sweet Bakery L50 ($60k), Pretzel L55 ($45k) · Z4 Fries L61 ($70k), ★Factory L61 ($60k), Noodle Lantern L64 ($110k), Smoothie L67 ($90k), Taco Fiesta L70 ($150k), Churro L75 ($120k) · Z5 ★Franchise L81 ($130k), Bubble Tea L83 ($150k), Sky Lounge L86 ($250k), Robo Vending L89 ($170k), Froyo L95 ($200k) · Z6 Waffle L101 ($120k), Burger Pier L105 ($220k), Candy Apple L110 ($150k), Lemonade Boat L115 ($180k), Golden Burger Tower L125 ($280k). Total ≈ $19.3M of stages; a business is buyable at max(its level, its zone's level).
- **Pads:** a rounded-rect pad in front of each lot (big 4.2 × 3.0 m, mini 3.0 × 2.3 m) with corner brackets, a business badge and a price plate (coin + amount). Stand on it: after a 0.4 s dwell the balance drains over T = clamp(0.5 + 0.25·log10(cost), 1, 2) s; 3D coins fly from the player into the pad (≈ 14/s), the coin sound rises in pitch (≤ 9/s), the plate counts down smoothly ("LEFT"), the frame fills clockwise, the pad squashes on entry. Step off = stop at once, the deposit is kept. Fully paid: scaffold pop, the stage rises with a squash / bounce, confetti, sound, the queue grows. A pad needs a step-off before it drains again. Locked pads: lock + "Level N", never drain. Empty lots show a translucent ghost of stage 1.
- **Life:** no people at all (2026-12-05 user request: no pedestrians, cars, staff or queueing customers; GLB `_staff_` / `_customer_` nodes are dropped at load). Each owned business in view pops a coin sparkle on each passive-income tick (`money_tick`).
- **Business Income** unlocks when 3 **big** businesses are owned (minis do not count).
- Level select [I]: tabs per kitchen + Endless; any level ≤ the highest reached can be replayed (payout as normal).
- Unlock popups [I]: one popup per newly reached level lists its unlocks (bigger "NEW KITCHEN" variant); seen ids are saved.

Pricing rule: S1 ≈ 1–2 runs of payout at its unlock level; no stage above $900k, so no purchase gap exceeds 10 min. Late incomes are small on purpose (active stays ≥ 3× passive). Completion target ≈ 5 h (L100 ≈ 2 h plus endless funded by zone 6 and the late stages). Measured 2026-12-05 (`debugCampaign(300)`, 0.8 × bot, 1.1 min/run, buy-cheapest, walking time not counted): all 124 stage buys done at run 248 (≈ 4.55 h; + walking ≈ 5 h); longest gap between business buys 9 runs (9.9 min, at run 244), between any buys 6 runs; cumulative $14.5k / 98k / 347k / 2.92M / 23.0M at runs 10 / 30 / 50 / 100 / 250.

**Passive and offline income [I]**
- Rate = Σ owned stage $/min × (1 + 7% × Business Income level).
- Online income accrues on a monotonic clock while the tab is visible, in every state including runs. Each step is clamped to 2 s. The game credits it automatically every 5 s.
- Offline income = 20% of the online rate, capped at **4 h**. An absence of 2 min or more opens a claim window that shows the time away and the amount. Absences under 30 s pay nothing.
- Anti-exploit:
  - `lastSeenWallMs` is saved every 10 s and on hide/pagehide.
  - The offline delta is measured from max(lastSeen, highWater), where highWater is the largest Date.now() ever saved.
  - Negative deltas (clock rolled back by more than 2 min) pay 0, and highWater does not move back. Setting the clock forward, claiming and setting it back therefore gains nothing more.
  - Deltas are clamped to the 4 h cap.
  - The offline amount is saved as a pending claim token `{seq, amount}` in the same write that advances lastSeen. The claim credits only if seq > lastClaimedSeq, so there is no double credit, and a closed tab keeps the claim.
  - A localStorage session lock (stale after 20 s) stops two tabs from accruing at once.
  - Corrupted or non-finite saves fall back to a backup key written every 10 saves, then to defaults. Money is capped at 1e15.
- Safety cap knob (off by default): passive income can never exceed 30% of the player's recent active $/min.

**Active vs passive** (stage-7 estimates: the measured 110-run campaign — 0.8 × bot, 1.1 min per run, cheapest item bought after every run — scaled by the new knobs; 9-run band averages; the lead re-runs the sim to verify)
| Level | Payout/run | Active $/min | Passive $/min | Ratio | 4 h offline ≈ runs |
|---|---|---|---|---|---|
| 10 | 2.0k | 1.8k | 70 | 26× | 1.7 |
| 20 | 3.9k | 3.55k | 190 | 19× | 2.3 |
| 30 | 6.1k | 5.55k | 500 | 11× | 3.9 |
| 40 | 10.2k | 9.3k | 1.1k | 8.5× | 5.2 |
| 50 | 20k | 18.2k | 2.2k | 8.3× | 5.3 |
| 60 | 24.6k | 22.4k | 2.7k | 8.3× | 5.3 |
| 70 | 31.1k | 28.3k | 5.2k | 5.4× | 8.0 |
| 80 | 32.5k | 29.5k | 5.8k | 5.1× | 8.6 |
| 90 | 47.8k | 43.5k | 10.7k | 4.1× | 10.7 |
| 100 | 61k | 55.4k | 12.3k | 4.5× | 9.7 |

Worst case (every unlocked stage bought, Business Income maxed): about 3.4× at L60, 3.6× at L80, 3.7× at L100 and 3.3× at the start of endless. At L40 it would be 2.5×, but that state is out of reach there (Business Income max alone costs $515k; about $175k has been earned by L40).

**Pacing (cheapest-first campaign, both columns measured)**
| Metric | Before | Stage-7 re-sim |
|---|---|---|
| Cumulative $ at run 10 / 30 / 50 / 100 | 16.6k / 122k / 464k / 3.12M | 15.3k / 99.5k / 346k / 2.87M |
| First buy: Truck / Fast Food / Drive-Thru / Premium / Factory / Franchise | run 16 / 34 / 42 / 54 / 69 / 86 | 20 / 32 / 40 / 49 / 66 / 82 |
| L61–100: runs with no purchase (longest streak) / unspent at L100 | 30 (6) / $396k | 22 (3) / $45.7k |
| Active ÷ passive per min at L20 / L50 / L100 | 20× / 16× / 4.8× | 27× / 11× / 10× |

The re-sim ran before the L10/L90/L100 finale swaps and the one-lane lasers. Those are not re-simulated yet.

L1–9 are unchanged: the first upgrade is affordable after run 1 even after a careless run, and runs 1–16 each buy at least one item. Money at run 10 stays above the old hand plan ($11k) because v0.1 upgrade costs and L1–5 are locked.

## Retention timeline (estimates, about 65 s per level)
| Time | Level | What lands |
|---|---|---|
| 0–30 s | L1 | first pickups at about 1.5 s, the grill tip, cooked patties, the tower grows |
| 30–60 s | L1 end | customers take their portions and pay, coins, first 1–2 upgrades bought |
| 5 min | L4–5 | 4 hazards learned, Bacon recipe, about 10 upgrade levels, Burger Plaza opens, Soda / Stand S2, Mega Burger |
| 10 min | L9 | dispenser, onion, Food Truck card, Onion Crunch, Lunch Rush next |
| 30 min | L27 | Diner since about 22 min: new look, ×1.6 prices, chicken, toaster, egg, hands; Fast Food card (≈ 2 runs if saved) |
| 1 h | L50 | Fast Food and Drive-Thru owned, Diner boss, Premium kitchen, slicer, flambé, wagyu, Premium House bought |
| Day 2 | L25–60 | offline claim (4 h ≈ 3–6 runs of payout at that stage), the next-goal strip, the next kitchen within 5–15 levels |

**Next-goal rule [A][I]:** the results screen always shows one strip with the nearest goal: the next unlock (level N), the next business or stage (with "≈ k runs"), or the next kitchen.

## Variety after 20–30 runs
- L1–20 add a new unlock or combo every 1–3 levels. L21 changes the kitchen look, prices and 4 ingredients.
- Risk 1: the Classic pool is about 30 eligible chunks and a level uses 8–10, so players will start to recognise individual chunks around L15–18. Ingredient remapping, mirroring, archetype rotation and a 2-level cooldown keep whole levels distinct, but chunk repetition is real and needs a playtest.
- Risk 2: the second half of each kitchen (x1–x9) has no new ingredients. It is carried by combo debuts, milestones and business stages. It is the weakest stretch.
- Risk 3: without a fail state, skill has no target beyond money. See the stars proposal below.

## Changes to approved v0.1 behaviour [A] (accepted by the lead 2026-12-03 as direct consequences of the user's v0.2 request)
1. The kiosk becomes the Burger Stand. Its 5 stages are bought in Burger Plaza (was the Empire screen, then Burger Town) and map to the v0.1 kiosk tiers. This replaces "the kiosk grows at 3/7/12/18 total upgrade levels". v1 saves start at stage = old tier + 1.
2. The level loop ("after L5, loop with +6% speed") is replaced by 100 levels plus endless.
3. The payout gains the kitchen multiplier (L1–5 unchanged). The milestone ×1.25 was removed in the stage-7 balance pass.
4. Ingredient Multiplier at max = 100% doubles, so long late levels often hit the 220-layer cap. Since 2026-12-04, items arriving at the cap are absorbed and their value counts.
5. Stage-7 balance pass (lead-requested): Burger Value max 15 → 25. Levels 1–15 keep the v0.1 costs.

## Proposed [P] — needs approval
- 1–3 stars per level (tower height or recipe goal) to give skill a target.
- Daily bonus level; burger and box skins.
- Rewarded-ad "×2 offline claim" or "×2 results" (only once the SDK is requested).