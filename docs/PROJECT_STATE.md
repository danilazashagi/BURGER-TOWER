# Project State

_Updated: 2026-12-04_

## Status
- **v0.2 "full game" build is implemented** on branch `prototype` (user request 2026-12-03). It is waiting for the user's review and playtest; it is not published.
- v0.2 includes:
  - Blender-made GLB food and empire models
  - game-feel pass
  - CC0 file audio
  - 20 ingredients, 12 recipes, 11 stations, 9 obstacles
  - 100 levels in 5 kitchens, plus Endless
  - 5 upgrades, the 3D Restaurant Empire (7 businesses)
  - passive and offline income
  - economy balance pass, UI/UX overhaul
  - performance pass and QA bug fixes
- 2026-12-04, all on user request and implemented:
  - **Visual stack & camera.** The drawn tower plateaus whatever the real count; the camera is bounded. Spec: GAME_DESIGN "Visual stack & camera".
  - **Density pass.**
    - Track pickups −30% on every level (`pickupDensity` 0.7).
    - Visual max height −10% (5.58 u), reached in the last 15–20% of a good run (adaptive per-level curve).
    - The "MAX!" text is gone. At the 220 cap, items are absorbed with full FX and sound, and their value counts.
    - The payout is compensated (`densityPayoutComp` 1.29).
  - **Level finish = order pickup.**
    - The belt ends at a themed pickup counter, one per kitchen (`finish.glb`).
    - A uniformed worker and 8 animated customers (`people.glb`), both made in Blender.
    - The top bun drops, the burger splits into portions, customers receive, cheer and pay, and coins fly to the HUD.
    - Customers served: 1–8 by size and quality. Lasts 3.6–4.8 s; skippable with no loss.
    - The finish kiosk and box are removed; the Empire stays separate.
  - **Hazards:** every floor indicator under obstacles is removed. Collisions and timings are unchanged.
  - **HUD:** the top-left recipe chips are removed. Recipes still score, and a toast still announces them.
- Specs: GAME_DESIGN (content, economy, finish), ARCHITECTURE (code, perf numbers), ART_DIRECTION (art, assets, licenses), AUDIO_LICENSES.
- `main` holds only the initial commit.

## Approved decisions
- 2026-12-03: v0.1 approved as the base. L1–5 layouts are locked.
- 2026-12-03: v0.2 scope requested by the user (all 12 sections of the brief).
- Consequences accepted by the lead (see GAME_DESIGN "Changes to approved v0.1 behaviour"):
  - the kiosk becomes the Burger Stand business
  - 100 levels plus endless replace the v0.1 loop
  - kitchen payout multiplier
  - Burger Value max raised to 25
- 2026-12-04: visual stack requested by the user.
- 2026-12-04 density pass. The user chose:
  - −10% on the visual height (not the 220 cap)
  - compensate the economy
  - apply the density cut everywhere, L1–5 included

  Result: the L1–5 bot reference is now 451/698/588/526/1115 (was 475/716/676/441/1129); the 110-level bot total is +0.0%.
- 2026-12-04: finish rework, hazard indicator removal and HUD chip removal, requested by the user. The user does not want a video of the finish.
- CrazyGames SDK and ads are **not** connected; they wait for an explicit request.
- No publishing without the user's approval. Commit to `prototype` only.

## Needs the user's decision
- **Lead decisions taken during the density pass, to confirm:**
  - The stability rule "no shrink while collecting": the drawn tower only drops on a real loss; residual dips under one layer (≤ 0.26 u) are allowed.
  - Flyers land in arrival order.
  - The per-level growth curve (`reachAt` 0.86).
- **Hungry Hands / claw readability without floor zones:** the white gloves read weakly against light counters on phones; the claw's shadow is faint. Fixing this means model or material changes (no floor marks); needs the playtest and approval.
- **220-layer gameplay cap** kept. Raising it would change the economy.
- **Food texture resolution:** atlas tiles are 341 px (33 variants); a second atlas would restore 512 px at about +20 MB GPU.
- **Optional perf ideas that would cost visual quality** (not applied):
  - shadow-pass LOD for stack layers
  - food texture 2048 → 1024 or KTX2
  - pixel-ratio tiers for weak devices

