# Art Direction

v0.1 visuals are **approved** as the base (2026-12-03). Don't reduce quality without approval.

## Style [I][A]
- Bright, saturated, stylized 3D hypercasual. Appetizing, readable food; clean and friendly, not photoreal.
- Visuals are original and code-generated: food, plate and burger box are built in Blender from Python scripts (`art/blender/`), everything else is procedural three.js geometry with canvas textures. Audio is CC0 files from free libraries (`docs/AUDIO_LICENSES.md`); nothing is synthesized.
- Readability first: every ingredient, station, gate and hazard must be identifiable at a glance from the gameplay camera on a phone.

## Food [I] (v0.2 Blender pass)
- Chunky, soft, voluminous shapes with organic wobble; detail lives in a baked texture atlas (color + roughness + normal): sesame seeds (geometry), lumpy ground meat, grill marks with caramel halo, charred cracks, cheese holes/sheen, ruffled lettuce with veins, tomato gel and seeds, bacon fat streaks, crinkle-cut pickles with seed rings, glossy ketchup.
- Clear state reads: raw patty is pink, cooked is brown with grill marks, burnt is near-black with broken charred fissures and embers. Melted cheese drapes over the patty edge with teardrop drips (follows the patty silhouette). Sauce is a glossy red puddle with drips. Spoiled is a green-grey moldy lump.
- v0.2 set (pass 2), each built to stay distinct at phone distance: battered onion rings (2 golden rings); crispy chicken (wider wavy oval, craggy breading: pale floury raw / golden / dark brown burnt); fried egg (lacy-edged white + glossy yolk dome); swiss (pale butter yellow with real punched holes, vs orange cheddar); jalapeño rings (dark glossy skin, pale pith + seeds, hollow centre); mushroom slices (cap+stem silhouette, sautéed browning, dark rim); BBQ (dark red-brown glossy puddle + drizzle ridges, thicker than ketchup); club bun (middle slice, toasted both faces); wagyu (thicker, white marbling raw, cross-hatch grill + glossy rendered fat + flaky salt cooked, ashy marbling burnt); plant patty (smooth regular disc: dusty rose with green herb flecks raw, lighter brown with herbs + narrow grill lines cooked); brioche buns (taller glossy deep-amber dome, egg-wash, pale oven-spring band, no seeds); charcoal buns (black with white sesame and a slight sheen; crumb face dark grey).
- Gloss vs matte comes from the roughness map (one material for all food). Baked AO darkens *and* saturates crevices (no grey dirt).
- Model contract: each model sits on y=0 and its top equals the configured layer height. Heights are read from the game config (`bt/config.py`: `ingredients.ts` V01 + `content.ts`), and the build fails on a wrong top, a bottom below the per-variant limit (≤ 0.0065 normally; cheese/melt/sauce/BBQ drips, lettuce, bacon, pickle, jalapeño, mushroom may hang lower) or a footprint outside its range (all buns 0.79–0.87 so any skin closes any stack; patties 0.85–1.06; chicken 0.95–1.12).
- Budgets: 900–1500 tris per layer variant (chicken 1350), sesame/charcoal top ≈ 1800, plate ≈ 3.9k. Atlas: fixed color 2048² + normal/roughness 1024² split into a ceil(√n) grid (33 variants → 6×6, 341 px tiles; was 512 with 13), ≈ 34 MB GPU incl. mips; box 1024². Runtime: `food.glb` ≈ 0.9 MB, `box.glb` ≈ 75 KB.

