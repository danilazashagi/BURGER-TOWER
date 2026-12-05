# Project State

_Updated: 2026-12-05_

## Status
- **v0.2 "full game" build is implemented** on branch `prototype` (user request 2026-12-03). It is waiting for the user's review and playtest; it is not published.
- v0.2 includes:
  - Blender-made GLB food and empire models
  - game-feel pass
  - CC0 file audio
  - 19 ingredients, 12 recipes, 10 stations, 9 obstacles (BBQ sauce + smoker removed 2026-12-05)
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
- 2026-12-04 "Gameplay & Empire Improvements" (user request), implemented:
  - **Speed +20%** (`speedScale`/`zScale` 1.2): on-screen speed up, seconds (reaction gaps, run length, telegraphs) unchanged.
  - **Press side-only:** flush to one belt edge, never past the centre by > 0.2 u, ≥ 3.4 u free (validator rule).
  - **Spatula = barrier arm** (Blender model, hinged on one side, slam with impact, never full width).
  - **Blender upgrade of secondary models:** `hazards.glb`, `stations.glb` (stations, gates, arches, dividers), `decor_<kitchen>.glb` ×5 (conveyor, counters, decor). Calls unchanged; procedural fallback kept.
  - Burger Town (variant B) was replaced on 2026-12-05 by Burger Plaza (below).
