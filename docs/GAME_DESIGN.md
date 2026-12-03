# Game Design (v0.2 spec)

Legend: **[I]** implemented · **[A]** approved (user-confirmed or user-requested scope) · **[P]** proposed, needs approval.
v0.1 rules are **[I][A]** and stay. v0.2 items were requested by the user (2026-12-03) and are **[A]**; those marked **[I]** are implemented.
Exact numbers live in `src/config/`. v0.1: `balance.ts`, `ingredients.ts`, `recipes.ts`, `segments.ts`, `levels.ts`. v0.2: `content.ts`, `economy.ts`, `progression.ts`. All money and time figures in the v0.2 sections are **estimates**: they come from a hand-calculated model based on the measured v0.1 payouts, not from a simulation.

## Core loop [I][A]
The burger moves forward automatically. The player steers it, picks up food, passes stations, chooses gates and dodges hazards. At the finish the burger is closed, boxed and sold. The money buys upgrades and businesses, then the next level starts.
- Errors cost layers or value. They never end a run.
- Runs last 30–60 s, and the transitions between levels stay fast. The pillar is that collecting and cooking food feels great; the game must not become a math-gate runner.
- Controls [I][A]: free horizontal drag, or A/D and the arrow keys. Esc/P pauses. Space/Enter starts the next level.

## Ingredients (20) [A][I]
All 20 are in the game. Kinds without a model yet render as a tinted, height-scaled existing model until the artist adds them.
Patty family = raw / cooked / burnt. Grills, the Quality gate and the ×2-patties gate treat every patty the same way. Every cheese counts as "cheese". Each layer fills one recipe slot.

| # | Ingredient | Kitchen / unlock | Value $ | Height | Rule |
|---|---|---|---|---|---|
| 1 | Sesame Bun (bottom/top) | Classic L1 [I] | 2 / 4 | 0.34 / 0.62 | start/finish bun |
| 2 | Beef Patty | Classic L1 [I] | 2 / 7 / 1 | 0.25 | patty |
| 3 | Cheddar | L1 [I] | 3 | 0.06 | melts |
| 4 | Lettuce | L1 [I] | 2 | 0.10 | — |
| 5 | Tomato | L1 [I] | 2 | 0.11 | — |
| 6 | Pickles | L1 [I] | 2 | 0.07 | — |
| 7 | Ketchup (coating) | L3 [I] | 2 | 0.025 | sauce station |
| 8 | Bacon | L4 [I] | 5 | 0.10 | — |
| 9 | Onion Rings | Classic L7 | 3 | 0.09 | — |
| 10 | Crispy Chicken | Diner L21 | 2 / 8 / 1 | 0.24 | patty family |
| 11 | Fried Egg | Diner L25 | 4 | 0.08 | — |
| 12 | Swiss Cheese | Diner L29 | 4 | 0.06 | counts as cheese, melts |
| 13 | Jalapeños | Diner L33 | 3 | 0.06 | — |
| 14 | Brioche Bun (skin) | Premium L41 | 3 / 6 | 0.36 / 0.66 | kitchen start/finish bun |
| 15 | Wagyu Patty | Premium L45 | 4 / 14 / 1 | 0.27 | patty family |
| 16 | Mushrooms | Premium L48 | 4 | 0.09 | — |
| 17 | BBQ Sauce (coating) | Factory L61 | 3 | 0.03 | BBQ Smoker; shares the 3-pass sauce cap |
| 18 | Club Bun | Factory L66 | 3 | 0.22 | middle bun; the toaster toasts it |
| 19 | Plant Patty | Future L81 | 3 / 11 / 1 | 0.25 | patty family |
| 20 | Charcoal Bun (skin) | Future L81 | 4 / 8 | 0.34 / 0.62 | kitchen start/finish bun |

The tower cap stays at 220 layers [I].

