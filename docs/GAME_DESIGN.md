# Game Design

Status legend: **[I]** implemented in v0.1 · **[A]** approved by the user · **[P]** proposed, not approved.
All v0.1 mechanics and balance are **[A]** (frozen base, approved 2026-12-03). Exact numbers live in `src/config/`; this doc gives the rules.

## Core loop [I][A]
The burger moves forward automatically. The player steers it left/right to pick up ingredients, pass stations, choose gates and avoid hazards. At the finish the burger is closed, boxed and sold. Money buys upgrades, and the kiosk grows. Next level.
- Errors cost layers or value. They never end the run.
- Target run length is 35–60 s. The 5 levels currently measure 32–46 s.

## Controls [I][A]
Free horizontal drag (mouse/touch; one screen-width drag ≈ the full track), A/D or arrows. No hold to move forward. Esc/P pauses. Space/Enter means "next level" on results.

## Ingredients [I]
Kinds: bottom bun (start), patty (raw / cooked / burnt), cheese (can melt), lettuce, tomato, bacon, pickle, top bun (finish only). Sauce is a coating layer. Spoiled and charred are damage states.
- Value: cooked patty ≫ raw > burnt.
- Each kind has a fixed layer height, so the tower grows by real thickness.
- The tower is capped at 220 layers.

## Stations [I]
- **Grill:** raw patties → cooked.
- **Hot grill:** raw → cooked, cooked → burnt. This is the risk/reward route.
- **Cheese:** melts all cheese (melted counts as cheese for recipes). With no cheese it drops 2 slices.
- **Sauce:** +12% value multiplier per pass, max 3 passes.

## Gates (green = good, red = bad) [I]
- Good: +5 ingredients; ×2 patties; ×2 cheese; Quality (cooks raw/burnt patties, repairs spoiled/charred); +25% value.
- Bad: −4 top layers; −20% value; Burn (burns 50% of patties).
- Gates come as pairs or singles. Overhead gates lift for tall burgers.

## Hazards [I]
- **Knife:** cuts every layer above its height (cuts at least 2).
- **Hot plate:** chars 4 layers.
- **Spoiled food:** spoils the top 3.
- **Press:** periodic, removes 5 layers if hit while down.
- **Dividers:** create forks with two routes.

## Recipes [I]
Order-free. Ingredients are assigned to the best non-overlapping set of recipes; each completed one gives a bonus:
- Double Cheeseburger (2 cooked patties + 2 cheese)
- Bacon Burger (patty + cheese + bacon)
- Classic (patty + cheese + lettuce + tomato)

The HUD shows recipe chips.

## Finish & economy [I][A]
- Finish sequence: slide → top bun drops → camera orbit → box covers the burger → box flies to the kiosk → coins → results screen.
- Payout = (ingredient value + recipe bonuses + quality bonus for cooked patties + height bonus per layer) × stack multiplier (gates/sauce, min 0.2) × burger-value upgrade.
- Reference payouts (simulation, bot): L1 ≈ $475 … L5 ≈ $1129. Careless runs still earn ≈ $100–400.

## Upgrades & kiosk [I][A]
- **Starting Ingredients:** +1 starting item per level, max 12.
- **Burger Value:** +15% per level, max 15.
- **Ingredient Multiplier:** +10% chance a pickup comes in double, max 10.
- Costs grow exponentially (see `balance.ts`).
- The kiosk visually upgrades at 3 / 7 / 12 / 18 total upgrade levels.

## Levels [I][A]
Built from reusable segments (`segments.ts`) listed per level (`levels.ts`). After level 5 the levels loop with +6% speed per loop.

| # | Name | Focus |
|---|---|---|
| 1 | First Burger | tutorial: pickups, grill, simple gates |
| 2 | Double Trouble | ×2 gates, first knives and spoiled food |
| 3 | Hot Kitchen | forks, hot plates, sauce, hot-grill risk |
| 4 | Bacon Madness | bacon recipe, presses, cheese station |
| 5 | Mega Burger | everything, long run, tall tower |

Tutorial tips appear once per hazard/station type (saved).

## Proposed [P] — needs approval
- More levels (target 10–20) and new segment combos.
- Daily/bonus level, skins for burger/box, extra recipes.
- A rewarded-ad multiplier on results (only once the SDK is requested).
