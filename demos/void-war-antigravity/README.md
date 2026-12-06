# Void War Rebellion (`void-war-antigravity`)

A turn-based grimdark sci-fi naval tabletop battle game implementing **Void War Rules v0.1** (`rules/RULES.md`) and `rules/fleets.json`.

## Running

From the repository root:

```sh
npm ci
npm run lint && npm run typecheck && npm run test && npm run validate
VITE_BASE=/arena/ npm run build
DEMO_SLUG=void-war-antigravity npm run acceptance
```

Run the demo-local unit tests directly with Vitest:

```sh
npm run test --workspace=@arena/demo-void-war-antigravity
```

Start the local dev server for this demo only:

```sh
npm run dev --workspace=@arena/demo-void-war-antigravity
```

Query parameters supported:

- `?seed=<s>` — Seeds the single FNV-1a + Mulberry32 PRNG used for all dice rolls and AI decisions. If omitted, a random fallback seed is generated and shown in the header.
- `?fast=1` — Reduces animation and AI pacing delays to <= 45 ms without altering RNG consumption or game logic.

## Architecture

- `src/types.ts` — Strict TypeScript interfaces for ships, weapons, game state, and `VoidWarSnapshot`.
- `src/rng.ts` — Deterministic seeded PRNG (`createRng`, `rollD6`, `rollManyD6`).
- `src/fleets.ts` — Typed wrapper importing `rules/fleets.json` unchanged.
- `src/geometry.ts` — Pure 60×40 board geometry, 8-heading step vectors, exact quadrant arc classification (`RULES 1.5`), and target aspect (`RULES 1.6`).
- `src/movement.ts` — Pure speed/Leadership modifiers, mandatory minimum move, board-edge waiver, 45° turns with `turnDistance`, and special orders (`RULES 4`, `5`).
- `src/combat.ts` — Pure battery table (`1..16` and formula above 16), all 5 column shifts, lance 4+ resolution, Lock On miss re-rolls, and shield blast-marker absorption (`RULES 6`).
- `src/damage.ts` — Critical hit table, crippling, End Phase fire/repair/blast clearing, hulk/explosion chaining within 3 units, and victory/VP scoring (`RULES 7`, `9`).
- `src/snapshot.ts` — Read-only `window.__voidwar` deep-cloned snapshot builder.
- `src/ai.ts` — Deterministic heuristic AI opponent that searches legal step/turn plans, evaluates weapon arcs/aspects/focus fire, avoids board-edge traps, and selects tactical special orders.
- `src/resolution.ts`, `src/turn-flow.ts` & `src/controller.ts` — Async turn orchestration, animated dice tray queueing, board VFX, and `window.__voidwar` binding.
- `src/ship-art.ts`, `src/board.ts`, `src/panels.ts`, `src/ui.ts`, `src/style.css` — Original SVG ship silhouettes (including dynamic multi-hull escort squadrons and hulks), firing arc wedges, targeting vectors, pipped dice tray, scrollable combat log, and responsive 390px mobile layout using self-hosted fonts and `site/src/theme.css`.

## Design Choices

1. **Pure Stepwise Rules API**: Every roll-dependent rule (orders, attacks, Lock On re-rolls, Brace saves, criticals, fires, repairs, destruction rolls) accepts explicit d6 inputs so unit tests verify exact worked examples synchronously while the browser controller animates each individual roll through the dice tray.
2. **Board-Edge Precision**: Cardinal headings use exact unit vectors `(0, -1)`, `(1, 0)`, etc., and diagonal headings use `Math.SQRT1_2` with `1e-9` boundary tolerance so floating-point accumulation never blocks valid edge steps or misclassifies exact `45°`/`135°`/`225°`/`315°` arc boundaries.
3. **Explosion Chaining Order**: When a capital ship explodes (`4–6`), all currently undestroyed units within `3` units receive 1 hit in canonical fleet order via `6.4` (shield absorption -> Brace save -> hull loss), and any units reduced to `0` hits are queued for sequential destruction rolls so explosions chain cleanly without double-killing units.
4. **AI Heuristics**: The AI enumerates legal move/turn sequences (capped at 1400 BFS expansions) and scores end poses by expected damage weighted by flagship priority, hull damage, soaked shields, ideal broadside/prow distance, and forward runway clearance. It attempts `Brace` when crippled/exposed or out of firing range, `Lock On` when straight-ahead fire outweighs turning, `Come to New Heading` when an extra turn unlocks major firepower, and `All Ahead Full` when closing from long range.
5. **Unit Test Runner**: Unit tests reside in `demos/void-war-antigravity/src/*.test.ts` with a local `vitest.config.ts` so they run cleanly via the demo workspace (`npm run test --workspace=@arena/demo-void-war-antigravity`) without altering the root `vitest.config.ts`.
6. **Sandbox Safety**: The app never reads or writes `localStorage`/`sessionStorage`, so it runs cleanly inside the Arena's `sandbox="allow-scripts"` iframe.
