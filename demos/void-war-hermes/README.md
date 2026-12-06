# Void War Rebellion (Hermes)

Turn-based fleet combat implementation of **Void War Rules v0.1** built for the AI Data Slate Arena bake-off.

## Architecture

- `src/types.ts` — Strict TypeScript domain types and `window.__voidwar` snapshot contract.
- `src/rng.ts` — Deterministic `sfc32` PRNG seeded via `cyrb128` (`?seed=<str>`). Zero `Math.random()` or wall-clock calls in game or AI logic.
- `src/geometry.ts` — 60x40 board geometry, 45° heading vectors, weapon firing arcs, and target aspect calculations.
- `src/combat.ts` — Gunnery column shifts, lance hits, Lock On re-rolls, shields/blast markers, Brace for Impact saves, critical hits, fires, repairs, drifting hulks, chain explosions, and victory/VP scoring.
- `src/engine.ts` — Pure DOM-free state machine implementing turn structure, initiative, alternating activations, movement, special orders, shooting, and end phase.
- `src/ai.ts` — Deterministic tactical AI evaluating special orders, movement/turn plans, firing arcs, and target priority.
- `src/board.ts` — Original SVG starfield, tactical grid, range/arc overlays, laser/broadside tracers, and warship silhouettes.
- `src/ui.ts` — Responsive desktop and mobile (`390x844`) UI controller, animated dice tray (`?fast=1` supported), keyboard shortcuts, and `window.__voidwar` bridge.

## Design Choices

- **Weapon firing UX**: Clicking an enemy ship selects it as the active target and automatically picks the first legal unfired weapon that can engage it. Players can also choose a specific weapon from the active ship's weapon list before firing. Each weapon fires and resolves independently.
- **Auto-advance on End Activation**: Ending an activation before reaching `minMove` automatically advances the ship straight ahead up to `minMove`, stopping at the board edge per Rules §4.1.
- **Z-order on overlapping tokens**: Interactive ship tokens dynamically raise their `z-index` above non-clickable/activated/hulk tokens so overlapping ships remain selectable on desktop and touch.
- **Keyboard shortcuts**: `W`/`ArrowUp` forward, `A`/`ArrowLeft` turn port, `D`/`ArrowRight` turn starboard, `F` fire at selected target, `1`–`4` special orders, `E` end activation.

## Running & Testing

```bash
npm --workspace=@arena/void-war-hermes run dev
npm --workspace=@arena/void-war-hermes run test
VITE_BASE=/arena/ npm run build
DEMO_SLUG=void-war-hermes npm run acceptance
```

## Credits & License

- Rules and fleet data: **Void War Rules v0.1, AI Data Slate** (CC BY 4.0).
- Code and original SVG artwork: MIT License.
