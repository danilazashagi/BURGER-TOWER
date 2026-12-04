# Project State

_Updated: 2026-12-04_

## Status
- **v0.2 "full game" build is implemented** on branch `prototype` (user request 2026-12-03). It is waiting for the user's review and playtest; it is not published.
- v0.2 includes:
  - Blender-made GLB food, box and empire models
  - game-feel pass
  - CC0 file audio
  - 20 ingredients, 12 recipes, 11 stations, 9 obstacles
  - 100 levels in 5 kitchens, plus Endless
  - 5 upgrades, the 3D Restaurant Empire (7 businesses)
  - passive and offline income
  - economy balance pass, UI/UX overhaul
  - performance pass and QA bug fixes
- Specs: GAME_DESIGN (content, economy), ARCHITECTURE (code, perf numbers), ART_DIRECTION (art, assets, licenses), AUDIO_LICENSES.
- `main` holds only the initial commit.

## Approved decisions
- 2026-12-03: v0.1 approved as the base. L1–5 layouts and v0.1 bot payouts (475/716/676/441/1129) are locked; the sim checks them.
- 2026-12-03: v0.2 scope requested by the user (all 12 sections of the brief).
- Consequences accepted by the lead (see GAME_DESIGN "Changes to approved v0.1 behaviour"):
  - the kiosk becomes the Burger Stand business
  - 100 levels plus endless replace the v0.1 loop
  - kitchen payout multiplier
  - Burger Value max raised to 25
- CrazyGames SDK and ads are **not** connected; they wait for an explicit request.
- No publishing without the user's approval. Commit to `prototype` only.

## Needs the user's decision
- **Food texture resolution:** the shared food atlas now holds 33 variants. Tiles went from 512 to 341 px, which is not visible at gameplay distance. A second atlas would restore 512 px at about +20 MB GPU.
- **Optional perf ideas that would cost visual quality:** not applied; listed by the performance pass.
  - Shadow-pass LOD for stack layers.
  - Food texture 2048 → 1024 or KTX2.
  - Pixel-ratio tiers for weak devices.

## Tests actually run (2026-12-03/04, headless Chromium + SwiftShader)
- `npm run build` passes. `npm test` (meta: save, economy, empire, passive) passes 37/37.
- Sims, all 110 levels × bot/idle/reckless:
  - 330 runs, 0 exceptions.
  - Run lengths 30–48 s.
  - The level validator is clean.
  - L1–5 bot payouts match v0.1 exactly.
  - Measured with the same method, v0.1 and v0.2 also give identical idle payouts on L1–5 (280/191/401/220/48).
- Campaign sim of 110 runs, after the balance pass:
  - Cumulative money: $15k at run 10, $346k at run 50, $2.87M at run 100.
  - Every business is bought by run 82.
  - Active income beats passive by at least 10× per minute.
- QA regression at 1280×720, 375×812 and 812×375:
  - controls (mouse, touch, keys), pause/visibility, finish/results, resize
  - hazard timing sweeps, all upgrades and business stages via the UI
  - offline claim (20%, 4 h cap, no double claim, clock rollback, two tabs)
  - v1 migration, corrupted/missing storage, rapid clicks
  - cross-origin iframe, no external requests in the prod build
- Perf probe (`tools/perf.mjs`): CPU-submit 1.4–2.5 ms/frame, ≤ 154 draw calls. No shader compiles mid-run. Geometry stays flat over 40 level loads (details in ARCHITECTURE).
- Visual review by screenshots: desktop 1280×720 and mobile 375×812 (emulated), all kitchens, Empire, all UI screens, and the tall-tower case (220 layers).

## Not tested yet
- Real devices: FPS, control feel, touch, iOS Safari, Firefox.
- Audio by ear.
- The real CrazyGames QA tool.
- Throttled-network load: Slow 4G is about 15 s to interactive in the emulator.
- Real-time camera feel while the tower grows past about 20 units.

## Known issues / tech debt
- Some station signs and tips still use emoji. HUD pills and recipe chips look small at 1920×1080. Upgrade pips are thin.
- At Empire stage 4, the Franchise tag overlaps the title.
- Fast Food stage 2→3 growth is subtle. A few world signs are barely readable on phones.
- Careless (idle/reckless) payouts on L3–5 can be very low ($40–60); this is the same as v0.1. GAME_DESIGN quotes higher figures.
- Pickups at the 220 cap are still lost (now shown as "MAX!"). 32 of 110 levels hit the cap only with maxed upgrades.
- If a run starts before the icon warm-up finishes, one icon renders on demand (a small spike).
- BBQ smoke position is hard-coded in World. Unused config keys: `hitCooldown`, `baseSpeed`, `startDelay`, `grillCookValueBonus`.
- JS is one 1.09 MB chunk (306 KB gzip); first play downloads about 2 MB. Code-splitting would save about 20 KB gzip.

## Next stage: proposed (needs approval)
1. User playtest on PC and phone, then tune control feel, camera and FPS.
2. Fix the visual polish items above.
3. Stars per level, daily level, skins (GAME_DESIGN [P]).
4. CrazyGames SDK v3 + ads, on request. Then a QA pass with the CrazyGames QA tool before any submission.

## Recent changes
- `04b7782` v0.1 → `9a5e3aa` studio setup.
- v0.2 work on `prototype`, in this order: design spec, audio, game feel, models, content, meta, balance, empire models, ingredients, UI, Empire scene, kitchens, then the performance pass (`bbf64be`) and QA fixes.