## Tests actually run (2026-12-04, headless Chromium + SwiftShader; FPS not valid)
- `npm run build` passes; `npm test` passes 37/37.
- Sims:
  - 220 runs (110 levels × bot/idle): 0 exceptions, L1–5 reference OK, payouts identical before and after the finish fixes.
  - Earlier today, the 330-run sim showed 0 payout diffs from the finish rework.
  - Campaign cumulative money: 14.0k / 101k / 353k / 3.11M at runs 10/30/50/100.
- Finish (QA, real bot play into the line, all 5 kitchens):
  - Sizes natural/10/50/220 on desktop. Mobile 375×812: L1, L41 and L81 at all sizes, all kitchens at 50.
  - 10 layers → 2–3 customers, ~50 → 6–7, 83+ → 8. Length 4.03–4.78 s. No console errors.
  - Queue, plate, portions and coins reset on the next level, on replay, on restart and after the Empire. No stuck customers.
- Credit-once:
  - 22/22 real-input cases: taps at 0.15/0.6/2.0/3.4 s, rapid clicks, Space, Enter, tab hidden with coins in flight, pause.
  - `debugFinishCheck` 10/50/220: 30/30 on desktop and 30/30 on mobile, with passive income stubbed (otherwise passive income adds $1 during the check).
- First run of a session now ends at the real counter and people: Play at once, the models swap in while the counter is 243 u ahead.
- Hazards: all 9 checked approaching on desktop and mobile. No floor marks; hits unchanged.
- HUD: no recipe chips in 5 kitchens at 1280×720, 375×812 and 812×375. The results "Recipes" row is kept.
- Perf probe:
  - Runs: 1.2–1.5 ms/frame CPU-submit, ≤ 144 calls.
  - Finish: 1.4–1.8 ms, ≤ 97 calls, ≤ 285k tris. No shader compiles mid-finish.
  - Geometry and heap stay flat over 40 loads.
- Screenshot sheets: `screenshots/pickup_zone_desktop.png`, `pickup_zone_mobile.png` (gitignored).

## Not tested yet
- Real devices: FPS, control feel, touch, iOS Safari, Firefox.
- Audio by ear (incl. the new finish sounds).
- The real CrazyGames QA tool; throttled network.
- Real-time feel of the tower plateau and of the finish. Foot sliding was judged from stills only.
- Exact people-vs-rope intersections (screenshot resolution only).
- Mobile natural/10/220 finishes for L21 and L61.

## Known issues / tech debt
- The 3D pay coins can still briefly cross a neighbour in the queue. The desktop serve frame shows a lot of back wall above the queue (acceptable).
- At 812×375 the "NEW KITCHEN" popup's button is cut off when many unlocks are listed.
- Some station signs and tips still use emoji. HUD pills look small at 1920×1080. At Empire stage 4, the Franchise tag overlaps the title.
- Careless (idle) payouts on L3–5 can be very low; this is the same as v0.1.
- 32 of 110 levels hit the 220 cap only with maxed upgrades (items are absorbed and credited).
- If a run starts before the icon warm-up finishes, one icon renders on demand (a small spike).
- Unused config keys: `hitCooldown`, `baseSpeed`, `startDelay`, `grillCookValueBonus`.
- JS is one 1.14 MB chunk (323 KB gzip).

## Next stage: proposed (needs approval)
1. User playtest on PC and phone: control feel, camera, finish, FPS.
2. Hazard readability (hands, claw) via models or materials, if the playtest confirms it.
3. Visual polish items above; stars per level, daily level, skins (GAME_DESIGN [P]).
4. CrazyGames SDK v3 + ads, on request, then a QA pass with the CrazyGames QA tool before any submission.

## Recent changes
- 2026-12-04:
  - finish fixes: first-run models, portrait camera, pay coins, toasts hidden at the finish
  - before them: `0b6ae4d` finish runtime, hazard and HUD cleanup; `884ded2` people.glb; `186a1ed` finish.glb; `1384409` finish audio; `d6caa4b` density pass; `0988161` stack QA fixes; visual stack `085f713`, `cf56fa5`
- `04b7782` v0.1 → `9a5e3aa` studio setup, then the v0.2 stages on `prototype`.
