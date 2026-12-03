# Art Direction

v0.1 visuals are **approved** as the base (2026-12-03). Don't reduce quality without approval.

## Style [I][A]
- Bright, saturated, stylized 3D hypercasual. Appetizing, readable food; clean and friendly, not photoreal.
- Visuals are original and code-generated: food, plate and burger box are built in Blender from Python scripts (`art/blender/`), everything else is procedural three.js geometry with canvas textures. Audio is CC0 files from free libraries (`docs/AUDIO_LICENSES.md`); nothing is synthesized.
- Readability first: every ingredient, station, gate and hazard must be identifiable at a glance from the gameplay camera on a phone.

## Food [I] (v0.2 Blender pass)
- Chunky, soft, voluminous shapes with organic wobble; detail lives in a baked texture atlas (color + roughness + normal): sesame seeds (geometry), lumpy ground meat, grill marks with caramel halo, charred cracks, cheese holes/sheen, ruffled lettuce with veins, tomato gel and seeds, bacon fat streaks, crinkle-cut pickles with seed rings, glossy ketchup.
- Clear state reads: raw patty is pink, cooked is brown with grill marks, burnt is near-black with ash cracks. Melted cheese drapes over the patty edge with teardrop drips (follows the patty silhouette). Sauce is a glossy red puddle with drips. Spoiled is a green-grey moldy lump.
- Gloss vs matte comes from the roughness map (one material for all food). Baked AO darkens *and* saturates crevices (no grey dirt).
- Model contract: each model sits on y=0 and its top equals the configured layer height (checked by the build). Bottoms may dip ≤ 0.006 below 0 so layers never show gaps; only cheese corners, melt/sauce drips and lettuce edges hang lower.
- Budgets: 900–1500 tris per layer variant, bun top ≈ 1800 (seeds), plate ≈ 3.9k. Atlas: color 2048² (512² tile per variant), normal + roughness 1024²; box 1024². Runtime: `food.glb` ≈ 855 KB, `box.glb` ≈ 75 KB.

## Art pipeline [I]
- Run: `/opt/bpyenv/bin/python art/blender/build_food.py` (≈ 10 min on CPU). Iterate with `--fast --only bacon,pickle` (quarter-res bake + Cycles contact sheet `art/build/preview_food.png`, nothing exported). Needs Blender ≥ 5 as a Python module (`pip install bpy`) and `npm install`.
- Per variant: dense high mesh (lathes/sheets + noise displacement) and a matching low mesh → collapse-decimate to budget → smart UV (downward islands shrunk) → Cycles bake high→low (color, roughness, tangent normal, AO, hit mask; misses are filled) → tile in the shared atlas. Then plate (vertex colors) and box (badge rendered from our own burger models + Inter font text).
- Output: `public/models/food.glb` (13 variants + plate), `public/models/box.glb`; glTF export with WebP textures, then `art/optimize.mjs` (gltf-transform meshopt + quantization). Sources: `art/blender/` scripts (the real source), `art/source/food.blend` (runtime meshes), `art/source/textures/`, `art/source/food_report.json` (tris/bounds per variant).
- New ingredient: add a builder + shader in `art/blender/bt/food.py`, append to `FOODS` (name = `Variant`), add the variant in `src/config/ingredients.ts`; the atlas grid grows automatically.

## World [I]
- Warm kitchen: light tiled floor and walls, a central conveyor belt with rails, counters, appliances, shelves, lamps, pipes. Decor stays outside the track, and overhead decor stays out of the camera path.
- Stations are colored and labeled (signs with icon + word). Gates are green (good) or red (bad) with big text. Hazards have hazard stripes and strong silhouettes.
- Finish: arch, burger box, a kiosk that grows by tier.

## Lighting & rendering [I]
NeutralToneMapping, RoomEnvironment reflections, hemisphere light plus a warm directional sun with a shadow following the player. Food uses one textured atlas material (roughness map gives gloss on bun glaze, cheese, sauce, gel); the procedural v0.1 vertex-color models remain only as a load-failure fallback. Camera high and pitched down; it rises and pulls back as the tower grows.

## Feel / VFX [I]
Fly-in arcs, squash on landing, tower sway from steering, sparkles/puffs/steam, falling debris, combo popups, coin fly, screen-space floating texts.

## UI [I]
- English, bold rounded font, bright pills/cards. Ingredient icons are rendered from the actual 3D models; station signs and upgrade cards use emoji + label.
- Minimal HUD (money, level, progress, value, recipes). Results are docked right on wide landscape screens.
- Mobile portrait is supported with compact chips.

## Audio [I]
CC0 SFX (76 files, 2–4 variations for frequent events) and 4 music loops in `public/audio/`, licenses in `docs/AUDIO_LICENSES.md`. Mix lives in `manifest.json`:
- Each file is trimmed (`gainsDb`) to ≈ −14 LKFS (max 100 ms, K-weighted, measured with ffmpeg/numpy); `volume` sets the event level on top.
- Hierarchy (effective): big moments (complete, build, unlock, press, slice, hit) −16…−17 · gates/recipe/stations −18…−20 · collect plop −20, ingredient layer −22, land −24, coin −22 · UI −21…−23 · music ≈ −25.6 LUFS integrated (track volume 0.55), ducked −5 dB under complete/build/unlock/offline_claim.
- Pickup is a generic plop (pitch +0.5 st per combo step, max +5 st) layered with an ingredient-specific foley sound.

## Asset policy
Only self-made assets or ones with a verified commercial license. Record every imported asset with its source and license in this file.
- 3D food/plate/box models and textures: self-made, generated by `art/blender/` (no downloaded models or textures).
- Box badge text: rendered with the system font Inter Black (SIL Open Font License 1.1, commercial use allowed; only rasterized text is shipped, no font file).
