# Burger Tower — Prototype v0.1

3D hypercasual stack runner (Three.js + Vite + TypeScript).

```
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/ (static, ~180 KB gzip)
```

Controls: mouse drag / A-D / arrows; touch swipe on mobile. Esc / P = pause, Space / Enter = next level on the results screen.

## Structure
- `src/config/` — all balance & content data: `balance.ts`, `ingredients.ts`, `recipes.ts`, `segments.ts` (reusable level segments), `levels.ts` (5 levels as segment lists).
- `src/game/` — `Game` (state machine, collisions, camera, finish, economy), `World` (level runtime), `Stack` (burger tower, sway, cooking, recipes).
- `src/render/` — procedural models (ingredients, kitchen, stations, kiosk), instanced ingredient renderer, pooled particles, UI icon renderer.
- `src/audio/` — synthesized SFX + music (WebAudio, no external files).
- `src/platform/` — platform adapter (`LocalPlatform`; `CrazyGamesPlatform` stub for the SDK).
- `src/core/` — input, localStorage save.

Adding a level = appending a segment list to `src/config/levels.ts`.

Dev-only test hooks (dev server only): `__game.debugStep(sec)`, `__game.autoplay = true`, `__game.debugLevelLengths()`, `__game.shot(name)`.
