# Audio Licenses

All audio in `public/audio/` is real recorded/produced audio from free libraries. **Every file is CC0** (verified on each item's own page / pack license file on 2026-12-03; finish-sequence set `finish_bun`, `serve`, `cheer`, `pay`, `coin_burst`, `serve_done` on 2026-12-04; the 2026-12-05 pass — music, `pad_coin`, `pad_done`, `build`, `zone_open`, `upgrade`, `money_tick`, `coin`, `collect_3`/`collect_5` — Freesound/OpenGameArt pages re-checked on 2026-12-05; the Kenney files in it come from the same packs, CC0 per their `License.txt`; the v0.3 pass — new music playlist, `box_pack`, `box_whoosh`, `box_pickup`, `box_place`, `sale`, `worker_hire`, `machine_pop` — Freesound/OpenGameArt pages checked on 2026-12-05). No synthesized audio, no CC-BY, no Mixkit. Raw downloads are kept outside the repo.

License terms:
- **CC0 1.0** (https://creativecommons.org/publicdomain/zero/1.0/): public domain dedication; commercial use, modification and redistribution allowed; attribution not required (credited here anyway).
- Kenney packs: CC0 per the `License.txt` in each pack zip and the asset page.
- Pixabay not used (blocked). kenney.nl was not reachable from the v0.3 pass (proxy 403); no new Kenney files were added.
- A few sources are produced by their authors with synthesizers (e.g. Qvantor's chimes, LilMati's retro coins); they are library files, nothing is synthesized by the game or by us.

Common processing (all SFX): decoded, mixed to mono, cut/layered as listed, silence-trimmed, short cosine fades (longer fade-outs on cut segments), gain to momentary-max about -14 LUFS capped at true peak -1.5 dBTP, MP3 44.1 kHz mono 96 kbps. Freesound sources are the official HQ preview MP3s (128 kbps). Per-file level differences are evened out by the manifest `gainsDb` (100 ms K-weighted max ≈ -14 LKFS). Music: digital silence at the ends trimmed, linear gain to about -20 LUFS integrated (true peak ≤ -1.5 dBTP), MP3 44.1 kHz stereo 128 kbps; each track plays through once and crossfades into the next. OpenGameArt licenses read from each item's License(s) field.

| File | Original title | Author | Source page | License | Changes |
|---|---|---|---|---|---|
| sfx/box_pack_1.mp3 | Pop sound + Box Falling Down | deraj + danlucaz | https://freesound.org/people/deraj/sounds/202230/ https://freesound.org/people/danlucaz/sounds/500283/ | CC0 | L1 cut 0.17-0.45 s; -4.0 dB; L2 cut 0.00-0.32 s; high-pass 90 Hz; at +0.025 s; trimmed to the first transient; gain -0.6 dB (true-peak capped) |
| sfx/box_pack_2.mp3 | S24-24 Comedy cartoon cork pop.wav + Cardboard_Impact_01.wav | craigsmith + BenDrain | https://freesound.org/people/craigsmith/sounds/676000/ https://freesound.org/people/BenDrain/sounds/487831/ | CC0 | L1 cut 0.12-0.42 s; -6.0 dB; L2 cut 0.08-0.20 s; high-pass 90 Hz; at +0.020 s; trimmed to the first transient; gain +1.0 dB (true-peak capped) |
| sfx/box_pickup_1.mp3 | Cardboard_Small Impact_06.wav | BenDrain | https://freesound.org/people/BenDrain/sounds/487999/ | CC0 | cut 0.00-0.16 s; high-pass 180 Hz; trimmed to the first transient; gain +8.8 dB (true-peak capped) |
| sfx/box_pickup_2.mp3 | Cardboard_Small Impact_05.wav | BenDrain | https://freesound.org/people/BenDrain/sounds/487998/ | CC0 | cut 0.00-0.17 s; high-pass 180 Hz; trimmed to the first transient; gain +9.6 dB (true-peak capped) |
| sfx/box_pickup_3.mp3 | Cardboard hit 02.wav | gusgus26 | https://freesound.org/people/gusgus26/sounds/121188/ | CC0 | cut 0.00-0.15 s; high-pass 180 Hz; trimmed to the first transient; gain +3.5 dB (true-peak capped) |
| sfx/box_pickup_4.mp3 | Cardboard_Small Impact_04.wav | BenDrain | https://freesound.org/people/BenDrain/sounds/488002/ | CC0 | cut 0.07-0.24 s; high-pass 180 Hz; trimmed to the first transient; gain +7.8 dB (true-peak capped) |
| sfx/box_place_1.mp3 | Quick Clack + Glass Tap | effectator + zembacraftworks | https://freesound.org/people/effectator/sounds/443328/ https://freesound.org/people/zembacraftworks/sounds/427389/ | CC0 | L1 cut 0.00-0.12 s; L2 cut 0.08-0.40 s; -12.0 dB; at +0.004 s; trimmed to the first transient; gain +5.0 dB (true-peak capped) |
| sfx/box_place_2.mp3 | Setting down small hard object + Glass Tap | JoMungus + zembacraftworks | https://freesound.org/people/JoMungus/sounds/719794/ https://freesound.org/people/zembacraftworks/sounds/427389/ | CC0 | L1 cut 0.00-0.13 s; high-pass 150 Hz; L2 cut 0.08-0.40 s; pitch +2.0 st; -14.0 dB; at +0.004 s; trimmed to the first transient; gain -2.9 dB (true-peak capped) |
| sfx/box_place_3.mp3 | Quick Clack + Glass Tap | effectator + zembacraftworks | https://freesound.org/people/effectator/sounds/443328/ https://freesound.org/people/zembacraftworks/sounds/427389/ | CC0 | L1 cut 0.00-0.12 s; pitch -2.0 st; L2 cut 0.08-0.40 s; pitch -3.0 st; -13.0 dB; at +0.004 s; trimmed to the first transient; gain +4.0 dB (true-peak capped) |
| sfx/box_whoosh_1.mp3 | Woosh slide-in | _micro | https://freesound.org/people/_micro/sounds/184325/ | CC0 | cut 0.04-0.50 s; high-pass 200 Hz; silence-trimmed; gain -0.6 dB (true-peak capped) |
| sfx/box_whoosh_2.mp3 | swoosh-1.mp3 | lesaucisson | https://freesound.org/people/lesaucisson/sounds/585257/ | CC0 | cut 0.06-0.42 s; high-pass 200 Hz; silence-trimmed; gain +13.9 dB (true-peak capped) |
| sfx/build_1.mp3 | quick woosh + Cartoon Pop + cartoon-sound-single-boing | florianreichelt + Mish7913 + sdroliasnick | https://freesound.org/people/florianreichelt/sounds/683101/ https://freesound.org/people/Mish7913/sounds/741368/ https://freesound.org/people/sdroliasnick/sounds/731262/ | CC0 | L1 cut 0.10-0.45 s; L2 cut 0.08-0.28 s, at +0.20 s; L3 cut 0.00-0.80 s, -4 dB, at +0.22 s; gain -1.9 dB |
| sfx/build_2.mp3 | Whoosh + Pop Sound + cartoon-sound-single-boing | qubodup + sdroliasnick | https://freesound.org/people/qubodup/sounds/60013/ https://freesound.org/people/qubodup/sounds/757612/ https://freesound.org/people/sdroliasnick/sounds/731262/ | CC0 | L1 cut 0.00-0.45 s; L2 at +0.18 s; L3 cut 0.00-0.65 s, -5 dB, at +0.20 s, pitch +2.4 st; gain -0.2 dB |
| sfx/cash_1.mp3 | Cash Register Purchase | Zott820 | https://freesound.org/people/Zott820/sounds/209578/ | CC0 | cut 0.00-1.70 s; gain -3.8 dB |
| sfx/cheer_1.mp3 | yay.mp3 | zut50 | https://freesound.org/people/zut50/sounds/162395/ | CC0 | cut 0.05-0.95 s; gain -8.6 dB |
| sfx/cheer_2.mp3 | yummy.mp3 | dorr1 | https://freesound.org/people/dorr1/sounds/338959/ | CC0 | cut 0.03-0.65 s; gain +9.2 dB |
| sfx/cheer_3.mp3 | MaleVoiceWoohoo.wav | melisandepope | https://freesound.org/people/melisandepope/sounds/557125/ | CC0 | cut 0.05-0.65 s; compressed (6:1 at -26 dB); gain +16.7 dB |
| sfx/cheer_4.mp3 | Mmm girl 3.wav | esperar | https://freesound.org/people/esperar/sounds/170790/ | CC0 | cut 0.08-0.98 s; gain +2.2 dB |
| sfx/cheese_1.mp3 | squishy oobleck goo | AlaskaRobotics | https://freesound.org/people/AlaskaRobotics/sounds/221089/ | CC0 | cut 0.25-1.45 s; compressed (6:1 at -26 dB); gain +14.4 dB |
| sfx/cheese_2.mp3 | Slime attack or movement | wubitog | https://freesound.org/people/wubitog/sounds/188384/ | CC0 | compressed (6:1 at -26 dB); gain +19.5 dB |
| sfx/click_1.mp3 | UI Audio: `click1.ogg` | Kenney | https://kenney.nl/assets/ui-audio | CC0 | gain -1.7 dB |
| sfx/click_2.mp3 | Interface Sounds: `click_003.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain +8.7 dB |
| sfx/close_1.mp3 | Interface Sounds: `minimize_001.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain -2.3 dB |
| sfx/coin_1.mp3 | Retro, Coin 01.wav + coin-002 | LilMati + ilyaShevelev | https://freesound.org/people/LilMati/sounds/402067/ https://freesound.org/people/ilyaShevelev/sounds/847332/ | CC0 | L1; L2 -6 dB; gain -4.9 dB |
| sfx/coin_2.mp3 | Retro, Coin 02.wav + coin-003 | LilMati + ilyaShevelev | https://freesound.org/people/LilMati/sounds/402288/ https://freesound.org/people/ilyaShevelev/sounds/847333/ | CC0 | L1; L2 -6 dB; gain -4.8 dB |
| sfx/coin_3.mp3 | Retro, Coin 03.wav + coin-004 | LilMati + ilyaShevelev | https://freesound.org/people/LilMati/sounds/402767/ https://freesound.org/people/ilyaShevelev/sounds/847334/ | CC0 | L1; L2 -6 dB; gain -1.6 dB |
| sfx/coin_4.mp3 | Retro, Coin 04.wav + coin-008 | LilMati + ilyaShevelev | https://freesound.org/people/LilMati/sounds/402766/ https://freesound.org/people/ilyaShevelev/sounds/847338/ | CC0 | L1; L2 -6 dB; gain -6.8 dB |
| sfx/coin_burst_1.mp3 | slot machine payout.wav | jack126guy | https://freesound.org/people/jack126guy/sounds/361346/ | CC0 | cut 1.00-2.30 s; gain +5.7 dB |
| sfx/coin_burst_2.mp3 | SimonLeNestour_2012_01.wav | iut_Paris8 | https://freesound.org/people/iut_Paris8/sounds/130105/ | CC0 | compressed (6:1 at -26 dB); gain +14.5 dB |
| sfx/collect_1.mp3 | Plop! | Breviceps | https://freesound.org/people/Breviceps/sounds/447910/ | CC0 | gain -2.5 dB |
| sfx/collect_2.mp3 | Plop Effect | marokki | https://freesound.org/people/marokki/sounds/569679/ | CC0 | gain +5.2 dB |
| sfx/collect_3.mp3 | Pop Sound | qubodup | https://freesound.org/people/qubodup/sounds/757612/ | CC0 | gain +0.1 dB |
| sfx/collect_4.mp3 | Pop 9 | D.S.G. | https://freesound.org/people/D.S.G./sounds/328119/ | CC0 | gain -0.2 dB |
| sfx/collect_5.mp3 | UI Bubble Pop | Qvantor | https://freesound.org/people/Qvantor/sounds/878245/ | CC0 | gain +0.1 dB |
| sfx/collect_bacon_1.mp3 | BACON FRYING SIZZLE POP.wav | applauseav | https://freesound.org/people/applauseav/sounds/239639/ | CC0 | cut 1.65-2.20 s; compressed (6:1 at -26 dB); gain +13.4 dB |
| sfx/collect_bacon_2.mp3 | Meat Slap & Sizzle.wav | zar.265 | https://freesound.org/people/zar.265/sounds/581640/ | CC0 | cut 0.05-0.80 s; gain -1.3 dB |
| sfx/collect_bun_1.mp3 | Plop.mp3 | pacomav | https://freesound.org/people/pacomav/sounds/273792/ | CC0 | gain +10.0 dB |
| sfx/collect_bun_2.mp3 | PlopEnhanced.wav | edschaefer | https://freesound.org/people/edschaefer/sounds/343097/ | CC0 | gain +3.9 dB |
| sfx/collect_cheese_1.mp3 | RPG Audio: `dropLeather.ogg` | Kenney | https://kenney.nl/assets/rpg-audio | CC0 | gain +3.3 dB |
| sfx/collect_cheese_2.mp3 | RPG Audio: `handleSmallLeather2.ogg` | Kenney | https://kenney.nl/assets/rpg-audio | CC0 | gain +12.8 dB |
| sfx/collect_meat_1.mp3 | Squish.ogg | egomassive | https://freesound.org/people/egomassive/sounds/536765/ | CC0 | cut 0.15-0.65 s; compressed (6:1 at -26 dB); gain +14.8 dB |
| sfx/collect_meat_2.mp3 | Meat Slap & Sizzle.wav | zar.265 | https://freesound.org/people/zar.265/sounds/581640/ | CC0 | cut 0.05-0.45 s; gain -1.3 dB |
| sfx/collect_sauce_1.mp3 | squirt.wav | freakinbehemoth | https://freesound.org/people/freakinbehemoth/sounds/238864/ | CC0 | cut 0.50-0.80 s; gain -4.2 dB |
| sfx/collect_sauce_2.mp3 | Bottle Squirt.wav | jimbo555 | https://freesound.org/people/jimbo555/sounds/630484/ | CC0 | gain -1.9 dB |
| sfx/collect_veg_1.mp3 | Lettuce Hit.wav | saturdaysoundguy | https://freesound.org/people/saturdaysoundguy/sounds/388038/ | CC0 | cut 0.70-end s; gain -0.6 dB |
| sfx/collect_veg_2.mp3 | Crunch | qubodup | https://freesound.org/people/qubodup/sounds/816237/ | CC0 | gain -1.8 dB |
| sfx/collect_veg_3.mp3 | Tomato Squish.wav | kaydinhamby | https://freesound.org/people/kaydinhamby/sounds/382637/ | CC0 | cut 0.00-0.60 s; gain +13.4 dB |
| sfx/complete_1.mp3 | Tada Fanfare A | plasterbrain | https://freesound.org/people/plasterbrain/sounds/397355/ | CC0 | gain +0.9 dB |
| sfx/complete_2.mp3 | success 1 | Leszek_Szary | https://freesound.org/people/Leszek_Szary/sounds/171671/ | CC0 | cut 0.00-2.70 s; gain -3.3 dB |
| sfx/debris_1.mp3 | Mud Splat | Breviceps | https://freesound.org/people/Breviceps/sounds/445109/ | CC0 | gain -0.3 dB |
| sfx/debris_2.mp3 | Impact Sounds: `impactSoft_heavy_002.ogg` | Kenney | https://kenney.nl/assets/impact-sounds | CC0 | gain -1.5 dB |
| sfx/debris_3.mp3 | Impact Sounds: `impactSoft_heavy_004.ogg` + RPG Audio: `dropLeather.ogg` | Kenney | https://kenney.nl/assets/impact-sounds https://kenney.nl/assets/rpg-audio | CC0 | L1; L2 -6 dB, at +0.07 s; gain -1.5 dB |
| sfx/error_1.mp3 | Interface Sounds: `error_008.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain -0.6 dB |
| sfx/error_2.mp3 | Interface Sounds: `question_004.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain -2.5 dB |
| sfx/finish_bun_1.mp3 | Gooey Squish + plop.wav + cartoon_wink_magic_sparkle.wav | editor_adp + edschaefer + MLaudio | https://freesound.org/people/editor_adp/sounds/269482/ https://freesound.org/people/edschaefer/sounds/341868/ https://freesound.org/people/MLaudio/sounds/511485/ | CC0 | L1 cut 0.03-0.33 s; L2 from 0.12 s, +5 dB; L3 -13 dB, at +0.07 s; compressed (6:1 at -26 dB); gain +16.8 dB |
| sfx/finish_bun_2.mp3 | Soft Impact - Pillow Hit + Cartoon - Smoochy Squeak + Plop + sqeeeek_bell_ting1.wav + sqeeeek_bell_ting2.wav | KoimeMatsuchiya + Breviceps + sqeeeek | https://freesound.org/people/KoimeMatsuchiya/sounds/872227/ https://freesound.org/people/Breviceps/sounds/444494/ https://freesound.org/people/sqeeeek/sounds/237106/ https://freesound.org/people/sqeeeek/sounds/237105/ | CC0 | L1; L2 cut 0.47-0.67 s (plop only), -21 dB; L3 -23 dB, at +0.06 s; L4 -18 dB, at +0.13 s; compressed (6:1 at -26 dB); gain +21.6 dB |
| sfx/gate_bad_1.mp3 | Boink_v3.wav | simon.rue | https://freesound.org/people/simon.rue/sounds/61847/ | CC0 | gain -2.0 dB |
| sfx/gate_bad_2.mp3 | Interface Sounds: `error_006.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain -0.7 dB |
| sfx/gate_good_1.mp3 | swosh-08.flac - "stick cutting air" + Interface Sounds: `confirmation_004.ogg` | qubodup + Kenney | https://freesound.org/people/qubodup/sounds/59995/ https://kenney.nl/assets/interface-sounds | CC0 | L1 -6 dB; L2 at +0.04 s; gain -3.8 dB |
| sfx/gate_good_2.mp3 | Interface Sounds: `confirmation_002.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain -1.9 dB |
| sfx/grill_loop.mp3 | Bacon Sizzling | timothyd4y | https://freesound.org/people/timothyd4y/sounds/468911/ | CC0 | cut 10.00-16.50 s; 0.5 s equal-power crossfade into loop; gain -0.1 dB |
| sfx/hit_1.mp3 | Cartoon Splat | Breviceps | https://freesound.org/people/Breviceps/sounds/445117/ | CC0 | gain -1.1 dB |
| sfx/hit_2.mp3 | Splat!.wav | Whiprealgood | https://freesound.org/people/Whiprealgood/sounds/87535/ | CC0 | gain -2.3 dB |
| sfx/hit_3.mp3 | Impact Sounds: `impactPunch_heavy_001.ogg` + splat 005.wav | Kenney + yottasounds | https://kenney.nl/assets/impact-sounds https://freesound.org/people/yottasounds/sounds/232135/ | CC0 | L1; L2 -4 dB; gain -1.6 dB |
| sfx/hit_4.mp3 | splat.ogg | gprosser | https://freesound.org/people/gprosser/sounds/360942/ | CC0 | cut 0.00-0.45 s; gain -1.9 dB |
| sfx/land_1.mp3 | Impact Sounds: `impactSoft_medium_000.ogg` + Interface Sounds: `drop_002.ogg` | Kenney | https://kenney.nl/assets/impact-sounds https://kenney.nl/assets/interface-sounds | CC0 | L1; L2 -8 dB; gain -1.5 dB |
| sfx/land_2.mp3 | Impact Sounds: `impactSoft_medium_002.ogg` + Interface Sounds: `drop_003.ogg` | Kenney | https://kenney.nl/assets/impact-sounds https://kenney.nl/assets/interface-sounds | CC0 | L1; L2 -8 dB; gain -1.5 dB |
| sfx/land_3.mp3 | Impact Sounds: `impactSoft_medium_004.ogg` + Interface Sounds: `drop_004.ogg` | Kenney | https://kenney.nl/assets/impact-sounds https://kenney.nl/assets/interface-sounds | CC0 | L1; L2 -8 dB; gain -1.5 dB |
| sfx/machine_pop_1.mp3 | Mouth pop | jcallison | https://freesound.org/people/jcallison/sounds/258269/ | CC0 | cut 0.00-0.22 s; high-pass 120 Hz; trimmed to the first transient; gain +2.0 dB (true-peak capped) |
| sfx/machine_pop_2.mp3 | ppop.wav | Narjara | https://freesound.org/people/Narjara/sounds/527522/ | CC0 | high-pass 120 Hz; trimmed to the first transient; gain -0.5 dB (true-peak capped) |
| sfx/machine_pop_3.mp3 | bottle_pop.wav | 110110010 | https://freesound.org/people/110110010/sounds/66393/ | CC0 | high-pass 120 Hz; trimmed to the first transient; gain -3.1 dB (true-peak capped) |
| sfx/mechanism_1.mp3 | Mechanical1.wav | BMacZero | https://freesound.org/people/BMacZero/sounds/94120/ | CC0 | gain -2.3 dB |
| sfx/mechanism_2.mp3 | Mechanical2.wav | BMacZero | https://freesound.org/people/BMacZero/sounds/94121/ | CC0 | gain +7.9 dB |
| sfx/mechanism_3.mp3 | roller conveyor 2 at the USS North Carolina | ChrisReierson | https://freesound.org/people/ChrisReierson/sounds/433743/ | CC0 | gain -3.4 dB |
| sfx/money_tick_1.mp3 | Interface Sounds: `glass_002.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain +1.9 dB |
| sfx/money_tick_2.mp3 | Interface Sounds: `glass_005.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain +1.1 dB |
| sfx/money_tick_3.mp3 | Interface Sounds: `glass_006.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain +0.2 dB |
| sfx/offline_claim_1.mp3 | Many Coins Dumped on a Wooden Surface.mp3 | dominictreis | https://freesound.org/people/dominictreis/sounds/334969/ | CC0 | cut 0.55-3.15 s; gain +1.4 dB |
| sfx/open_1.mp3 | Interface Sounds: `maximize_001.ogg` | Kenney | https://kenney.nl/assets/interface-sounds | CC0 | gain -1.8 dB |
| sfx/pad_coin_1.mp3 | coin-005 | ilyaShevelev | https://freesound.org/people/ilyaShevelev/sounds/847335/ | CC0 | pitch -3.9 st, high shelf -3 dB at 8 kHz, +12 dB into a peak limiter; gain +2.9 dB |
| sfx/pad_coin_2.mp3 | coin-007 | ilyaShevelev | https://freesound.org/people/ilyaShevelev/sounds/847337/ | CC0 | pitch -3.9 st, high shelf -3 dB at 8 kHz, +12 dB into a peak limiter; gain +3.2 dB |
| sfx/pad_coin_3.mp3 | coin-009 | ilyaShevelev | https://freesound.org/people/ilyaShevelev/sounds/847339/ | CC0 | pitch -3.9 st, high shelf -3 dB at 8 kHz, +12 dB into a peak limiter; gain +3.4 dB |
| sfx/pad_coin_4.mp3 | coin-011 | ilyaShevelev | https://freesound.org/people/ilyaShevelev/sounds/847341/ | CC0 | pitch -3.9 st, high shelf -3 dB at 8 kHz, +12 dB into a peak limiter; gain +4.4 dB |
| sfx/pad_done_1.mp3 | bell toy cash register ding.flac + Shiny Object of Value - Rare Loot Find | kyles + LilMati | https://freesound.org/people/kyles/sounds/453763/ https://freesound.org/people/LilMati/sounds/659677/ | CC0 | L1 cut 0.80-2.25 s; L2 +6 dB, at +0.02 s; gain -5.1 dB |
| sfx/pad_done_2.mp3 | bell toy cash register ding.flac + coins 05.wav | kyles + Anthousai | https://freesound.org/people/kyles/sounds/453763/ https://freesound.org/people/Anthousai/sounds/336571/ | CC0 | L1 cut 19.20-20.65 s; L2 -6 dB, at +0.04 s; gain -2.6 dB |
| sfx/pay_1.mp3 | Cash Register Fake.wav | CapsLok | https://freesound.org/people/CapsLok/sounds/184438/ | CC0 | cut 0.05-1.35 s; gain -0.1 dB |
| sfx/pay_2.mp3 | coins 05.wav | Anthousai | https://freesound.org/people/Anthousai/sounds/336571/ | CC0 | compressed (6:1 at -26 dB); gain +14.3 dB |
| sfx/press_1.mp3 | Impact Sounds: `impactMetal_heavy_001.ogg` + Impact Sounds: `impactPunch_heavy_000.ogg` | Kenney | https://kenney.nl/assets/impact-sounds | CC0 | L1; L2 -3 dB; gain -1.5 dB |
| sfx/press_2.mp3 | Impact Sounds: `impactMetal_heavy_003.ogg` + Impact Sounds: `impactPunch_heavy_002.ogg` | Kenney | https://kenney.nl/assets/impact-sounds | CC0 | L1; L2 -3 dB; gain -1.5 dB |
| sfx/recipe_1.mp3 | Music Jingles: `jingles_PIZZI10.ogg` | Kenney | https://kenney.nl/assets/music-jingles | CC0 | gain -3.3 dB |
| sfx/recipe_2.mp3 | Music Jingles: `jingles_STEEL10.ogg` | Kenney | https://kenney.nl/assets/music-jingles | CC0 | gain -4.0 dB |
| sfx/sale_1.mp3 | Purchase Ka-Ching (author-produced synth chime) + Real Coin Drop | Qvantor + Rocotilos | https://freesound.org/people/Qvantor/sounds/878619/ https://freesound.org/people/Rocotilos/sounds/343462/ | CC0 | L1 cut 0.00-0.95 s; L2 cut 0.00-0.16 s; -10.0 dB; at +0.020 s; trimmed to the first transient; gain +4.6 dB (true-peak capped) |
| sfx/sale_2.mp3 | desk bell center.mp3 + Money Pickup | tonmayster + LeMudCrab | https://freesound.org/people/tonmayster/sounds/685111/ https://freesound.org/people/LeMudCrab/sounds/163451/ | CC0 | L1 cut 0.78-1.70 s; high-pass 400 Hz; L2 cut 0.00-0.22 s; -9.0 dB; at +0.030 s; trimmed to the first transient; gain +0.5 dB |
| sfx/sale_3.mp3 | Purchase Ka-Ching (author-produced synth chime) + Money Pickup | Qvantor + LeMudCrab | https://freesound.org/people/Qvantor/sounds/878619/ https://freesound.org/people/LeMudCrab/sounds/163451/ | CC0 | L1 cut 0.00-0.95 s; pitch +2.0 st; L2 cut 0.00-0.22 s; -11.0 dB; at +0.020 s; trimmed to the first transient; gain +5.7 dB (true-peak capped) |
| sfx/sauce_1.mp3 | blood squirt gob splash sponge.flac | kyles | https://freesound.org/people/kyles/sounds/453769/ | CC0 | cut 0.05-0.67 s; compressed (6:1 at -26 dB); gain +13.8 dB |
| sfx/sauce_2.mp3 | squirting bottle.wav | cognito perceptu | https://freesound.org/people/cognito%20perceptu/sounds/103354/ | CC0 | cut 1.82-2.30 s; gain +1.2 dB |
| sfx/serve_1.mp3 | Crinkle; Paper.wav | Crovic | https://freesound.org/people/Crovic/sounds/661722/ | CC0 | cut 0.20-0.65 s; compressed (6:1 at -26 dB); gain +17.4 dB |
| sfx/serve_2.mp3 | Casino Audio: `card-slide-7.ogg` + Placing tray on the table | Kenney + MilanKovanda | https://kenney.nl/assets/casino-audio https://freesound.org/people/MilanKovanda/sounds/377051/ | CC0 | L1; L2 cut 0.93-1.48 s, -5 dB, at +0.28 s; compressed (6:1 at -26 dB); gain +14.5 dB |
| sfx/serve_3.mp3 | Whoosh #1 + RPG Audio: `cloth2.ogg` | Kinoton + Kenney | https://freesound.org/people/Kinoton/sounds/427823/ https://kenney.nl/assets/rpg-audio | CC0 | L1 cut 0.10-0.48 s; L2 -6 dB, at +0.12 s; compressed (6:1 at -26 dB); gain +18.4 dB |
| sfx/serve_done_1.mp3 | Music Jingles: `jingles_STEEL06.ogg` | Kenney | https://kenney.nl/assets/music-jingles | CC0 | gain -4.1 dB |
| sfx/sizzle_1.mp3 | Meat Slap & Sizzle.wav | zar.265 | https://freesound.org/people/zar.265/sounds/581640/ | CC0 | cut 0.05-1.80 s; gain -1.9 dB |
| sfx/sizzle_2.mp3 | meat on the grill.wav | ToniTobe | https://freesound.org/people/ToniTobe/sounds/233294/ | CC0 | cut 0.10-1.90 s; gain -1.7 dB |
| sfx/sizzle_3.mp3 | Frying meat | giddster | https://freesound.org/people/giddster/sounds/387968/ | CC0 | cut 0.75-2.30 s; compressed (6:1 at -26 dB); gain +20.0 dB |
| sfx/slice_1.mp3 | RPG Audio: `knifeSlice.ogg` | Kenney | https://kenney.nl/assets/rpg-audio | CC0 | gain -1.6 dB |
| sfx/slice_2.mp3 | RPG Audio: `knifeSlice2.ogg` | Kenney | https://kenney.nl/assets/rpg-audio | CC0 | gain -2.9 dB |
| sfx/slice_3.mp3 | RPG Audio: `drawKnife1.ogg` + RPG Audio: `chop.ogg` | Kenney | https://kenney.nl/assets/rpg-audio | CC0 | L1 -3 dB; L2 at +0.14 s; gain -1.8 dB |
| sfx/toaster_1.mp3 | Toaster_Up.wav | Q.K. | https://freesound.org/people/Q.K./sounds/56268/ | CC0 | gain +3.4 dB |
| sfx/toaster_2.mp3 | Toaster 04.wav | JarredGibb | https://freesound.org/people/JarredGibb/sounds/219512/ | CC0 | gain -1.9 dB |
| sfx/toaster_3.mp3 | toaster oven ding.wav | sethlind | https://freesound.org/people/sethlind/sounds/265012/ | CC0 | cut 0.00-1.70 s; gain -3.0 dB |
| sfx/unlock_1.mp3 | Music Jingles: `jingles_STEEL02.ogg` | Kenney | https://kenney.nl/assets/music-jingles | CC0 | gain -4.1 dB |
| sfx/unlock_2.mp3 | Music Jingles: `jingles_SAX02.ogg` | Kenney | https://kenney.nl/assets/music-jingles | CC0 | gain +0.5 dB |
| sfx/upgrade_1.mp3 | New Skill 02.wav | LilMati | https://freesound.org/people/LilMati/sounds/523754/ | CC0 | gain -8.8 dB |
| sfx/upgrade_2.mp3 | Interface Sounds: `confirmation_001.ogg` + Sparkling Star 01.wav | Kenney + LilMati | https://kenney.nl/assets/interface-sounds https://freesound.org/people/LilMati/sounds/462095/ | CC0 | L1; L2 cut 0.00-0.90 s, -9 dB, at +0.05 s; gain -1.7 dB |
| sfx/upgrade_3.mp3 | Gem Sparkle | Qvantor | https://freesound.org/people/Qvantor/sounds/878614/ | CC0 | cut 0.00-1.00 s; gain +3.5 dB |
| sfx/whoosh_1.mp3 | Whoosh | qubodup | https://freesound.org/people/qubodup/sounds/60013/ | CC0 | gain +0.4 dB |
| sfx/whoosh_2.mp3 | swoosh | Halgrimm | https://freesound.org/people/Halgrimm/sounds/169867/ | CC0 | cut 0.30-1.75 s; gain +1.6 dB |
| sfx/worker_hire_1.mp3 | Item Get (author-produced music-box synth phrase) | Qvantor | https://freesound.org/people/Qvantor/sounds/878616/ | CC0 | cut 0.00-1.30 s; high-pass 200 Hz on the mix; trimmed to the first transient; gain +0.9 dB (true-peak capped) |
| sfx/worker_hire_2.mp3 | Child's Xylophone 2 | AntumDeluge | https://freesound.org/people/AntumDeluge/sounds/188045/ | CC0 | cut 0.00-1.75 s; high-pass 300 Hz on the mix; trimmed to the first transient; gain +1.5 dB |
| sfx/zone_open_1.mp3 | fasching fanfare - Karnevals Tusch [Tataa] (short) | Audeption | https://freesound.org/people/Audeption/sounds/418525/ | CC0 | cut 0.00-2.00 s; gain -6.2 dB |
| sfx/zone_open_2.mp3 | Victory (short sting) | xkeril | https://freesound.org/people/xkeril/sounds/706753/ | CC0 | cut 0.00-2.60 s; gain +2.9 dB |
| music/apple_cider.mp3 | Apple Cider (`apple_cider.wav`) | Zane Little Music | https://opengameart.org/content/apple-cider | CC0 | full song from the author's WAV, played through once; trailing silence 2.89 s cut; linear gain -5.3 dB (no compression) |
| music/florist.mp3 | Florist (lofi Compilation, `Florist_0.mp3`) | TAD | https://opengameart.org/content/lofi-compilation | CC0 | full song, played through once; trailing silence 0.95 s cut; linear gain -3.7 dB (no compression) |
| music/bossa_town.mp3 | Bossa Town (`Bossa Town.wav_2.flac`) | KarateStudios | https://opengameart.org/content/bossa-town | CC0 | full song from the author's FLAC (48 kHz, resampled), played through once; leading silence 0.30 s and trailing silence 4.44 s cut; linear gain -0.7 dB (no compression) |
| music/happy_lofi_day.mp3 | happy lofi day (`rhodes.mp3`) | Tarush Singhal | https://opengameart.org/content/happy-lofi-day | CC0 | full song (48 kHz MP3, resampled), played through once; linear gain -3.8 dB (no compression) |
