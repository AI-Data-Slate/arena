# Void War Rebellion — Hermes Contestant Transcript

- **Contestant**: `hermes` (`demos/void-war-hermes/`)
- **Harness**: `hermes-agent`
- **Model**: `gemini-4-neon-high`
- **Route**: `antigravity-subscription-directsdk`
- **Date**: `2026-12-06`
- **Prompt**: `bakeoffs/void-war/PROMPT.md`
- **Nudges**: `[]` (0 follow-up nudges)

## Build Summary

1. Read canonical specification pack (`rules/RULES.md`, `rules/fleets.json`, `bakeoffs/void-war/CONTRACT.md`, `bakeoffs/void-war/PROMPT.md`, `bakeoffs/void-war/RUBRIC.md`, and `schema/demo.schema.json`).
2. Scaffolded `demos/void-war-hermes/` with Vite + TypeScript strict configuration, Vitest config, `demo.json`, and `README.md`.
3. Implemented pure, deterministic rules engine (`src/types.ts`, `src/rng.ts`, `src/fleetData.ts`, `src/geometry.ts`, `src/combat.ts`, `src/engineState.ts`, `src/engine.ts`, `src/ai.ts`) with `cyrb128` + `sfc32` seeded PRNG and zero DOM or `Math.random()` usage.
4. Implemented interactive SVG tactical board (`src/board.ts`), HUD and screens (`src/hud.ts`, `src/ui.ts`, `src/main.ts`), and responsive styling (`src/style.css`) importing the shared Arena theme with zero external runtime network requests.
5. Verified `window.__voidwar` snapshot contract, `data-testid` hooks, SVG token z-ordering for overlapping clickable ships, and mobile touch layout (`390x844`).
6. Added pure-engine and AI-determinism Vitest unit tests (`src/engine.test.ts`).

## Verification Results

- `npm run lint`: PASS
- `npm run typecheck`: PASS
- `npm run test` (root Vitest): PASS
- `npx vitest run --root demos/void-war-hermes -c vitest.config.ts`: PASS (11/11)
- `npm run validate`: PASS
- `VITE_BASE=/arena/ npm run build`: PASS
- `VITE_BASE=/arena/ npm run e2e`: PASS
- `DEMO_SLUG=void-war-hermes npm run acceptance`: 11/11 PASS (AC1–AC9 desktop + mobile)