## Art pipeline [I]
- Run: `/opt/bpyenv/bin/python art/blender/build_food.py` (full CPU bake). Iterate with `--fast --only bacon,pickle --cols 4` (half-res bake + Cycles contact sheet `art/build/preview_food.png`, nothing exported); `--fast` alone exports a half-res set (≈ 4 min) for in-game checks. Needs Blender ≥ 5 as a Python module (`pip install bpy`) and `npm install`.
- Per variant: dense high mesh (lathes/sheets + noise displacement) and a matching low mesh → collapse-decimate to budget → smart UV (downward islands shrunk) → Cycles bake high→low (color, roughness, tangent normal, AO, hit mask; misses are filled) → tile in the shared atlas. Then plate (vertex colors) and box (badge rendered from our own burger models + Inter font text).
- Output: `public/models/food.glb` (33 variants + plate); the build also still writes `public/models/box.glb`, which the game no longer loads (2026-12-04: the finish became the pickup counter; delete it after a rebuild or drop the export); glTF export with WebP textures, then `art/optimize.mjs` (gltf-transform meshopt + quantization). Sources: `art/blender/` scripts (the real source), `art/source/food.blend` (runtime meshes), `art/source/textures/`, `art/source/food_report.json` (tris/bounds per variant).
- New ingredient: builder + shader in `art/blender/bt/food2.py` (v0.2+; v0.1 in `food.py`), append to `FOODS2` (name = `Variant`/`ExtVariant`), map its height in `bt/config.py`. The atlas grid grows automatically (tiles shrink). Runtime needs no code: `IngredientRenderer` makes an InstancedMesh for every EXT variant present in `food.glb` and `Icons` renders an icon per mesh.
- Burger box is 9-slice: separate base / wall / rim / lid / badge nodes; `Props.modelBox` keeps base, rim, lid and badge unstretched and stretches only the striped wall when the box is scaled tall.

## World [I] (pass 3: themed kitchens + props)
- Every kitchen keeps the same skeleton: a central conveyor (rollers, side rails, bolts, scrolling belt texture, always light so food reads), counters on both sides with a textured top, decor on the floor beyond x ≈ ±11, wall modules at ±30, signs on the walls. Decor never enters the track or the camera path; overhead lamps hang outside the track.
- Kitchens (palette · signature decor):
  - **Classic**: cream/red tiles, steel, mustard band · fridges, ranges, shelves, menu boards, cone pendants.
  - **Diner**: black-white checker, teal + cherry red, chrome, formica tops · booths, stools, jukeboxes, shake machines, neon DINER/OPEN/SHAKES.
  - **Premium**: walnut panels, black-gold marble, herringbone floor, brass, warm dim sky · wine racks, plants, dining tables, floor lamps, cloches, brass pendants.
  - **Factory**: diamond plate, steel grey, yellow/black safety, red/blue pipes · robot arms, tanks, crates, barrels, gauges, cage lamps, overhead pipe runs.
  - **Future**: glossy navy panels, white shells, cyan/magenta neon grid · server towers, holo pillars/screens (normal blend), helper bots, drones, ring lamps.
- Each kitchen tints the hemisphere/sun light and fog; Classic keeps the v0.1 values.
- Stations: telescopic arches (fixed striped sleeves; header + sign + chrome poles rise with the lift, nothing stretches), header color per station, sign board with icon + word + effect line. Ketchup and BBQ carry their sign on the machine itself.
- Gates: green/red frames with bulb rows and a force-field panel (gradient + scan lines), big sign.
- Hazards: hazard stripes and red danger language on the models (warning plates on posts, striped housings); the laser uses magenta/purple, never red or green. No floor indicators (2026-12-04): no rings, glows, zones, arcs, crosshairs, rail decals, floor plates or fake shadow planes; a hazard reads through its model, animation and real sun shadow. Telegraphs on the model stay (dotted beam, pilot flames, hands wiggle).
- Passed overhead structures hide once they have retracted well above the camera (no poles across the screen).
- Finish: checkered arch with a FINISH banner; the belt then ends at the kitchen's pickup counter (Finish counters below). No box, no kiosk on the run (2026-12-04).

