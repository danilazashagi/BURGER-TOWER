# Burger Tower — studio instructions

Commercial HTML5 3D hypercasual stack runner for **CrazyGames**. Base: prototype v0.1, approved by the user. Repo: github.com/danilazashagi/BURGER-TOWER. Commit all work to the `prototype` branch, never to `main`.

## Rules (from the user, mandatory)
- Разрабатываем коммерческую HTML5-игру для CrazyGames.
- Приоритет: удовольствие от игры, отзывчивость управления, визуальное качество и производительность.
- Поддержка ПК и мобильных устройств обязательна.
- Не ухудшать качество графики ради оптимизации без согласования.
- Не изменять утверждённые механики и баланс без необходимости.
- Не добавлять новые механики без согласования.
- Не переписывать рабочие системы без причины.
- Не использовать чужие защищённые ассеты.
- Проверять коммерческие лицензии ресурсов.
- Проверять изменения непосредственно в браузере.
- Не выдавать непроведённые тесты за успешные.
- SDK и рекламу подключать только по отдельному запросу.
- Не публиковать игру без моего одобрения.
- The separate project "Hero Mart" is off-limits.

## Studio roles
Main Claude is the **studio lead/coordinator**. It does simple tasks alone and delegates to a subagent (`.claude/agents/`) only when that expertise is needed. It never runs all agents by default.

| Agent | Use for |
|---|---|
| game-designer | mechanics, balance, economy, levels (config only) |
| game-programmer | TS/Three.js systems, features, bug fixes |
| technical-artist | models, materials, lighting, VFX |
| ui-ux-designer | HUD, menus, onboarding, touch controls |
| performance-engineer | FPS, draw calls, memory, bundle |
| qa-engineer | browser testing, regressions, CrazyGames checks |

## Stack
Three.js 0.187 · Vite 8 · TypeScript (strict) · WebAudio (synthesized, no audio files) · localStorage saves · platform adapter (`src/platform/Platform.ts`). No game engine, no physics library, no external assets.

## Commands (run in this folder)
- `npm install`
- `npm run dev`: dev server at http://localhost:5173 (browser-pane config: `../.claude/launch.json` → "burger-tower")
- `npm run build`: `tsc --noEmit` + production build into `dist/`
- `npm run typecheck`
- Dev-only test hooks on `window.__game`: `loadLevel(i)`, `debugStart()`, `autoplay = true` (bot steering), `debugStep(sec)` (deterministic sim), `debugInfo()`, `debugLevelLengths()`, `shot(name)` (saves PNG to `screenshots/`).
- Hidden browser pane = 0×0 viewport and throttled rAF. Set a size with resize_window, dispatch `resize`, drive frames with `debugStep`. FPS from a hidden pane is not valid.

## Workflow (every task)
1. Restore context: read `docs/PROJECT_STATE.md` first, then only the docs and files the task touches.
2. Clarify scope against the rules. Mechanics, balance or graphics changes need a user request or approval.
3. Implement minimal changes in existing systems. Keep balance in `src/config/`.
4. Verify: `npm run build`, then check in the browser (desktop 1280×720 and mobile 375×812) when the change is visible.
5. Update docs (below), commit to `prototype`, push.
6. Reply in Russian, short (3–5 bullets). Say what was tested and what was not.

## Docs upkeep (after each significant task)
- Always update `docs/PROJECT_STATE.md`: status, approved decisions, tests actually run, known issues. Remove stale lines.
- Update GAME_DESIGN / ARCHITECTURE / ART_DIRECTION only when that system actually changed.
- Mark items as **Implemented**, **Approved** (user-confirmed) or **Proposed** (not approved).
- Keep docs compact. Don't paste source code, don't duplicate between files, and don't write per-task reports.

## Context restore for a new session
Open sessions in this folder (`burger-tower/`) so the agents and this file load. The docs below are imported automatically. Check `git status` / `git log -5` for anything newer than PROJECT_STATE.

@docs/PROJECT_STATE.md
@docs/GAME_DESIGN.md
@docs/ARCHITECTURE.md
@docs/ART_DIRECTION.md
