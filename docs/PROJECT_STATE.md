# Project State

_Updated: 2026-12-03_

## Status
- **Prototype v0.1** is complete and **approved by the user as the game's base**. Gameplay, graphics and balance are frozen until the user asks for changes.
- Branch `prototype` on github.com/danilazashagi/BURGER-TOWER. `main` holds only the initial commit.
- Studio infrastructure is in place: `CLAUDE.md`, 6 subagents in `.claude/agents/`, 4 docs in `docs/`.

## Approved decisions
- 2026-12-03: v0.1 approved as the base (mechanics, 5 levels, economy, visuals).
- All work is committed to branch `prototype`.
- CrazyGames SDK and ads are **not** connected; they wait for an explicit request.
- No publishing without the user's approval.

## Tests actually run (v0.1)
- `npm run build` (tsc + vite): passes.
- Dev-sim runs, all 5 levels × bot / idle / reckless steering: every run reaches results with no console errors. The level validator shows no warnings.
- Run lengths are 32–46 s.
- Payouts (bot / idle / reckless):

| Level | Bot | Idle | Reckless |
|---|---|---|---|
| L1 | $475 | $280 | $280 |
| L2 | $716 | $191 | $159 |
| L3 | $676 | $401 | $106 |
| L4 | $441 | $190 | $251 |
| L5 | $1129 | $252 | $135 |

- Performance pass (2026-12-03, `tools/perf.mjs`, SwiftShader CPU proxy): mid-run compile/icon spikes and the level-reload geometry leak fixed; numbers in ARCHITECTURE. Real-device FPS not measured.
- Visual review by screenshots at 1280×720 and 375×812 (emulated) in the browser pane.

## Not tested yet
Real-device FPS and control feel (the pane was throttled), real phones/iOS Safari, audio by ear, CrazyGames QA tool/iframe, long-session save migration.

## Known issues / tech debt
- Buying an upgrade during the coin-fly animation briefly shows an overshooting money counter; it corrects itself afterwards.
- Pickups at the 220-layer cap are consumed silently.
- Unused config keys: `hitCooldown`, `baseSpeed`, `startDelay`, `grillCookValueBonus`.
- Audio is placeholder synthesis.
- JS is a single 1,085 KB chunk (305 KB gz); first play downloads ~2.0 MB. A tip/toast icon can still render on demand (one readback) if a run starts before the idle icon warm-up finishes.
- The tutorial hint hides via a real-time `setTimeout`.

## Next stage — proposed (needs approval)
1. Real-device playtest (PC + phone) to tune control feel and FPS.
2. Fix the small known issues above.
3. Content: more levels (10–20).
4. Final audio with commercial licenses.
5. CrazyGames SDK v3 + ads, on request.
6. QA pass against CrazyGames requirements before any submission.

## Recent changes
- `04b7782`: Burger Tower prototype v0.1.
- Studio setup: CLAUDE.md, agents and docs added (no game code changed).