## Props pipeline [I] (procedural, no imported assets)
- `kit.ts`: merged vertex-colored parts with per-vertex roughness/metalness (one shared `kit` material + one unlit `kitGlow`), baked vertical AO gradient. Presets: paint, gloss, matte, rubber, steel, chrome, brass, wood, glass.
- `propKit.ts`: geometry cache, canvas sign textures (station / warn / gate styles, redrawn after the UI font loads), telescopic `arch()`.
- `PropsCore.ts` (v0.1 stations, gates, hazards, dividers, finish) and `PropsKitchen.ts` (v0.2 stations and hazards) keep the `PropHandles` contract.
- `EnvKitchens.ts` (per-kitchen art: palette, decor builders, signs, layout) + `Environment.ts` (runtime): one InstancedMesh pair per decor set, instances re-laid in a window around the camera (−26…+180), lite LOD sets beyond 80 units, one sign atlas per kitchen, instanced blob shadows. Decor casts no shadows.
- Budget (desktop, perf probe): 72–120 draw calls, 230–345k tris across L8–L100; keep ≤ 150 calls.

## Empire models [I] (`public/models/empire.glb`)
- Style: chunky toy-diorama tiles, bevelled blocks with weighted normals, contact-darkened vertex colors, bright signs; one brand (red/yellow badge) with a tier color each: stand red/yellow, truck teal/orange, fast food red/white, drive-thru yellow/red, premium brick/dark wood/gold, factory steel/yellow, franchise glass/white + brand.
- Build: `/opt/bpyenv/bin/python art/blender/build_empire.py` (≈ 1 min + ≈ 7 min Cycles previews; `--no-preview`, `--only stand --no-export` to iterate). Source `art/blender/bt/empire*.py` (+ Pillow for the atlas), `art/source/empire.blend`, `art/source/empire_report.json` (tris per stage). Optimizer `art/optimize_empire.mjs` (meshopt, float positions so no node carries a dequantization transform). Previews: `art/build/preview_empire_*.png`.
- Materials: `empire` (1024² color atlas × vertex color, 256² roughness/metal map) and `empire_glow` (same atlas as emissive: neon, bulbs, lit windows, fireworks). Atlas = swatch cells + Pillow-drawn signs; fonts Inter Black / DejaVu Serif Bold.
- Node contract (three.js space, +z = camera side):
  - `<id>` for stand, truck, fastFood, driveThru, premiumHouse, factory, franchise; `userData.stageMode = 'replace'`.
  - `<id>_plot`: 6 × 6 tile from y = 0 (ground) to 0.15; business content stands at y = 0.15. Origin at the plot centre.
  - `<id>_s1…sN` (stand 5, others 4) are full replacements: show only the owned stage. Stages share mesh data (`<id>_m<k>` parts), so they cost no extra bytes.
  - In a stage, `*_burger_spin_*` rotates about its local Y (origin on the axis) and `*_bob_*` (airship) may bob. `*_customer_*`, `*_staff_*` and `*_car_*` nodes are instances of the root `prop_*` meshes and can become InstancedMesh.
  - `locked_plot`: fenced dirt tile with a FOR SALE sign (same footprint). Shared props at the origin, feet/wheels on y = 0, facing +z: `prop_customer_a…e`, `prop_staff_chef|cashier|doorman|worker`, `prop_car_red|blue|green|yellow|van|delivery`, `prop_burger_giant|gold`, `prop_airship`.
- Budget (measured): max stage 5.4k (franchise) to 9.4k (premium) tris including plot and figures, all 7 at max ≈ 52k; customer ≈ 360, car ≈ 560, giant burger ≈ 770. GLB ≈ 0.77 MB (atlas 120 KB).
- In game: the Burger Stand appears on the Empire screen only (the run ends at the pickup counter since 2026-12-04). Empire screen: figures and cars are instanced; the district sits on a striped lawn (deeper green than the plot grass) with instanced low-poly pines, round trees, hedges and a back row of small houses. For-sale plots show the fenced lot; locked lots cover its board with the LEVEL sign.

