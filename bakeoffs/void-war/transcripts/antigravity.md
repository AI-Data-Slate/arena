# Antigravity contestant transcript — Void War Rebellion

Sanitized transcript for the `antigravity` bake-off contestant. Home paths, file URLs and any
credentials have been stripped. The full raw session is retained locally as an Antigravity
conversation (`fd70776f-13a7-4a41-8f64-4c5c1782aeab`); this file is the public receipt.

## Harness invocation

```
agy -p "$(cat bakeoffs/void-war/PROMPT.md  # with <id> = antigravity)" \
  --model gemini-4-hydrogen-xhigh \
  --dangerously-skip-permissions \
  --print-timeout 60m
```

Workdir: repository root (worktree for card `t_e572c7a0`). Wall time: 924 s (15.4 min).
Single session; zero follow-up nudges.

## Prompt

The contestant received `bakeoffs/void-war/PROMPT.md` verbatim with `<id>` replaced by
`antigravity`, as instructed by the prompt itself. That prompt references `rules/RULES.md`,
`rules/fleets.json`, `bakeoffs/void-war/CONTRACT.md`, `bakeoffs/void-war/RUBRIC.md`,
`README.md`, `schema/demo.schema.json` and `demos/_example/`.

## Agent progress messages (verbatim from print-mode stdout)

```
root agent idle; waiting up to 1h0m0s for 1 background task(s)
I have built **Void War Rebellion** in `demos/void-war-antigravity/` (lint, typecheck, manifest validation, and 16 rules-engine unit tests pass) and started the production build and Playwright acceptance suite; waiting for the remaining acceptance tests to complete.
Running an automated full-game visual capture across desktop and mobile viewports (`seed=101` and `seed=202`) to inspect layout, tokens, dice, and result screens.
Refactored `controller.ts` and `ui.ts` into smaller modules (`turn-flow.ts` and `panels.ts`), fixed exploded-token hiding (`[hidden]`) and aspect telemetry labels, and started the format, lint, typecheck, unit test, build, and e2e checks.
Running visual capture verification and 3 consecutive runs of the Playwright acceptance suite (`DEMO_SLUG=void-war-antigravity npm run acceptance`).
Running the full Definition of Done suite (`lint`, `typecheck`, `test`, `validate`, `build`, and `acceptance`).
```

## Final response (verbatim, paths sanitized)

Built and committed **Void War Rebellion** inside `demos/void-war-antigravity/` (commit `01fddcc`),
implementing all mechanics of `rules/RULES.md` and every hook in `bakeoffs/void-war/CONTRACT.md`.

### Summary of Implementation

- **Pure Rules Engine & RNG (zero DOM dependencies)**
  - `rng.ts` & `fleets.ts`: Deterministic FNV-1a + Mulberry32 PRNG seeded via `?seed=` and direct
    import of `rules/fleets.json`.
  - `geometry.ts`: 60×40 coordinate space, 8 compass heading step vectors, board-edge
    containment, exact quadrant arcs (45°/315° prow, 135°/225° aft), and target aspect mapping.
  - `movement.ts`: Speed/Leadership modifiers, mandatory `floor(speed/2)` minimum move with
    board-edge waiver, `turns` and `turnDistance`, and all four Special Orders (All Ahead Full,
    Come to New Heading, Lock On, Brace for Impact).
  - `combat.ts` & `damage.ts`: 1–16+ battery table with all 5 column shifts, 4+ lances, Lock On
    miss re-rolls, lowest-first shield blast-marker absorption, Brace 4+ hull saves, capital
    critical table (Fire, Engines, Weapons, Bridge, Hull Breach), crippling, End Phase
    fires/repairs/blast-marker clearing, hulks vs chaining explosions within 3 units, immediate
    flagship/annihilation/draw victory, and Turn 6 VP scoring.
- **Heuristic AI & Async Game Controller**
  - `ai.ts`: Enumerates legal step/turn paths, targets broadside/prow arcs, prioritizes damaged
    ships and the enemy flagship, avoids wall traps, and attempts tactical Special Orders
    deterministically using the game RNG.
  - `resolution.ts`, `turn-flow.ts`, `controller.ts`, & `snapshot.ts`: Animates every d6 roll in
    the dice tray (480 ms normal, 35 ms under `?fast=1`), updates `window.__voidwar` as a read-only
    deep copy, and handles turn alternation and End Phase sequencing.
- **Grimdark Tabletop UI & SVG Art**
  - `ship-art.ts`, `board.ts`, `panels.ts`, `ui.ts`, & `style.css`: Custom top-down SVG ship classes
    (including multi-hull escort squadrons and hulk wrecks), active weapon arc wedges, target
    aspect vectors, weapon/explosion VFX, pipped dice tray, scrollable combat log, and responsive
    390×844 touch layout using local `site/src/theme.css` and self-hosted fonts.
- **Manifest, Config, & Unit Tests**
  - `demo.json`, `package.json`, `vite.config.ts`, `vitest.config.ts`, `README.md`,
    `geometry.test.ts`, and `combat.test.ts`. Note: because root `vitest.config.ts` limits
    `include` to `tests/**/*.test.ts` and nothing outside `demos/void-war-antigravity/` was
    modified, the demo includes a workspace `vitest.config.ts` so its 16 unit tests run via
    `npm run test --workspace=@arena/demo-void-war-antigravity`.

### Verification Results (claimed by the contestant)

All checks ran and passed after the final edit:
- `npm run lint` (ESLint + Prettier): passed.
- `npm run typecheck` (`tsc -b tsconfig.json` + `tsc -p tsconfig.scripts.json --noEmit`): passed.
- `npm run test`: 3 root test files, 15 tests passed.
- `npm run test --workspace=@arena/demo-void-war-antigravity`: 2 test files, 16 unit tests passed.
- `npm run validate`: all demo manifests valid.
- `VITE_BASE=/arena/ npm run build`: built `site/` and both demos into `dist/`.
- `DEMO_SLUG=void-war-antigravity npm run acceptance`: 11/11 Playwright tests (AC1–AC9, desktop
  and mobile 390×844) passed across 3 consecutive runs (run after final edit).
- `VITE_BASE=/arena/ npm run e2e`: 8/8 arena e2e tests passed.

### Modern Web Guidance (claimed by the contestant)

- `form-factor-adaptation`: 44px (46px coarse-pointer) command buttons.
- `responsive-design`: `100dvh` body minimum height and `aspect-ratio: 60 / 40` board.
- `css-layout`: `scrollbar-gutter: stable`, `overscroll-behavior: contain`, `[hidden]` force.
- `motion`: continuous animations scoped under `prefers-reduced-motion: no-preference`.
- `accessibility`: native `<button>`, `:focus-visible` outlines, `aria-label` descriptions.
- `natural-interactions`: hover border highlights, press scale feedback, distinct focus outlines.

## Nudges

None. The contestant completed in one session.