- 2026-12-05 **Tall tower experiment** (user request, NOT approved, waits for the user's playtest). Switch: `?tower=tall|classic` or Settings/Pause "Tall tower (experimental)" (saved, reloads; default tall). Classic = the a335960 look. Tall: drawn tower up to 12.5 u (2.24×, shown cap 110), run camera rises with a 3/4 side offset above 6.12 u, open-top stations/gates/finish pillars (side units only, `StationsOpen.ts`), hazards follow the drawn top, finish crane tilt-up + "N LAYERS!" readout + scale shot + tearing tape (finish ≤ 5.3 s). Gameplay identical (sim parity both modes). Spec: GAME_DESIGN "Tall tower experiment [P]".
- 2026-12-05 **Camera presets, centred** (user request + user feedback the same day, NOT approved, waits for the playtest; tall mode only). `?cam=a|b|c|legacy` or Settings/Pause "Camera (experimental)" (saved, reloads; default A; Old = the previous tall camera). All params in `src/config/camera.ts`. No side offset, no yaw; the plate low in the frame; taller towers raise the pitch and pull back (capped). A "Centered balanced" (desktop 32→50°, distance 11 u), B "Centered + forward look" (look 12–13 u ahead, plate lower), C "Centered + adaptive zoom" (pull-back 12 u + level-speed term, ≤ 13.5 u). The earlier 3/4 offset presets were replaced. Finish: presets replace the crane with a whole-burger shot. Plaza camera: exact spring step. Spec: GAME_DESIGN "Camera presets [P]".
- 2026-12-05 **Burger Plaza = Empire v2** (user-approved concept; implemented, waits for the playtest). 6 walled zones on water (open L5/21/41/61/81/101), 36 businesses (16 big + 20 mini; the 7 old ones unchanged), Hero-Mart-style pads (own design) with 3D coins, smooth countdown and saved deposits, build bounce + confetti, zone opening moment (gate wall sinks, tiles flip, "NEW ZONE!" banner). Business Income unlocks at 3 big businesses owned. Save v4 (lossless from v3/v2/v1). Models `plaza.glb`, `mini.glb`, `biz_1..6.glb` (lazy; procedural placeholder of the same layout until they arrive). Spec: GAME_DESIGN "Burger Plaza".
- 2026-12-05 **Polish, game-programmer part** (user requests, implemented, waits for the playtest):
  - **BBQ Smoker removed → Ketchup** (user decision): every BBQ slot is the Ketchup station (+12%/pass, 3-pass cap); BBQ sauce ingredient gone; BBQ Smokehouse needs ketchup (bonus/unlock unchanged); L61 teaches a ketchup line. Sim 110 levels: bot total +0.16%, idle +0.63%; Factory bot avg +1.3% (6551 → 6638), Future +0.1%, Endless −1.1%, L1–60 identical, L1–5 reference unchanged.
  - **Plaza people removed:** no queue customers, no staff (GLB `_staff_` / `_customer_` nodes dropped at load, placeholders without figures, `Crowd` deleted). Income ticks keep the coin sparkle per business.
  - **FPS readout** under the pause button / plaza strip (`DEBUG_UI.fps` in `src/config/debugUi.ts`, default on; `?fps=0`). Turn off for release.
  - **Bellhop player integrated** (`town/Player.ts`): used at its authored 1.70 m; idle / walk / run blend (≈ 0.2 s) with one shared stride phase, cheer one-shot on purchase.
- 2026-12-05 **Hitch / flicker pass** (lead's polish brief §5, implemented, not checked on real devices): no shader links or sync icon readbacks after the loader hides, finish.glb compiles async, dead `empire.glb` load removed, the run sun keeps a fixed direction and depth range with texel snapping (the shadow flicker on landings), the plaza is built, compiled and warmed in idle time on ready/results so opening it is ≈ 5 ms. Numbers: ARCHITECTURE "Performance practices".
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
- 2026-12-04: speed +20%, side press, barrier spatula, model upgrade and Burger Town variant B (no coins in hands, map-only buying, deposits kept, free districts, no extras) requested/approved by the user.
  - Consequence of the side press + spatula: bot payout +4% (110-level sim), idle +0.9%. New L1–5 bot reference 451/702/601/662/1353 (`tools/sim.mjs`). Not re-balanced; needs the user's OK.
- CrazyGames SDK and ads are **not** connected; they wait for an explicit request.
- No publishing without the user's approval. Commit to `prototype` only.

## Needs the user's decision
- **Run sun fixed** (hitch/flicker pass): direction (8, 25, 10), the old look at a ~3 u tower; on tall towers the old sun rose to ≈ 65° elevation, so tall-tower shadows now fall a bit longer. Eye check in the playtest.
- Station/gate icon boards on a 375-wide phone are readable but small at the default camera distance.
- **Camera preset A / B / C / Old** after the playtest. Centred, the drawn tower hides the belt straight behind it in the own lane: ≈ 12 u desktop / 8–10 u portrait at the plateau (C at L100 speed 9.25 / 7.5 u); a low hazard ≤ ≈ 12 u ahead in the own lane is hidden (`screenshots/cam_hazard_ahead.png`: a spoiled item 10 u ahead behind the tower). Neighbour lanes are never hidden.
- Tall tower experiment: keep / tune / revert after the playtest. Finish frame draws +8…+15 calls vs classic at L86/L100 (more ingredient variants visible; frame time unchanged, tris within budget). Desktop camera follow 1.4 needs a real-time feel check.
- Accept the +4% bot payout drift from the press/spatula change, or compensate.
- Stand stage 2+ waits for L5 (zone 1 opens at L5).
- **Burger Plaza perf, portrait still over the old town budget in triangles** (worst case: every business at max stage, between zones 1 and 2; shadow-only box proxies + the view-fitted shadow frustum applied 2026-12-05 with no visible change): desktop 86 → 70 / 98 calls and 332k → 261k / 263k tris (within budget); portrait 79 → 70 / 81 calls and 300k → 235k / 185k tris. The portrait main pass alone is 140k (business stages at max); the shadow pass is 95k. Further cuts would change visuals (business LOD, lighter TA models, fewer shadow casters on portrait) and need approval.
- **Lead decisions taken during the density pass, to confirm:**
  - The stability rule "no shrink while collecting": the drawn tower only drops on a real loss; residual dips under one layer (≤ 0.26 u) are allowed.
  - Flyers land in arrival order.
  - The per-level growth curve (`reachAt` 0.86).
- **Hungry Hands / claw readability without floor zones:** the white gloves read weakly against light counters on phones; the claw's shadow is faint. Fixing this means model or material changes (no floor marks); needs the playtest and approval.
- **Plaza run speed vs run cadence:** the controller runs at 7 m/s; the bellhop run clip covers 4.61 m/s, so the run plays at 1.52× (≈ 6.5 steps/s, no sliding but a sprinter's cadence). Options: plaza speed ≈ 5–5.5 m/s, or a longer-stride run clip (TA). Not changed (feel/mechanic).
- **220-layer gameplay cap** kept. Raising it would change the economy.
- **Food texture resolution:** atlas tiles are 341 px (33 variants); a second atlas would restore 512 px at about +20 MB GPU.
- **Optional perf ideas that would cost visual quality** (not applied):
  - shadow-pass LOD for stack layers
  - food texture 2048 → 1024 or KTX2
  - pixel-ratio tiers for weak devices

## Tests actually run (2026-12-04, headless Chromium + SwiftShader; FPS not valid)
- `npm run build` passes; `npm test` passes 43/43.
- Speed/press/spatula: validator 0 warnings on 110 levels; 330 sim runs, 0 exceptions; run seconds ±0.1%.
- Model GLBs (probe A/B vs kit): draw calls equal; hazards +0.1–0.7% tris, stations +3–4k tris, decor within budget; no new shader programs mid-run.
- Burger Plaza (2026-12-05, headless SwiftShader; FPS not valid):
  - `npm run build` passes; `npm test` 44/44 (v3 → v4 migration, BI by big count).
  - `debugTownCheck` 13/13 with the procedural placeholder and with the GLBs: credit-once, partial deposit, step off / Play / hide mid-drain, tab lock, mini pad, closed-zone pad.
  - Walk probe: closed gates stop the player (zone 2 at z −23.6, zone 3 gate x 31.6, zone 5 gate z −73.6); open zones and bridges pass.
  - `debugCampaign(300)`: all 124 stages bought by run 248 (≈ 4.55 h + walking); longest gap between business buys 9.9 min.
  - Screenshots at 1280×720 and 375×812 (zone 1 start, mid-payment, build, zone opening, late game) in the lead's scratchpad `empire2/prog2/`.
  - Shadow proxies + shadow fit: pixel A/B against the old casters and the old fit (`__game.debugTownShadowAB`), 5 spots × 2 sizes: mean difference 0.06–0.59 / 255, only shadow-edge texels (the new fit has slightly denser texels). Build, tests 44/44 and `debugTownCheck` 13/13 re-run; mid-payment and late shots re-taken with the GLB icons and the sliding plate.
- Earlier finish tests (credit-once 22/22, `debugFinishCheck` 30/30) are from before this task and were not re-run.
- **A full QA pass of this task was postponed by the user.**
- Camera presets, centred (2026-12-05, headless SwiftShader): build OK, tests 44/44. `__game.debugCam` L21 at 1280×720 / 375×812, debugStack 10–1000 (drawn up to 12.2 u), plate x −2.85/0/2.85: own-lane hidden strip A 12.25 / 9.75 u (desktop / portrait at 220), B 10.75 / 8, C 12.5 / 9.75 (L100: 9.25 / 7.5); neighbour lanes (|dx| ≥ 2.4) 0 u everywhere; plate 0.80 / 0.67 (A), 0.85 / 0.75 (B), 0.79 / 0.68 (C) from the top; plate x 0.43–0.57; top crop 0%; far belt 24.3 u 3/3 in frame; yaw 0; distance ≤ 11.1 (A, B) / 13.4 u (C, L100). `debugCamTrace` 40 s bot run L40 with growth + forced knife: max per frame pitch ≤ 0.34°, yaw ≤ 0.01°, eye height ≤ 0.23 u (Old 0.34° / 0.5° / 0.31 u). Finish whole-burger check 10/50/110/220: all samples in frame, all presets, both sizes. Sim payouts L3/5/21/45/63/86 bot+idle + L40 maxed identical (tall C vs before). Sheets `screenshots/cam_compare_{desktop,mobile}.png`, `cam_hazard_ahead.png` (local, gitignored). Not tested: real devices, real-time feel.
- Tall tower (2026-12-05): build OK, tests 43/43; 220-run sim identical in tall/classic ($762,252, L1–5 ref OK); `debugFinishCheck` 10/50/220 pass both modes at 1280×720 and 375×812; framing probe k = 10–1000 both sizes (tall 220: top 42.5% desktop / 50.5% portrait; belt hidden ≤ 14 u any lane); perf: run calls ≤ classic, finish +8…+15, tris run ≤ 0.48M / finish ≤ 0.41M. Sheets `screenshots/tall_vs_classic_{desktop,mobile}.png`. Not tested: real devices, real-time feel, audio.

- GP polish (2026-12-05, headless SwiftShader; FPS not valid): build + tests 44/44 on a snapshot of exactly the committed files; validator 0 warnings / 110 levels; `tools/sim.mjs` 220 runs, 0 exceptions, L1–5 reference OK (before/after table above). Plaza at L30 with every business at max (1280×720, 375×812): 0 people nodes in the scene, screenshots clean. FPS readout: updates in run + plaza, below the pause button (y 72 vs pause bottom 62) and the zone strip (bottom 67), `?fps=0` hides it. Player probe (`debugTownMove`, 60 Hz steps): blend weights correct at 0.5–7 m/s (walk ≤ 1.6, 50/50 at 2.1, run ≥ 2.6); planted-toe drift ≈ 0 at walk and ≈ 1% at run after the TA's clip fix 5cf44e8 (run 6.8 m/s, ×1.03 at the plaza's 7 m/s), cheer fades in/out over 0.2 s; per-frame bone deltas in transitions never exceed the clips' own motion (collision speed spikes clamped). Not tested: real devices, real-time feel, real FPS.
- Hitch pass (2026-12-05, headless SwiftShader 320×180, CPU side; FPS not valid): build OK, tests 44/44; cold start, cold start + immediate run, plaza open at 1 s / 20 s + re-open + 10× switching, maxed L100 bot run with a 220 burst (0 programs mid-run), base ba08171 vs after. Not tested: real GPUs/devices, real-time feel, the sun look by eye.

## Not tested yet
- Full QA regression of this task (postponed by the user): all hazards/stations with the new models in every kitchen, the plaza on many devices.
- Burger Plaza on real devices: walking and pad feel, the countdown and coin sound by ear, the zone moment in real time (the DOM banner runs on wall-clock time and was only seen half faded in stepped shots).
- Real devices: FPS, control feel, touch, iOS Safari, Firefox.
- Audio by ear (incl. the new finish sounds).
- The real CrazyGames QA tool; throttled network.
- Real-time feel of the tower plateau and of the finish. Foot sliding was judged from stills only.
- Exact people-vs-rope intersections (screenshot resolution only).
- Mobile natural/10/220 finishes for L21 and L61.

## Known issues / tech debt
- Decor GLB is not used on the first level of a session if it is in a non-Classic kitchen (loads lazily; the next build swaps it).
- Plaza: passive income credited while standing on a pad is not drained until you step off and back. `?procedural` disables the plaza GLBs and the station GLB.
- Plaza business icons are rendered from the GLBs in idle slices after the models apply; until an icon is ready the badge shows the generic plaza icon. On a phone this is ≈ 36 small offscreen renders right after the models arrive (normally during the results screen).
- The 3D pay coins can still briefly cross a neighbour in the queue. The desktop serve frame shows a lot of back wall above the queue (acceptable).
- At 812×375 the "NEW KITCHEN" popup's button is cut off when many unlocks are listed.
- Some station signs and tips still use emoji. HUD pills look small at 1920×1080. 
- Careless (idle) payouts on L3–5 can be very low; this is the same as v0.1.
- 32 of 110 levels hit the 220 cap only with maxed upgrades (items are absorbed and credited).
- If a run starts before the icon warm-up finishes, one icon renders on demand (a small spike).
- Unused config keys: `hitCooldown`, `baseSpeed`, `startDelay`, `grillCookValueBonus`.
- JS is one 1.29 MB chunk (373 KB gzip).
- Run sun direction is now fixed at (8, 25, 10) (= the old sun at a 3 u drawn height; it used to rise to ≈ 65° elevation on tall towers): a small look change, check by eye.
- A tip icon that is not cached yet when its toast shows still renders synchronously (a 10–60 ms frame in SwiftShader); normally the level's tip icons are warmed before the run starts.
- The first plaza frame still costs the GPU one full draw of every plaza buffer (≈ 0.6 s compositor wait in SwiftShader; real GPUs unmeasured).

## Next stage: proposed (needs approval)
1. User playtest on PC and phone: control feel, camera, finish, FPS.
2. Hazard readability (hands, claw) via models or materials, if the playtest confirms it.
3. Visual polish items above; stars per level, daily level, skins (GAME_DESIGN [P]).
4. CrazyGames SDK v3 + ads, on request, then a QA pass with the CrazyGames QA tool before any submission.

## Recent changes
- 2026-12-04:
  - speed +20%, side press, barrier spatula, hazards/stations/decor GLBs, Burger Town (this commit)
  - finish fixes: first-run models, portrait camera, pay coins, toasts hidden at the finish
  - before them: `0b6ae4d` finish runtime, hazard and HUD cleanup; `884ded2` people.glb; `186a1ed` finish.glb; `1384409` finish audio; `d6caa4b` density pass; `0988161` stack QA fixes; visual stack `085f713`, `cf56fa5`
- `04b7782` v0.1 → `9a5e3aa` studio setup, then the v0.2 stages on `prototype`.