## Finish counters [I] (`public/models/finish.glb`)
- Style: the empire toy-diorama kit (bevelled blocks, weighted normals, contact-darkened vertex colors) at character scale (2.4 u people). Each kitchen is an order-pickup counter, never a building: a lowered hand-off bay where the belt ends (end rollers, coloured guide strips, stop bumper, pass rail, two heat lamps aimed at the hand-off pad) between two wings (top 1.25) with open staff-side shelving facing the camera, a POS, kitchen equipment and two sign pylons (front: ORDER UP / brand word; back: a picture-only menu for the customers).
  - **Classic**: cream tiles, red band, mustard pin stripe, stainless top; red POS, soda fountain, red trays; liner tray pad; cream/peach checker deck with red tiles; red rope queue.
  - **Diner**: cherry gloss with chrome ribs, formica top, cyan neon nose; teal POS, shake machine, pie cloche; chrome/teal plate pad; neon DINER and ORDER UP; black-white checker; teal rope.
  - **Premium**: fluted walnut, black-gold marble top, brass kick and foot rail; banker's lamp, brass cloche, plant; white-marble pad with a brass rim; serif BURGERS; walnut deck, red carpet runner, brass stanchions with velvet rope.
  - **Factory**: machine blue with tread plate, hazard stripes, steel top; control console with a big red button, robot arm, gauge; yellow/black turntable pad; beacons; grey deck with yellow walkway lines and chains.
  - **Future**: white gloss shells, navy top, cyan/magenta glow strips; floating tablet POS, hologram burger; glowing ring pad; neon ORDER UP; navy deck with a glowing grid and light-beam posts.
- Node contract (three.js space, +z = camera / belt side): root `counter_<kitchen>` (classic, diner, premium, factory, future), origin on the floor at the centre of the staff-side edge where the belt ends. Children: `counter_<k>_body` (counter, bay, pylons, equipment), `counter_<k>_deck` (the pickup floor: x −11…11.6, z −8.8…2.8 with a cut-out for the conveyor at |x| < 4.7, z > 0; a 0.42 slab and pillars down 6.38 to the kitchen floor), empties `_handoff` (0, 0.665, −1.1: bay pad top), `_worker` (−5.2, 0, 0.95, facing −z), `_queue_0…7` (front at (1.75, 0, −3.05), curving to the right; each faces the spot ahead, `_queue_0` faces +z), `_exit` (−9.8, 0, −2.9, facing −x). Belt top at the end = local y 0.62 (the bay surface), so place the root at world y = −0.62 (belt top y 0). The counter spans x ±6, z 0…−2.2; the bay is x ±3.62.
- Props (roots at the origin): `prop_tray` (0.9 × 0.64, liner decal), `prop_portion` (wrapped burger, Ø 0.72, origin bottom centre, sticker on the front slope), `prop_bag` (kraft, 0.5 × 0.72), `prop_coin` (Ø 0.4, origin centre, faces ±z), `prop_cash` (0.56 × 0.27).
- Materials: `finish` (1024² color atlas × vertex color, 256² roughness/metal map) and `finish_glow` (same atlas as emissive: neon signs, screens, lamps, glow strips). One draw call per material per mesh: a counter is 3–4 calls (body lit + glow, deck lit [+ glow for Future]).
- Build: `/opt/bpyenv/bin/python art/blender/build_finish.py` (≈ 10 s export + ≈ 10 min Cycles previews; `--no-preview`; `--only diner --no-export` or `--only props` to iterate). Source `art/blender/bt/finish.py` (geometry) + `finish_tex.py` (atlas), reusing `empire_geo`/`empire_tex`; `art/source/finish.blend`, `finish_report.json`; optimizer `art/optimize_finish.mjs` (meshopt, float positions snapped to 1/2048 u, 8-bit normals, keeps the empty marker nodes). Previews `art/build/preview_finish_<kitchen>.png` (gameplay, hero 3/4 and service-side views) and `preview_finish_props.png`.
- Budget (measured): body 5.8k–7.0k + deck 4.7k–5.4k = 10.9k–12.1k tris per counter (≤ 14k); props 12–542 tris; GLB 587 KB (atlas 117 KB).