## Recipes (12) [A]
The rule is the v0.1 rule: recipes are order-free, and the game assigns the best non-overlapping set. The HUD shows at most 4 chips (the kitchen's featured list).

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
| BBQ Smokehouse [I] | patty + bacon + onion + BBQ | 30 | L62 |
| Big Stack [I] | 2 patty + club bun + cheese + lettuce | 34 | L67 |
| Green Future [I] | plant + lettuce + tomato + onion | 32 | L82 |

## Stations [A]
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
| BBQ Smoker [I] | L61 | like Ketchup, but BBQ; shares the 3-pass cap |
| Mega Dispenser [I] | L69 | full-width, drops 8 |
| Recipe Printer [I] | L85 | drops one cooked featured-recipe kit (max 5 items) |

## Gates [I][A]
Unchanged from v0.1. Good: +5, ×2 patties, ×2 cheese, Quality, +25%. Bad: −4 layers, −20%, Burn.
New budget rule (v0.2): a level has at most 4 gate segments, and gates take at most 15% of its length.

## Obstacles (9) [A]
Every hazard keeps red/striped danger cues in every kitchen. Every hazard is protectable (see Obstacle Protection).

| Obstacle | Unlock | Behaviour / damage | Counterplay | Visual identity |
|---|---|---|---|---|
| Knife [I] | L2 | cuts every layer above 2.6 (at least 2) | dodge it, or stay short | v0.1 blade |
| Spoiled Food [I] | L2 | spoils the top 3 | spot it; the Quality gate repairs | v0.1 green stink |
| Hot Plate [I] | L3 | chars 4 layers (from the bottom) | change lane | v0.1 glowing plate |
| Press [I] | L4 | removes the top 5 when down (2.4 s period) | timing or the free lane | v0.1 ram |
| Swinging Spatula [I] | L13 | pendulum across ±2.4 every 2.2 s; flips off the top 3 | pass on the side it just left | giant red spatula, shadow arc on the belt |
| Hungry Hands [I] | L27 | edges (abs x ≥ 1.0) are grabbed for 1.0 s of every 2.4 s; top 3 removed | stay in the centre while the hands are out | gloved hands from the diner counter that wiggle 0.4 s first |
| Flambé Burner [I] | L43 | lane flame, on 0.8 s of every 2.2 s; chars the top 3 | pass between bursts | copper ring, blue pilot flicker, then a tall flame |
| Robot Claw [I] | L63 | rail claw sweeps ±2.4 at 3 u/s; removes the top 4 | avoid the red target ring | orange arm on a yellow/black rail, ring always projected |
| Laser Gate [I] | L83 | beam at 2.0, on 0.8 s of every 2.0 s (clamped so the safe window stays ≥ 1.2 s); cuts above it (at least 2) | cross while it is off (a dotted beam warns first) | chrome posts, magenta beam (never red or green) |

## Kitchens [A][I]
Implemented: pools, featured recipes, bun skin, menu multiplier and a palette swap (floor, walls, belt body, trims, counters, sky). Themed props are art follow-up.
| # | Kitchen | Levels | Palette / props (art hints) | Unlocks | Menu × |
|---|---|---|---|---|---|
| 1 | Classic Burger Kitchen | 1–20 | the v0.1 look: cream tiles, ketchup red, mustard yellow | v0.1 set, onion, dispenser, double grill, spatula; Food Truck | ×1 |
| 2 | American Diner | 21–40 | b/w checkerboard, teal + cherry red, chrome, neon, jukebox | chicken, egg, swiss, jalapeño, toaster, hands; Fast Food, Drive-Thru | ×2 |
| 3 | Premium Restaurant | 41–60 | walnut, black/gold marble, brass, dim warm spots (keep the belt bright) | brioche, wagyu, mushrooms, slicer, flambé; Premium House | ×4 |
| 4 | Burger Factory | 61–80 | steel, safety yellow/black, machine blue, robot orange | BBQ + smoker, club bun, mega dispenser, claw; Factory | ×7 |
| 5 | Future Kitchen | 81–100 | navy gloss, cyan/magenta/lime neon, white panels | plant patty, charcoal bun, recipe printer, laser; Franchise | ×12 |

Each kitchen has weighted ingredient pools (`content.ts`). The same chunk therefore yields different food in each kitchen.

## Level progression [A][I]
**Structure.** L1–5 are the v0.1 levels, unchanged. L6–100 are built from authored **chunks** (`progression.ts`, 75 chunks = short multi-segment sequences, each with an intent). A level is never placed at random:
1. `LEVEL_ARCS` hand-assigns every level an archetype, plus an optional *teach* (a new unlock) or *debut* (a new combo chunk).
2. The archetype's slot list (opener, collect, cook, hazard, choice, teach, finale) picks chunks that are eligible (every referenced id unlocked, difficulty window, not used in the previous 2 levels). The pick is weighted and uses a deterministic per-level seed (same level = same layout). Chunks may be mirrored.
3. Slots `@patty/@cheese/@veg/@extra/@new` resolve from the kitchen pools. `@new` stays the newest ingredient for 5 levels.
4. The existing fairness validator checks the result. A failed check rerolls (seed + 1000, at most 5 times).

**Milestones** (L5, 10, 20, …, 100) are fixed chunk sequences, with no RNG [I]. If an authored list is shorter than the archetype length at its speed, the composer pads it with kitchen collect chunks before the finale. x0 levels at kitchen ends are **bosses**: they combine everything taught in that kitchen and end in a giant tower. They never introduce new content. Payout ×1.25 from L10 on.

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
| milestone / boss | +0.2 / +0.3 | 48–56 / 52–60 s | ×1.1 / ×1.2 | authored |

**Difficulty curve.** Speed (u/s) and hazard density (per 100 u) rise inside each kitchen and partly reset at each new kitchen (a sawtooth) while new mechanics are taught.

| Kitchen | Speed | Hazards /100 u | Chunk difficulty |
|---|---|---|---|
| Classic | 8.4–10.6 (v0.1), then 9.2→11.0 | 0.8→2.0 | 1–2 → 2–4 |
| Diner | 10.0→11.6 | 1.6→2.4 | 1–3 → 2–4 |
| Premium | 10.4→12.0 | 1.8→2.6 | 1–3 → 3–5 |
| Factory | 10.8→12.4 | 2.0→2.8 | 2–4 → 3–5 |
| Future | 11.2→12.8 | 2.2→3.0 (cap 3.0) | 2–4 → 3–5 |

Fairness rules: forced lane changes are at least 1.0 s apart at level speed (target 1.25 s); at least 18 pickups per 100 u (v0.1 L1 has about 33); timed hazards always have a telegraph and a safe window of at least 1.2 s.

**Unlock schedule** (something new every 1–3 levels through L20; in the second half of each kitchen a combo debut or milestone every 2–4 levels):
L2 knife, spoiled, ×2 gates · L3 hot plate, forks, sauce, hot grill, Protection · L4 bacon, press, melter · L5 Mega Burger, Empire screen · L6 dispenser · L7 onion · L8 Food Truck · L9 Onion Crunch · L10 Lunch Rush · L11 Double Grill · L12 debut double-vs-hot · L13 spatula · L15 Spatula Alley · L17 dispenser pairs · L18 Hazard Alley · L20 boss · L21 Diner, chicken, Fast Food · L22 recipe · L23 toaster · L25 egg · L26 recipe · L27 hands · L29 swiss · L30 Rush Hour · L31 Drive-Thru · L32 debut · L33 jalapeño · L35 recipe · L36 debut · L40 boss · L41 Premium, brioche, Premium House · L42 slicer · L43 flambé · L44 debut · L45 wagyu · L46 recipe · L48 mushrooms · L49 recipe · L50 Chef's Table · L53, L56 debuts · L60 boss · L61 Factory, BBQ, Burger Factory · L62 recipe · L63 claw · L66 club bun · L67 recipe · L69 mega dispenser · L70 Assembly Line · L72, L73, L76 debuts · L80 boss · L81 Future, plant, charcoal bun, Franchise · L82 recipe · L83 laser · L84 debut · L85 recipe printer · L87 debut · L90 Orbit Diner · L93 debut · L100 Burger Galaxy → Endless.

## Endless mode [A][I]
Starts after L100. All content is unlocked. The visual kitchen rotates every 5 levels. Archetypes cycle (standard, feast, gauntlet, route, cook, standard, breather, feast, gauntlet). Every 10th endless level remixes a milestone or boss at endless speed. Speed starts at 12.0, adds 0.02 per level and caps at 13.5. Hazard density is 2.8. Payout uses ×12, plus 5% per 10 endless levels (at most ×2 extra).

## Economy [A]
**Payout** [I] = v0.1 payout × kitchen menu multiplier (1/2/4/7/12) × milestone ×1.25 (L10+). L1–5 keep exactly the v0.1 numbers.

**Upgrades** (cost = base × growth^level, rounded to $5 — the v0.1 formula)
| Upgrade | Max | Base | Growth | Per level | Unlock | Visible effect |
|---|---|---|---|---|---|---|
| Starting Ingredients [I] | 12 | 120 | 1.42 | +1 item | L1 | layers fly in at start |
| Burger Value [I] | 15 | 150 | 1.45 | +15% | L1 | HUD multiplier |
| Ingredient Multiplier [I] | 10 | 200 | 1.5 | +10% chance ×2 | L1 | "x2" pops |
| Obstacle Protection [I] | 8 | 300 | 1.6 | −5% of the layers lost to hazards (max −40%, always ≥ 1 lost; red gates unaffected) | L3 | shield flash, "Saved N!" |
| Business Income [I] | 10 | 1000 | 1.75 | +5% of all passive income | own 2 businesses | $/min counter |

Totals to max (est.): v0.1 three ≈ $129k, Protection ≈ $21k, Business Income ≈ $357k.

**Restaurant empire [I].** A 3D Empire screen with 7 plots (drag to pan; locked plots show their unlock level). Tapping a plot opens its card: Buy, or Upgrade to the next stage. Each stage adds visible details. The Burger Stand is the v0.1 finish kiosk.
- Level select [I]: tabs per kitchen + Endless; any level ≤ the highest reached can be replayed (payout as normal).
- Unlock popups [I]: one popup per newly reached level lists its unlocks (bigger "NEW KITCHEN" variant); seen ids are saved.
| Business | Unlock | Stage costs (S1 = buy) | Base $/min per stage |
|---|---|---|---|
| Burger Stand | owned | 0 / 400 / 1.2k / 2.8k / 6k | 15 / 40 / 70 / 110 / 160 |
| Food Truck | L8 | 2.5k / 4.5k / 8k / 13k | 80 / 110 / 150 / 200 |
| Fast Food Restaurant | L21 | 10k / 16k / 25k / 38k | 150 / 200 / 260 / 330 |
| Drive-Thru | L31 | 20k / 32k / 48k / 70k | 250 / 330 / 420 / 520 |
| Premium Burger House | L41 | 55k / 80k / 115k / 160k | 600 / 780 / 1000 / 1250 |
| Burger Factory | L61 | 120k / 170k / 240k / 330k | 1300 / 1700 / 2150 / 2700 |
| International Franchise | L81 | 250k / 400k / 600k / 850k | 2500 / 3100 / 3800 / 4600 |

Each business costs about 2–6 runs of payout at its unlock level. Franchise stages 2–4 are long-term goals for endless mode.

**Passive and offline income [I]**
- Rate = Σ owned stage $/min × (1 + 5% × Business Income level).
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

**Active vs passive (estimates; typical player = 0.8 × bot; 1.1 min per level including finish and results)**
| Level | Payout/run | Active $/min | Passive $/min (planned purchases) | Ratio | 4 h offline ≈ runs |
|---|---|---|---|---|---|
| 10 | 1.3k | 1.2k | 40 | 30× | 1.5 |
| 20 | 2.5k | 2.3k | 190 | 12× | 3.6 |
| 30 | 5.2k | 4.7k | 460 | 10× | 4.3 |
| 40 | 6.7k | 6.1k | 870 | 6.9× | 6.3 |
| 50 | 13.3k | 12.1k | 1.2k | 10× | 4.3 |
| 60 | 17k | 15.4k | 2.2k | 6.9× | 6.3 |
| 70 | 26.6k | 24.2k | 4.4k | 5.4× | 8.0 |
| 80 | 31.2k | 28.4k | 5.5k | 5.2× | 8.4 |
| 90 | 48.3k | 43.9k | 9.7k | 4.5× | 9.6 |
| 100 | 56.1k | 51k | 11.1k | 4.6× | 9.5 |

Worst case (every unlocked stage bought and Business Income maxed): 3.3× at L40 and 3.5× at L100. Active play stays at least 3× (planned at least 4.5×) more profitable per minute. Cumulative income by L100 is about $2.4M; about $2.2M of purchases are planned by then.

**First 30 runs** (hand calculation; policy: buy the cheapest available item every results screen; v0.1 measured payouts for L1–5)
| Run | Payout | Cumulative (incl. passive) | Bought | New content |
|---|---|---|---|---|
| 1 | 380 (careless 280) | 397 | Start Ingr 1, Value 1 ($270) | core loop |
| 2 | 664 | 1,077 | SI 2, Mult 1, BV 2 | knife, spoiled, ×2 gates |
| 3 | 758 | 1,852 | SI 3, Protection 1, Mult 2 | hot plate, fork, sauce, hot grill |
| 4 | 533 | 2,401 | BV 3, SI 4 | bacon, press, melter |
| 5 | 1,496 | 3,914 | Stand S2, Mult 3, BV 4 | Mega Burger, Empire |
| 6 | 1,014 | 4,972 | Prot 2, SI 5 | dispenser |
| 7 | 1,060 | 6,076 | BV 5, Mult 4 | onion |
| 8 | 1,259 | 7,379 | SI 6 | Food Truck card |
| 9 | 1,311 | 8,734 | Prot 3, BV 6 | Onion Crunch |
| 10 | 2,177 | 10,955 | SI 7, Mult 5 | Lunch Rush |
| 11 | 1,598 | 12,597 | Stand S3 | Double Grill |
| 15 | 2,034 | 20,177 | Prot 5 | Spatula Alley |
| 19 | 2,536 | 29,785 | Food Truck | — |
| 20 | 3,848 | 33,798 | Stand S4, Business Income 1 | Classic boss |
| 21 | 3,598 | 37,615 | BV 9 | Diner (×2), chicken, Fast Food card |
| 25 | 4,358 | 54,905 | BV 10 | egg |
| 30 | 7,853 | 83,697 | Stand S5 | Rush Hour |

The first upgrade is affordable after run 1, even after a careless run. Every run buys at least one item. A player who saves can buy the Fast Food Restaurant around L23–25.

## Retention timeline (estimates, about 65 s per level)
| Time | Level | What lands |
|---|---|---|
| 0–30 s | L1 | first pickups at about 1.5 s, the grill tip, cooked patties, the tower grows |
| 30–60 s | L1 end | box flies to the kiosk, coins, first 1–2 upgrades bought |
| 5 min | L4–5 | 4 hazards learned, Bacon recipe, about 10 upgrade levels, Stand S2 (the kiosk grows), Mega Burger, Empire preview |
| 10 min | L9 | dispenser, onion, Food Truck card, Onion Crunch, Lunch Rush next |
| 30 min | L27 | Diner since about 22 min: new look, ×2 prices, chicken, toaster, egg, hands; Fast Food bought |
| 1 h | L50 | Drive-Thru, Diner boss, Premium kitchen, slicer, flambé, wagyu, Premium House card |
| Day 2 | L25–60 | offline claim (4 h ≈ 3–6 runs of payout at that stage), the next-goal strip, the next kitchen within 5–15 levels |

**Next-goal rule [A][I]:** the results screen always shows one strip with the nearest goal: the next unlock (level N), the next business or stage (with "≈ k runs"), or the next kitchen.

## Variety after 20–30 runs
- L1–20 add a new unlock or combo every 1–3 levels. L21 changes the kitchen look, prices and 4 ingredients.
- Risk 1: the Classic pool is about 30 eligible chunks and a level uses 8–10, so players will start to recognise individual chunks around L15–18. Ingredient remapping, mirroring, archetype rotation and a 2-level cooldown keep whole levels distinct, but chunk repetition is real and needs a playtest.
- Risk 2: the second half of each kitchen (x1–x9) has no new ingredients. It is carried by combo debuts, milestones and business stages. It is the weakest stretch.
- Risk 3: without a fail state, skill has no target beyond money. See the stars proposal below.

## Changes to approved v0.1 behaviour [A] (accepted by the lead 2026-12-03 as direct consequences of the user's v0.2 request)
1. The kiosk becomes the Burger Stand. Its 5 stages are bought on the Empire screen and map to the v0.1 kiosk tiers. This replaces "the kiosk grows at 3/7/12/18 total upgrade levels". v1 saves start at stage = old tier + 1.
2. The level loop ("after L5, loop with +6% speed") is replaced by 100 levels plus endless.
3. The payout gains the kitchen and milestone multipliers (L1–5 unchanged).
4. Watch item (open): Ingredient Multiplier at max = 100% doubles, and long late levels may often hit the 220-layer cap (where pickups are silently consumed). QA should measure the cap hit rate before tuning.

## Proposed [P] — needs approval
- 1–3 stars per level (tower height or recipe goal) to give skill a target.
- Daily bonus level; burger and box skins.
- Rewarded-ad "×2 offline claim" or "×2 results" (only once the SDK is requested).
