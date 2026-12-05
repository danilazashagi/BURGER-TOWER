# Food Empire Rush v0.3 — shared studio brief (lead)

Working title Food Empire Rush (do NOT rename the project/files). Reference feel: Coin Run (CrazyGames) — do not copy.
Repo /home/user/BURGER-TOWER, branch `prototype`. Old version tagged locally `burger-tower-v0.2` (= 89f77e9).
Read CLAUDE.md rules. Reply/report in English to the lead, short.

## New core loop (user-approved direction, 2026-12-05)
Run (collect ingredients, huge swaying tower) → finish: top bun drops, the burger turns into N boxed burgers ("+15 Burgers")
→ boxes go to the empire WAREHOUSE (no money from runs any more) → the player (red bellhop, player.glb) walks in the
empire: warehouse pickup zone auto-loads boxes into his arms (stacked in front of him) → near a business STOCK zone the
boxes fly onto free VITRINE slots (every item visible) → CUSTOMERS (only functional ones) walk in, buy one item, pay
(coin fx + sound) → money buys businesses and upgrades on floor PADS (drain money in small portions, coins fly into the
pad, partial deposits saved, building pops in with animation) → workers automate delivery, auto-production makes old
businesses passive → active runs must produce much more than auto-production.
Empty vitrine = no sales. Full vitrine = the rest stays in the player's arms.

## Scope now: ONE district "Burger Street" (vertical slice), first 10–15 min polished
- Burger Stand (big, owned from start): vitrine 5 slots, manual restock from the warehouse, auto sales, upgrades + worker + Auto Grill.
- Lemonade Stand (mini, brand "Sunny Squeeze"): own machine makes lemonade straight into its vitrine; customers buy; passive.
- Donut Stand (mini, brand "Holey Moly"): same model of play, own model, a few upgrades.
- French Fries Shop (big, brand "Golden Crunch"): next major goal; product 'fries' lives in the warehouse; for now its
  own fryer auto-production feeds it (architecture ready for a future fries RUN: `ProductId` per run). No 2nd track yet.
- Burger Stand brand "Bun Bros". Fictional brands only, no real logos.
- Global pads: Bigger Warehouse, Stronger Arms (carry capacity).
- Layout: `src/config/district1.json` (single source of truth for code AND Blender). Economy: `src/config/empire.ts`.

## Run changes
- Track minimal (Coin Run simplicity): clean pretty track (conveyor), nice background, ingredients, needed stations and
  hazards. No kitchen counters/furniture/bottles/decor. Keep food models, the huge growing tower, its sway/bend.
- Camera centred (no side offset). Track and near hazards readable. Runs ≈ 25–45 s; the FIRST run shorter (~15 s).
- Remove complex recipe UI/toasts and anything that distracts. Don't delete working systems without checking deps.
- Finish short (≤ ~2.5 s): top bun, burger → boxes, "+N Burgers", boxes leave for the warehouse; results: Next Run / My Empire.
- First run on a clean save leads naturally into the empire.

## First 60 s target (clean save)
0–3 s on the track with control (no main menu, no popups) · 3–15 collect, tower grows · 15–25 finish, products ·
25–35 empire, first restock · 35–45 first sales, money · 45–60 first purchase/upgrade + a clear next goal.
Teach by doing: "Drag to Move", "Collect Food", "Stock Your Shop", "Earn Money", "Upgrade Your Business"
(short hints, animated hand, arrows).

## Tech
Three.js 0.187, Vite, strict TS, no new deps. Keep DPR, resolution, model/texture/shadow quality. Keep the FPS readout.
No SDK/ads. No publishing. Mobile + desktop, portrait + landscape. No light flicker, no hitches in the first seconds,
fast run↔empire switching (cache + warm). Dev hooks on window.__game.
