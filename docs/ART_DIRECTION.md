# Art Direction

v0.1 visuals are **approved** as the base (2026-12-03). Don't reduce quality without approval.

## Style [I][A]
- Bright, saturated, stylized 3D hypercasual. Appetizing, readable food; clean and friendly, not photoreal.
- Everything is original and procedural (code-generated geometry, canvas textures, synthesized audio). No third-party assets are used.
- Readability first: every ingredient, station, gate and hazard must be identifiable at a glance from the gameplay camera on a phone.

## Food [I]
- Soft rounded shapes with slight organic wobble; vertex colors carry the detail (sesame seeds, grill marks, char, leaf veins).
- Clear state reads: raw patty is pink, cooked is brown with grill marks, burnt is near-black. Melted cheese drapes over the edges. Sauce is a glossy red layer. Spoiled is green-grey.
- Model contract: each model sits on y=0 and its top equals the configured layer height.

## World [I]
- Warm kitchen: light tiled floor and walls, a central conveyor belt with rails, counters, appliances, shelves, lamps, pipes. Decor stays outside the track, and overhead decor stays out of the camera path.
- Stations are colored and labeled (signs with icon + word). Gates are green (good) or red (bad) with big text. Hazards have hazard stripes and strong silhouettes.
- Finish: arch, burger box, a kiosk that grows by tier.

## Lighting & rendering [I]
NeutralToneMapping, RoomEnvironment reflections, hemisphere light plus a warm directional sun with a shadow following the player. Matte material for food plus a gloss material for buns, sauce and cheese. Camera high and pitched down; it rises and pulls back as the tower grows.

## Feel / VFX [I]
Fly-in arcs, squash on landing, tower sway from steering, sparkles/puffs/steam, falling debris, combo popups, coin fly, screen-space floating texts.

## UI [I]
- English, bold rounded font, bright pills/cards. Ingredient icons are rendered from the actual 3D models; station signs and upgrade cards use emoji + label.
- Minimal HUD (money, level, progress, value, recipes). Results are docked right on wide landscape screens.
- Mobile portrait is supported with compact chips.

## Audio [I]
Synthesized placeholder SFX and music (no files). Proposed: replace with licensed or commissioned audio, with commercial licenses recorded here.

## Asset policy
Only self-made assets or ones with a verified commercial license. Record every imported asset with its source and license in this file.
