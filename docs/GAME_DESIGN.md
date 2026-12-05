# Game Design (v0.3 "Food Empire Rush" spec)

Legend: **[I]** implemented · **[A]** approved (user-confirmed or user-requested scope) · **[P]** proposed, needs approval.
Working title Food Empire Rush (the project is not renamed). v0.3 = the user's new direction of 2026-12-05 (Coin Run as a reference, not copied): the empire is the main game, the run is how products are made. The v0.2 game is tagged `burger-tower-v0.2` (= 89f77e9). Run rules below (ingredients, stations, gates, hazards, visual stack, levels) are v0.1/v0.2 and still apply unless v0.3 changes them.
Exact numbers live in `src/config/`: run `balance.ts`, `content.ts`, `levels.ts`, `progression.ts`, `feel.ts`; empire `empire.ts` (economy), `district1.json` (layout, shared with Blender), `empireSim.ts`, `empireScene.ts`.

## Food Empire Rush v0.3 [A][I] (user request 2026-12-05)
**Loop.** Run (collect, the huge swaying tower) → finish: the top bun drops, the burger becomes N boxed burgers ("+N Burgers") → the boxes go to the empire **warehouse** (a run gives no money) → the player (red bellhop) walks the district: the warehouse pickup zone loads boxes into his arms (stacked in front of him), the stock zone next to a business flies them onto free **vitrine** slots (every item visible) → customers walk in, buy one item, pay (coins to the money pill) → money buys businesses and upgrades on floor **pads** → workers automate delivery, auto-production makes old businesses passive. Empty vitrine = no sales; full vitrine = the rest stays in the arms.
- **Run [I]:** minimal track (clean conveyor, sky + ground, no kitchen decor), ingredients, stations, gates, hazards, tall tower with sway/bend, centred camera (TALL mode + preset A tuned forward). Runs 25–45 s (all 110 levels measured in range); L1 is a 14.5 s tutorial (no hazards). Recipe toasts and the money pill are gone from the run; the in-run pill shows the products so far. Run upgrades (Starting Ingredients, Burger Value, Multiplier, Protection) are not offered in v0.3 (code kept).
- **Yield [I]:** products = clamp(round(run value / `RUN_YIELD.valuePerItem` 30), min 5, max 99); the first run of a save ≥ 10. Run value = the v0.1 payout total without the kitchen multiplier (stations, cooking, gates still matter). Bot reference L1–5: 267/558/424/488/741 → 9/19/14/16/25 burgers.
- **Finish [I]:** ≈ 2.2 s, skippable after 0.3 s: glide, top bun, the burger pops into ≤ 16 instanced boxes (`prod_burger`), pile, whoosh away; "+N Burgers" count-up; products credited exactly once. Results: "+N Burgers", warehouse bar, **Next Run** / **My Empire** (My Empire primary with a hand until the empire tutorial is done).
- **Boot [I]:** a clean save starts on the track ("Drag to Move", run starts on the first drag; no menu, no popups); a returning player boots into the empire.

**District 1 "Burger Street" [I]** (`district1.json`; models `district.glb`, `products.glb`): open plaza 30 × 27 m with low walls, the main south gate with the RUN gate/pad, a gap per business for its customers, no roads/cars/pedestrians/clutter. Fictional brands only.
| Business | Kind | Product / supply | Price | Notes |
|---|---|---|---|---|
| Burger Stand "Bun Bros" | big | burger, warehouse → carried to the vitrine | owned | vitrine 5 → 8 → 12, price $10 → 15 → 25, worker, Auto Grill |
| Lemonade Stand "Sunny Squeeze" | mini | lemonade, own machine fills its vitrine | $80 (pad after $50 earned) | passive; price / speed upgrades |
| Donut Stand "Holey Moly" | mini | donut, own machine | $250 | passive; price / speed upgrades |
| French Fries Shop "Golden Crunch" | big | fries, warehouse (its fryer feeds it now; a future fries run plugs in via `ProductId`) | $1,500 | the next big goal (≈ minute 13–15) |
Global pads near the warehouse: Bigger Warehouse (40 → 60 → 100 per product), Stronger Arms (carry 5 → 8 → 12).
- **Pads [I]:** rounded floor pad with icon, name and price; standing on it drains money in small portions (coins fly in, the plate counts down), stepping off stops, partial deposits are saved, a full payment pops the building/upgrade in. One pad per pad slot shows the next level of the first eligible track; pads appear progressively (`showAfter`) so the first visit shows one upgrade.
- **Automation [I]:** Hire Worker (boxes per trip; the worker carries warehouse → vitrine), Auto Grill / Fryer (s per item into the warehouse, paused at capacity). Runs ≈ 4× automation at minute 15 (sim). Runs never lose products: the warehouse may exceed its capacity (shown red); only auto-production stops there.
- **Customers [I]:** only functional: they enter through their business's wall gap, queue at up to 3 spots, buy one item per sale interval while stock lasts, then leave. They may wait at an empty counter (no sale without stock). On the first visit one customer already waits.
- **Offline [I]:** the online simulation earns online (no separate passive accrual, so no double credit); offline = 20% of the automated sustainable $/min (minis always; big businesses only with worker + auto-production), capped at 4 h, claimed once via the existing token.
- **First minute [I]** (clean save, scripted bot, no hesitation): finish 15.5 s · results 17.6 · empire 19.6 · first pickup 21.2 · first restock 23 · first sale 25 · first purchase 37 s. Hints: Drag to Move → Collect Food → My Empire hand → Pick up burgers → Stock Your Shop → Earn Money → Upgrade Your Business → Make more burgers! (DOM arrow, ghost joystick / WASD on the first visit).
- **First 15 min (sim, bot policy, `debugEmpireSim(15)`) [I]:** $8.3k earned, 17 runs, every gap between purchases ≤ 94 s; Showcase 0:37, Lemonade 1:25, worker 4:31, Donut 7:03, Auto Grill 8:59, Fries Shop 14:26 (0.8 × bot skill: no Fries by 15 min). Estimates for humans; the playtest decides.

## Core loop (run) [I][A]
The burger moves forward automatically. The player steers it, picks up food, passes stations, chooses gates and dodges hazards. At the finish the burger becomes boxed products for the empire (v0.3).
- Errors cost layers or value. They never end a run.
- Runs last 25–45 s (v0.3). The pillar is that collecting and cooking food feels great; the game must not become a math-gate runner.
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

**Finish [I] (v0.3):** see "Food Empire Rush v0.3" above (box finish). The v0.2 order-pickup finish (counter, worker, customers, coins) was removed from the run; its code/models are unused.

## Tall tower [A][I] (user request 2026-12-04; the v0.3 default: the user asked for the huge tower and a centred camera)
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

## Economy
The v0.2 economy (money payout per run, kitchen payout multiplier, results-screen upgrades, Burger Plaza with 36 businesses, $/min passive) is superseded by the v0.3 product economy above (tag `burger-tower-v0.2` keeps it).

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
- v0.3: a fries run (potatoes, slicing, frying) feeding `fries` into the warehouse; run upgrades as empire pads ("Kitchen": bigger start, x2 pickups); district 2.
- v0.3 designer proposals: a machine-speed track for minis; earlier Fries Shop (move its price or the late Burger pads).
- Daily bonus level; burger and box skins.
- Rewarded-ad "×2 offline claim" or "×2 results" (only once the SDK is requested).