## Finish characters [I] (`public/models/people.glb`)
- Style: the empire figure family scaled up to ≈ 2.4 u: big head (Ø 0.86), mitten hands, toy shoes, ball joints at shoulders/elbows/hips/knees (they ride with the child bone, so no gaps or tearing at any angle). Face: glossy eyes with catchlights, brows, blush, smile. Customers `customer_a…i` (9: body widths, belly, skin tones, hair/hats, glasses, beard, kid `customer_h`); workers `worker_classic` (red cap + badge, mustard apron), `worker_diner` (paper hat, teal + cherry apron), `worker_premium` (chef whites, toque, black apron, gold trim/buttons), `worker_factory` (hard hat, blue overalls, gloves), `worker_future` (white suit, helmet, cyan visor with display eyes). All face +z.
- Nodes: `<id>` wrapper (scale = height variety, kid 0.72: multiply, don't overwrite; `userData.people` = customer/worker) → `<id>_rig` → bones + `<id>_body` (SkinnedMesh). One material `people` (256² atlas × vertex color; roughness/metal cells + badge).
- Bones (20, same names and rest pose on every character): `root` (carries the Y-up conversion; never animated), `hips`, `spine`, `chest`, `neck`, `head`, `shoulder_L/R`, `upperarm_L/R`, `forearm_L/R`, `hand_L/R`, `thigh_L/R`, `shin_L/R`, `foot_L/R`. `hand_R`/`hand_L` sit at the palm centre: attach the portion/coin there (copy position, keep the prop's own upright rotation).
- Clips (once in the file, rotations + a `hips` translation; in place): customers `idle` 3.0 s loop, `walk` 0.72 s loop (move the root at `scene.userData.walkSpeed` = 0.79 u/s × wrapper scale to avoid sliding), `receive` 0.6, `cheer` 1.0, `pay` 0.6; workers `w_idle` 3.2 loop, `w_serve` 0.6, `w_present` 0.8 (ends held in the open pose), `w_wave` 1.2 loop. One-shots start at the idle pose; planted feet never move (IK-baked).
- Runtime: GLTFLoader de-duplicates node names (`hips_3`), so after load strip `/_\d+$/` from bone names of each `SkeletonUtils.clone` and from the node part of clip track names; then any clip plays on any character.
- Build: `/opt/bpyenv/bin/python art/blender/build_people.py` (≈ 20 s export + ≈ 10 min Cycles pose sheets; `--no-preview`; `--only customer_a,worker_diner --clips cheer --no-export` to iterate). Source `art/blender/bt/people.py` (meshes, atlas) + `people_rig.py` (skeleton, IK, clips); optimizer `art/optimize_people.mjs`; `art/source/people.blend`, `people_report.json`; previews `art/build/preview_people_*.png`.
- Budget (measured): 2.07k–2.50k tris per character (≤ 2.5k), ≤ 4 influences, one draw call each. GLB 569 KB.

## Lighting & rendering [I]
NeutralToneMapping, RoomEnvironment reflections, hemisphere light plus a warm directional sun with a shadow following the player. Food uses one textured atlas material (roughness map gives gloss on bun glaze, cheese, sauce, gel); the procedural v0.1 vertex-color models remain only as a load-failure fallback. Camera high and pitched down; it rises and pulls back as the tower grows.

## Feel / VFX [I]
Fly-in arcs, squash on landing, tower sway from steering, sparkles/puffs/steam, falling debris, combo popups, coin fly, screen-space floating texts.
- Finish hero shot (`FEEL.hero`): the camera distance is solved from the FOV so the drawn tower (plate to top bun) fills ≈ 62–67% of the frame height, centred, from a low 3/4 angle (17° down on short burgers, 9° at the plateau, eye below the top bun) with an eased swing plus a slow drift. Short burgers in portrait are width-limited (≤ 72% of the width). Once the bun lands the camera blends (0.9 s) to the pickup shot (`FEEL.finish.cam`): a low 3/4 "money shot" from the belt side (24° down desktop, 26° portrait with the queue receding into depth) fitted exactly to the burger and the front of the queue, with a small push-in while serving. The split: anticipation squash, portions pop with spin + sparkle/steam, hop onto a serving tray, then arc into the customers' hands; the empty plate pops with a puff; coins arc from each customer into the HUD.

## UI [I] (stage 8 design system, `src/ui/style.css`)
- Look: bright rounded cards on warm paper, chunky 3D buttons (colored face + darker bottom edge), white-outlined text on the scene. English, minimal words; icons carry the meaning.
- Font: **Nunito UI** (self-hosted woff2, weights 600–1000, tabular digits). No CDN fonts.
- Tokens: CSS vars for the palette, radii, shadows, type and safe areas (`--top/--bottom/--left/--right`). Kitchens tint panel heads and tabs (`--k*`/`--t*`).
- Components: `.btn` (green primary; blue/orange/red/gold/purple/gray/white variants), `.ibtn`, `.pill`, `.badge`, `.panel` + `.panel-head`, `.goal` strip, `.up` upgrade card, `.lv` tiles, `.emp-*`.
- Icons: object icons are offscreen 3D renders (`src/render/UiIcons.ts`: coin, upgrades, businesses, kitchens, stations, obstacles, menu). They get a white sticker outline and are cached as data URLs. Food icons come from `render/Icons.ts`. Chrome glyphs are inline SVG (`src/ui/glyphs.ts`). Emoji are a fallback only.
- Layout rules:
  - The HUD stays at the edges: money + $/min top-right, level pill + progress (station markers) top-center, value pill bottom-center. The recipe chips are gone (2026-12-04); completed recipes still show a toast.
  - Tips sit below the progress bar; recipe toasts sit above the value pill. Nothing covers the road ahead.
  - Ready screen:
    - Play + next-goal strip at the bottom; on desktop the goal docks bottom-left so the burger stays visible.
    - Empire / Levels / Settings tiles sit on the right.
  - Results: a bottom sheet on phones (upgrades scroll horizontally); a two-column card on landscape phones; docked right on desktop. Panels scale 1.2x at ≥1600×900.
  - Touch targets are ≥ 44 px.
- Motion: press-down buttons, purchase pop, can't-afford shake + error sound, count-ups, bouncing NEW! hero with rays. All of it is off under `prefers-reduced-motion`.
- The boot screen (inline CSS in `index.html`) shows the logo, an SVG burger and a progress bar.

## Audio [I]
CC0 SFX (90 files, 2–4 variations for frequent events) and 4 music loops in `public/audio/`, licenses in `docs/AUDIO_LICENSES.md`. Mix lives in `manifest.json`:
- Each file is trimmed (`gainsDb`) to ≈ −14 LKFS (max 100 ms, K-weighted, measured with ffmpeg/numpy); `volume` sets the event level on top.
- Hierarchy (effective): big moments (complete, build, unlock, press, slice, hit) −16…−17 · gates/recipe/stations −18…−20 · collect plop −20, ingredient layer −22, land −24, coin −22 · UI −21…−23 · music ≈ −25.6 LUFS integrated (track volume 0.55), ducked −5 dB under complete/build/unlock/offline_claim.
- Pickup is a generic plop (pitch +0.5 st per combo step, max +5 st) layered with an ingredient-specific foley sound.

## Asset policy
Only self-made assets or ones with a verified commercial license. Record every imported asset with its source and license in this file.
- 3D food/plate/box models and textures: self-made, generated by `art/blender/` (no downloaded models or textures).
- Box badge text: rendered with the system font Inter Black (SIL Open Font License 1.1, commercial use allowed; only rasterized text is shipped, no font file).
- Empire models and atlas: self-made by `art/blender/build_empire.py`. Sign text is rasterized from Inter Black (OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license, commercial use allowed); no font files ship.
- Finish counters, props and atlas: self-made by `art/blender/build_finish.py`. Sign text is rasterized from Inter Black (OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license); menu and sticker pictures reuse our own box badge; no font files ship.
- Finish characters, rig, animations and atlas: self-made by `art/blender/build_people.py` (no text, no third-party assets).
- UI font Nunito (`src/ui/fonts/Nunito-UI.woff2`): SIL Open Font License 1.1, commercial use allowed. Source github.com/google/fonts `ofl/nunito`, Latin subset, self-hosted. License text: `public/licenses/OFL-Nunito.txt`.
- UI icons (`UiIcons.ts`, `glyphs.ts`, boot burger SVG): self-made procedural/SVG, no third-party assets.
