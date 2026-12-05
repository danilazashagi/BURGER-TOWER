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
- `EnvKitchens.ts` (per-kitchen art: palette, decor builders, signs, layout) + `Environment.ts` (runtime): one InstancedMesh pair per decor set, instances re-laid in a window around the camera (−26…+180), lite LOD sets beyond 80 units, one sign atlas per kitchen, instanced blob shadows. Decor casts no shadows. The set geometry comes from the kitchen's decor GLB (Kitchen decor below); the kit builders in `EnvKitchens.ts` stay as the fallback and still own layout, signs, floor/wall/top/belt materials and the holo sets.
- Budget (desktop, perf probe): 72–120 draw calls, 230–345k tris across L8–L100; keep ≤ 150 calls.

## Kitchen decor [I] (`public/models/decor_<kitchen>.glb`, 2026-12-04)
- Style: the finish-counter toy-diorama kit (bevels, weighted normals, per-primitive contact-darkened vertex colors) at kitchen scale; detail lives in a small per-kitchen atlas (labels, tiles, wood, marble, posters, screens, gauges). Same footprints, positions and palette as the kit sets they replace; Classic keeps the v0.1 look, better made.
- Content: conveyor module (chamfered rails, cap, wear strip, splice bolts, cable duct, bearing hubs, legs; `conv` adds a gear-motor drive housing and the layout turns every other module so drives alternate sides), side counters (carcass, doors/drawers, nose, upstand, textured backsplash) with dressing per kitchen: Classic condiment caddies, labelled bottles/jars/cans, bun trays, cups, pots, boards, herbs, fryer, fridges with stocked interiors, ranges, shelves, tiled wall with posters/clock/menu frame; Diner shake machines, pie stands, coffee machines, napkin holders, booths, stools, jukebox, window/neon wall; Premium wine, glasses, candles, cloches, charcuterie, copper pots, wine rack, upholstered dining sets with place settings, pleated floor lamps, panelled wall with paintings and sconces; Factory control consoles, gauge valves, bun crates, toolboxes, patty trays, robot arm with a burger in its gripper, stenciled crate pallets, sauce tank with ladder, labelled drums, cage lamps, pipe runs, safety board/posters; Future holo stands, printer pods, helper bots with visor faces, capsules, smart cups, tablets, server racks, drones with a delivery box, holo pillars, ring lamps, shell-panel wall.
- Node contract: one node per decor set named exactly like the set in `EnvKitchens.ts` (`conv`, `convLite`, `ctrA…ctrC`, `ctrLite`, `lamp`, `wall` + the kitchen's floor sets and their `*Lite`), in the kit builder's local space. Up to two primitives: material `decor_<k>` (lit: atlas × vertex color, 256² roughness/metal map) and `decor_<k>_glow` (same atlas, unlit). A set gets a glow primitive only if its kit version had glow (the build enforces it), so draw calls never grow. Missing set or file → the kit set.
- Loading: `decor_classic.glb` is in the boot load; the others load lazily one after another 1.5 s after the first build (current kitchen first). A kitchen built before its file arrived swaps to the GLB at its next build. Dev `?procedural` forces the kit sets.
- Build: `/opt/bpyenv/bin/python art/blender/build_decor.py` (≈ 5 s for all 5; `--only factory`, `--sets ctrA --no-export`, `--preview` = Cycles contact sheet, 2 threads). Source `art/blender/bt/decor_kit.py` (atlas builder, cells, lean prop helpers), `decor_conv.py` (conveyor + counters), `decor_<kitchen>.py`; optimizer `art/optimize_decor.mjs` (meshopt + quantization); atlases `art/source/textures/decor_<k>_{color,orm}.webp`; report `art/source/decor_report.json`.
- Budget (measured): per set 150–2.7k tris, LOD-lite sets 150–480; visible environment (probe, gameplay camera) L1/L21/L41/L61/L81 182k/150k/131k/195k/144k tris (kit sets: 136k/169k/148k/149k/115k), environment draw calls unchanged (25/28/28/25/38). GLBs 235 + 180 + 147 + 214 + 142 = 918 KB (atlases 21–48 KB each).

## Stations, gates & arches [I] (`public/models/stations.glb`, 2026-12-04)
- Style: the toy-diorama kit at prop scale: real kitchen machines (enamel and stainless bodies, chamfers, vents, knobs, gauges, bolts, feet) with the v0.1 colour identity per station. Grill/hot grill/double grill: steel pan, real hex grate bars over the glowing coal bed, burner knobs, side vents (hot grill: red stripes and flames; double grill: chrome lid with handle and glow strip). Ketchup: red squeeze bottle with cap, nozzle and clamp bands. Melter: yellow hood with lamps, vents and cheese drips; cheese wedge on the sign. Dispenser/mega: hopper with glass food window, bands, chute and rings (mega: yellow/black safety). Toaster: chrome tunnel with glowing coils and lever. Slicer: enclosed white machine with a green-rimmed round port and spinning disc, green sign (never reads as the knife). BBQ smoker: barrel with firebox and chimney, sign on the machine. Recipe printer: white print head with LEDs, scan beam and pad.
- Telescopic arch: foot plinth with bolts, enamel sleeve (tinted, access plate), collar, chrome pole (rises with the lift, ends at the clamp under the header), header beam (tinted, raised panels, chrome trims, louvred end caps, glow strip underneath), chrome-bezel sign frame around the canvas sign (`signTex` stays canvas). Gates: posts with bulb sockets (good: green enamel; bad: red/black stripes), marquee header, feet; the force-field panel and the big sign keep their materials. Finish: barber-striped pillars on feet, bulb-lit checker header, flags; the FINISH banner keeps its canvas material. Dividers: 3 u striped modules + a nose with a beacon. The procedural `warnPost` gained bolts, collar, hazard bands and a sign bracket.
- Node contract: one root node per part, game space (x right, y up, +z camera side). Extras: `sx` / `sz` = [half extent, rigid margin] → 9-sliced at runtime along x / z (the margin moves rigidly, the middle stretches); `unit` = 'x' / 'y' / 'z' (1 u long, scaled by code). Parts authored white are tinted by multiplying vertex colours. Repeated details (grate bars, bulbs, lamps, coils, vents) are separate parts placed by code, so nothing detailed stretches. Material slots: `stations` (1024² colour atlas × vertex colour, 256² roughness/metal map) and `stations_glow` (same atlas, unlit). Names: `arch_*` (foot, sleeve, collar, pole, pole_top, beam, trim, cap, light_housing, light, board), small parts (rod, rod_dark, bulb_socket, lamp_dome, knob, gauge, flame, flame_core, vent, stripe_panel), `grill_*`, `melter*`, `cheese_*`, `ketchup_bottle` (origin = nozzle tip), `hopper_*`, `dg_*`, `toaster_*`, `slicer_*`, `bbq_smoker`, `printer_*`, `gate_*`, `fin_*`, `div_*`. Missing file or part → the procedural builders.
- Runtime (`src/render/StationModels.ts`): every static group is merged into one lit + one glow geometry (cached per size), so a station costs the same draw calls as its kit version; animated parts (lift, lid, disc, hopper, roof, chimney, scan) keep the `PropHandles` contract that `World`/`Game` drive.
- Build: `/opt/bpyenv/bin/python art/blender/build_stations.py` (≈ 5 s; `--no-export`, `--preview` = Cycles contact sheet, 2 threads). Source `art/blender/bt/stations.py` (parts) + `stations_tex.py` (atlas); optimizer `art/optimize_stations.mjs`; atlases `art/source/textures/stations_{color,orm}.webp`; `art/source/stations.blend`, `stations_report.json`.
- Budget (measured, merged per prop at w 3.4): arch 2.4k tris; station incl. arch and sign: grill 3.8k, hot grill 4.0k, ketchup 3.3k, melter 3.9k, dispenser 3.7k, double grill 4.3k, toaster 4.1k, slicer 3.9k, BBQ 3.4k, mega (w 7.2) 5.0k, printer 3.4k (the machine alone 0.9–2.6k; kit versions were 2.3–3.5k); gate 1.9k, finish arch 2.6k, 20 u divider 1.5k. Draw calls per prop are equal to or below the kit versions. Scene A/B (perf probe, `?nostations` vs GLB): calls max unchanged (L5 103, L86 124, L100 133 → 132, tall 134, finish ≤ 98), run tris max +3–4k (L5 399k), +1 shader program and +2 textures, compiled at load by `warmGpu`. GLB 252 KB (atlas 18 KB). Dev `?nostations` keeps the kit versions.
- **TALL open-top variant [P] (experimental, `?tower=tall`; 2026-12-04, not approved).** With `TALL` (`src/config/towerMode.ts`) `glbStation` / `glbGate` / `glbFinishArch` build from `src/render/StationsOpen.ts` instead: nothing spans the belt above lane height. Rules: one-sided side units at |x| 4.7 (`MAST`) only; side sign pylons ≤ 4 u; no beam, no header and no lift over the belt (only the melter heads and the printer head telescope with `lift`, at the side). Side units are oriented lazily on the first `updateMatrixWorld` after World places the group: a centre station puts its sign on +x and its machine on −x, a lane station puts both on its outer belt edge. Grills: low side burner walls (≤ 1.2 u); double grill: two hinged clamshell halves (`lidL`/`lidR`). Ketchup: side bottle on a swing arm (`arm`, `nozzle`, `stream`); BBQ: side smoker + arm (`chimney`). Melter: two heat-lamp heads on telescopic side posts. Dispenser: a side hopper on a boom (`spout`; mega: one per side, `spout2`). Toaster: two side coil panels (2.5 u). Slicer: side cabinet with the green port and the disc on a short arm. Printer: the print head rides a side rail (`scan` up to the drawn top). Gates: posts with beacons and an open-top 3.5 u force field that fades upward (`PropsCore.tallField`); the sign sits on the outer post only (an inner-post sign would stand over a lane). Finish: two striped pillars with a checker head and flag, no banner, a checkered tape at 1.4 u that tears (World `FinishTape`). Dividers unchanged. New parts in `stations.glb`: `open_pedestal`, `open_beacon`, `open_burner` (+ `_band`, `_glow`), `open_heater`, `open_disc_head`, `open_lamp_head`, `open_fin_head` (≈ 0.1–0.9k tris each; GLB 252 → 290 KB). After the side units are placed, every static mesh of a station (and of each moving handle group, relative to itself) is merged into one lit + one glow mesh (cached per type, size and x). Budget (measured, merged): 2.5k–3.7k tris per station, mega 5.4k; draw calls ≤ the classic version for every station, gate (6 → 4) and the finish (5 → 3). `?tower=classic` builds exactly the classic arches.

## Hazard models [I] (`public/models/hazards.glb`, 2026-12-04)
- Style: the same toy-diorama kit as the finish counters (bevelled blocks, weighted normals, contact-darkened vertex colors), at hazard scale. Danger language on every model: yellow/black or yellow/red stripes, red housings and caps, red beacons, warning triangles; the laser stays magenta/purple (never red or green). Telegraphs live on the model (laser emitters, flambé blue pilot ports, press amber lamps, the spatula's red tip edge). Nothing on the belt floor.
- The models:
  - **Knife**: striped post outside the belt with a junction box and beacon, a stretch-safe arm, a red motor head, and a 3-blade brushed rotor with chrome cutting lips and red clamps.
  - **Hot plate**: steel-framed black ceramic plate with a glowing spiral coil, a control box on the front rail (knobs, flame icon) and a striped sign post.
  - **Spoiled**: a sign post with three cartoon flies.
  - **Press**: a side-mounted ram. A pedestal and a column sit outside the belt edge, with guide rails, a festoon cable, a motor house with a CRUSH label and twin beacons. A carriage rides the rails, a beam reaches over the belt, and a striped crushing head has amber lamps and a ridged plate.
  - **Hungry hands**: teal/cherry diner hatch counters with a striped header and a beacon. The sleeves are cherry with white pinstripes. The gloves are saturated nitrile blue with a dark toon outline (inverted hull) and red/yellow striped cuffs.
  - **Flambé**: steel tray, copper ring burners with blue pilot ports and cast-iron pan fingers, a gas manifold with a valve wheel and gauge, and a sign post.
  - **Robot claw**: striped posts with a sign board, a lifting yellow/black rail with a drag chain, an orange carriage, and a bold orange head with a stripe band and a red eye. It has 3 chunky swept fingers.
  - **Laser**: white/navy posts with cyan LED strips, emitter heads with a chrome lens and magenta lens glow, a LASER label, magenta beacons, and a sign mast over one post.
  - **Spatula** (barrier arm):
    - A striped post with a bolted base, bearing block, gas-spring damper, beacon and warning triangle.
    - The hub carries a yellow/black counterweight.
    - The grip is red enamel with black rubber rings, rivets and a chrome ferrule.
    - A cranked steel shank leads to a wide slotted stainless turner in the swing plane, so its face looks at the camera in every pose. The turner has 5 slots, a slight bow, a single-bevel bottom edge, rounded tip corners, a riveted heel plate and a red glowing tip edge.
- Node contract (three.js space, +z = camera side). Each hazard is a root `hazard_<name>` whose parts are direct children in their rest pose. Parts are built in their own pivot space:
  - **Knife**:
    - `hz_knife_post`: floor at a +x post; the arm leaves toward −x.
    - `hz_knife_arm`: unit length 0..1 along +x, bottom at the arm height (blade + 0.42).
    - `hz_knife_head`: origin on the blade plane.
    - `hz_knife_rotor`: built for r 1.7.
  - **Hot plate**:
    - `hz_hotplate_body`: 3.4 × 3.5, front edge at z 0, glow coil.
    - `hz_hotplate_ctrl`: a strip along z, centred at z −1.75.
  - **Signs**:
    - `hz_signpost`: post + board for a 2.1 sign at y 2.1; the sign plane is at z 0.
    - `hz_signpost_s`: 1.3 sign at 1.45.
    - `hz_board`: board for a 1 × 0.5 sign, origin at the sign centre; scale it by the sign width.
  - **Press** (built for side +1, the column at +x):
    - `hz_press_frame`: origin on the belt-top plane at the column (world |x| 4.45 for any w); a pedestal fills down to the conveyor side frame.
    - `hz_press_lbl`: text, never mirrored.
    - `hz_press_carriage`: at the column, ram-origin height.
    - `hz_press_beam`: unit length along +x from the ram centre.
    - `hz_press_head`: built for w 3.8, block bottom −0.47, plate −0.62; the runtime 9-slices x to w (3.0–3.8), the outer 0.3 stays rigid.
  - **Hands**:
    - `hz_hands_counter`: origin at the counter centre, belt toward −x.
    - `hz_hands_sign`: sign board at y 3.05 over the counter.
    - `hz_hands_sleeve`: unit along y.
    - `hz_hands_glove`: palm centre, fingers toward −x.
  - **Flambé**:
    - `hz_flambe_tray`: 3.2 × 3, front at z 0.
    - `hz_flambe_burner`: burner centre.
    - `hz_flambe_pipe`: unit length along −z.
    - `hz_flambe_valve`.
  - **Claw**:
    - `hz_claw_base`: both posts + board.
    - `hz_claw_top`: lift poles from −70, rail at 6.6.
    - `hz_claw_carriage`: at 6.1.
    - `hz_claw_rod`: unit along y.
    - `hz_claw_head` / `hz_claw_fingers`: origin at the head.
  - **Laser** (built for the +x post, lens toward −x):
    - `hz_laser_base`
    - `hz_laser_column`: unit height from y 0.22.
    - `hz_laser_head`: beam axis.
    - `hz_laser_lbl`: never mirrored.
    - `hz_laser_mast`.
  - **Spatula** (built for side −1, post on the left; the arm points +x when down):
    - `hz_spatula`: post; origin on the belt-top plane at the hinge x/z.
    - `hz_spatula_pivot`: empty at (0, 0.95, 0).
    - Pivot children: `hz_spatula_hub`, `hz_spatula_handle`, `hz_spatula_blade` (origin on the handle axis at x = 2.65; the bottom edge is 0.87 below the axis) and the empty `hz_spatula_tip` (4.35, −0.87); the World contact test uses `bladeLength` = tip − shank start (2.29) since the cranked shank hangs as low.
  - Materials: `hazard` (lit: 1024² colour atlas × vertex color, 256² roughness/metal map; single-sided) and `hazard_glow` (the same atlas, unlit).
- Runtime (`src/render/HazardModels.ts`):
  - `hazards.glb` is in the boot load.
  - Parts are placed, scaled and mirrored per hazard size and side. Each static or animated group is merged into one lit + one glow geometry, cached per size. The press head is 9-sliced to w, and the knife rotor scales by r/1.7.
  - Every animated handle (rotor, ram, `parts`, `fx`, lift) and every sign texture stays as in the kit builders; World is unchanged.
  - Text labels are separate parts, so mirroring never flips them.
  - The procedural kit stays as the fallback (`?procedural`, or if the load fails). The centred two-post press (side 0, unused by the levels) stays procedural.
- Build:
  - Command: `/opt/bpyenv/bin/python art/blender/build_hazards.py` (≈ 3 s export; the Cycles contact sheet `art/build/preview_hazards.png` takes ≈ 1–2 min at 2 threads; `--no-preview`; `--only press,spatula` iterates without exporting).
  - Sources: `art/blender/bt/hazards.py` (geometry) and `hazards_tex.py` (atlas: stripes, brushed / satin steel, coil, gauge, icons, Inter Black labels), reusing `empire_geo`.
  - Optimizer: `art/optimize_hazards.mjs`.
  - Outputs: `art/source/hazards.blend`, `hazards_report.json`, and textures `art/source/textures/hazards_{color,orm}.webp`.
- Budget (measured), tris per part set:

  | Hazard | Tris |
  |---|---|
  | knife | 2.4k |
  | hot plate | 1.0k |
  | spoiled | 0.8k |
  | press | 2.7k |
  | hands | 2.2k per side set; both sides ≈ 4.4k |
  | flambé | 1.1k part set; a 4-burner instance ≈ 2.9k |
  | claw | 3.5k |
  | laser | 1.1k part set; 2 posts ≈ 2.1k |
  | spatula | 2.3k |

  Draw calls per hazard are the same as the kit, except the press ram (+1, the head's amber lamps). The GLB is 266 KB (textures 52 KB). Probe A/B (2026-12-04, `?nohazardglb` vs GLB, bot runs L2–L83, headless): draw calls avg identical, max +0 (L4 +3); scene tris avg +0.1–0.7%; no new shader programs.
- **TALL open-top parts [P] (experimental, `?tower=tall`, 2026-12-04):** `hz_claw_jib` (one-sided jib on the +x post, open far end with a red end stop + lit dome (no glow primitive), brace, drag chain; 0.8k tris; replaces `hz_claw_top` in TALL, `baseH` = H − 1.2 so the rail rides at drawn top + 2.5) and `hz_mast_pole` (unit-height telescopic pole, r 0.16 × scale; 34 tris). TALL runtime: the press frame rides a `lift` group with an extension pole below (`baseH` 5.4 = ram top 4.5 + 0.9); the spatula post rides `parts.postLift` with a pole below; hands get vertical masts `parts.mast±1` at the hatch (unit height from y 2.2, behind the sign); the laser sign mast moves to the outer post. Knife (post already on the nearest belt edge) and flambé (flame scale only) need no model change. Every TALL hazard has the same draw calls and tris (±1%) as classic; the hands masts add 1 call while shown. GLB 266 → 276 KB. `?tower=classic` keeps every classic hazard.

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

## Player character [I] (`public/models/player.glb`, Burger Town, 2026-12-04; not integrated yet)
- Style: the people.glb family at hero detail: the burger-empire owner. Red six-panel cap with mustard piping, button and a mustard brim (the brim shows the facing from the top-down camera), mustard varsity bomber with red/white rib knit (collar, cuffs, hem) open over a white tee, brand badge on the chest, cap and, big, on the back (the town camera mostly sees the back), brown belt with a gold buckle, leather belt pouch, navy jeans with gold side stitching, back pockets and rolled cuffs, white sneakers with red soles and stripes. Four fingers + thumb, eyes with two catchlights, brows, open grin with teeth. Nothing in the hands (money drains from the HUD balance).
- Scale: built in people rig units (2.52 u tall), exported with the wrapper scaled 0.6747 so the cap button is at **1.70 m** (1 u = 1 m). Multiply the wrapper scale, don't overwrite it.
- Nodes: `player` (wrapper, `userData.people = 'player'`) → `player_rig` → bones + `player_body` (one SkinnedMesh, ≤ 4 influences); `player_head_top` is an empty under the `head` bone at the top of the cap (name-tag anchor; it follows the head). Same 20 bone names and identity rest rotations as people.glb, so people.glb clips also play on it (and these on people).
- Clips (in place, hips translation only): `idle` 4.0 s loop (breathing, toy bounce, looks left and right), `walk` 0.5 s loop, `run` 0.333 s loop (flight phase, heel kicks, pumping arms, forward lean), `cheer` 1.2 (purchase: jump with arms up), `wave` 1.6 (district opens), `step_on_pad` 0.5 (dip + look down). Walk/run phase 0 = left foot touchdown, so they crossfade with synced time. One-shots start and end at the idle t = 0 pose. Walk/run sampled at 60 fps, the rest at 30.
- Speeds (`scene.userData`, m/s at the exported scale, planted feet don't slide at timeScale 1): `walkSpeed` 1.05, `runSpeed` 5.97. Runtime: timeScale = speed / clip speed; walk below ≈ 2 m/s, run above (at 7 m/s run timeScale ≈ 1.17).
- Build: `/opt/bpyenv/bin/python art/blender/build_player.py` (≈ 2 s export; Cycles sheets ≈ 6 min at 2 threads; `--no-preview`, `--no-export --sheets turn|gaits|actions|face|game`, `--out DIR`). Source `art/blender/bt/player.py` (mesh, 512² atlas; reuses the `people.py` builder) + `bt/player_rig.py` (clips on the people skeleton); optimizer `art/optimize_player.mjs` (keeps the leaf empty); `art/source/player.blend`, `player_report.json`. Reviewer page `art/build/player_view.html` (three.js, dev server).
- Budget (measured): 6.8k tris (≤ 7k), 1 draw call + 1 shadow pass, 1 material (`player`: 512² color + ORM WebP), GLB 188 KB.

## Town models [I] (`public/models/town.glb`, Burger Town, 2026-12-04; integration by the programmer)
- Style: the empire toy-diorama kit at real scale (1 u = 1 m, people 1.7 m): bevelled blocks, weighted normals, contact-darkened vertex colours, seamless tiling floors/walls from the atlas (cobble, pavers, checker, tread plate, herringbone, planks, brick, roof tiles, grass, water), framed windows with lit interiors, striped awnings, Pillow-drawn brand signs. Five 40 × 40 m districts around Main Street with the canal: Old Town (cream/terracotta townhouses, fountain plaza, welcome arch), Diner Boulevard (teal/cherry/pastel fronts, checker sidewalks, palms, neon), Riverside (canal quays, bridges, brick houses, plane trees), Docks (harbour, warehouses, containers, gantry), Skyline (glass towers, monorail, glow grid); d0 = outer meadows, hills, forest, roads off-map.
- Businesses (7, stages per the empire contract): stand cart → booth → bar + stools → neon + roof burger → string-light patio (5); truck plain → branded + roof burger → awning + tables → lights + fries cart (4); fast food diner → pole sign + patio → glass dining annex → roof burger, neon, mascot (4); drive-thru booth + lane → menu board/speaker → second lane → canopy, giant fries, arrow sign, flags (4); premium brick house → terrace decks → red carpet, canopy, taxi → rooftop garden + gold burger (4); factory hall → second hall → water tower, loading dock, truck → roof burger + chimneys with smoke (4); franchise glass tower → globe + flags → airship + kiosk → 24 m tower with crown and fireworks (4). Stage 0 = fenced dirt lot with a COMING SOON board.
- Node contract (summary; full: the programmer's CONTRACT): per district `d<n>_ground` / `_water` / `_static` (+ colliders) / `_static_lite` / `_fence` (+ `_fence_seg_<k>` fold pivots, local +z outward) / `_props` (instance lists); `d1_arch` = the Old Town welcome arch as its own node (fades when it occludes the player); businesses `<id>` → `_plot`, `_lot`, `_s1…sN` (replace mode, shared mesh data, `*_burger_spin_*`, `*_airship_bob_*`, `*_staff_*`); `markers` (pads, play stop, spawn, gates, queues, car/walk paths, crosswalks, block/water/bridge rects); root `prop_*` meshes for instancing (trees, lamps, benches, bins, beds, hedges, cones, cars, rigid peds with limb pivots, staff, burger, airship, scaffold, pad, play stop, barriers).
- Materials: `town` (1024² colour atlas × vertex colour, ORM map) and `town_glow` (same atlas, emissive: neon, lit windows, bulbs, glow strips). One node = 1–2 draw calls.
- Build: `/opt/bpyenv/bin/python art/blender/build_town.py` (≈ 15 s export, then Cycles sheets at 2 threads ≈ 7 min; `--no-preview`; `--only stand,d1 --sheet biz` to iterate; `--out DIR`). Source `art/blender/bt/town_tex.py` (atlas), `town_kit.py` (facades, windows, awnings, signs, tiling), `town_props.py`, `town_map.py` (districts, roads, fences, markers), `town_biz.py` (businesses), `town_preview.py`; optimizer `art/optimize_town.mjs` (meshopt with filters, float positions snapped to 1 mm, 8-bit normals, keeps empties + extras); `art/source/town.blend`, `town_report.json`.
- Budget (measured): district static 4.4k–12.0k tris (≤ 60k), ground 1.0k–2.6k, fence 6.9k–10.7k, lite 0.9k–2.2k; business max stage 4.1k (franchise) to 9.3k (premium) incl. plot (≤ 15k); props 120–1.3k (trees 0.3k–1.2k, cars 0.75k–1.0k, peds 0.94k–1.13k). three.js check (headless, naive viewer: every chunk full detail, props one InstancedMesh per district and kind, no window culling): gameplay camera 63 calls / 201k tris main pass desktop, 43 / 149k portrait; lite LOD outside Old Town 172k / 133k. Most of the rest is the outer d0 props (≈ 62k tris spread around the map), so the runtime should window-cull instances by camera (like the kitchen decor), use `_static_lite` for far chunks, merge the shown business stage at load (its parts share the 2 materials; naive max stage = 3–14 calls) and keep the shadow frustum tight. GLB 1.80 MB (0.64 MB gzip; atlas 170 KB).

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
- Player character (`player.glb`), rig, animations and atlas: self-made by `art/blender/build_player.py` (badge drawn with Pillow shapes; no text, no third-party assets).
- Stations, gates, arches, finish arch and dividers (`stations.glb`) and their atlas: self-made by `art/blender/build_stations.py` (geometry from code, textures drawn with numpy/Pillow, no text, no third-party assets).
- Hazard models and atlas: self-made by `art/blender/build_hazards.py` (geometry from code, textures drawn with numpy/Pillow). Label text (CRUSH, LASER, HOT, DANGER) is rasterized from Inter Black (OFL 1.1); no font files ship, no third-party assets.
- Kitchen decor models and atlases: self-made by `art/blender/build_decor.py` (geometry from code, textures drawn with numpy/Pillow). Label/sign text is rasterized from Inter Black (OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license); pictures reuse our own box badge burger; no font files ship.
- Burger Town map, businesses, props and atlas (`town.glb`): self-made by `art/blender/build_town.py` (geometry from code, textures drawn with numpy/Pillow). Sign text is rasterized from Inter Black (OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license); badges reuse our own burger art; no font files ship, no third-party assets.
- UI font Nunito (`src/ui/fonts/Nunito-UI.woff2`): SIL Open Font License 1.1, commercial use allowed. Source github.com/google/fonts `ofl/nunito`, Latin subset, self-hosted. License text: `public/licenses/OFL-Nunito.txt`.
- UI icons (`UiIcons.ts`, `glyphs.ts`, boot burger SVG): self-made procedural/SVG, no third-party assets.
