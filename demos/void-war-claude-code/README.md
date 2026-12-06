# Void War Rebellion (claude-code)

A turn-based fleet battle on a 60 x 40 starfield, implementing
[Void War Rules v0.1](../../rules/RULES.md) with the preset fleets from
[`rules/fleets.json`](../../rules/fleets.json) (imported unchanged at build time). Pick Imperial or
Traitor; a deterministic heuristic AI commands the other fleet.

## Run it

```sh
npm ci                                   # from the repository root
npm run dev -w demos/void-war-claude-code
npm run test -w demos/void-war-claude-code   # rules-engine unit tests (vitest)
VITE_BASE=/arena/ npm run build          # whole arena, from the root
DEMO_SLUG=void-war-claude-code npm run acceptance
```

URL parameters: `?seed=<anything>` fixes every die and AI choice; without it a random seed is
picked and shown in the header. `?fast=1` caps every animation and AI delay at 100 ms.

## How to play

- Your ships glow green when you may activate one: click or tap it.
- **Orders** (before moving): All Ahead Full, Come to New Heading, Lock On, Brace. The percentage
  under each is the chance of passing 2d6 ≤ Ld.
- **Helm**: `Ahead 1` moves one unit; `Port` / `Starboard` turn 45°. Amber dots on the board are
  the steps still owed to the minimum move, green dots the optional ones.
- **Fire**: tap an enemy to target it (green reticle and line = something can shoot it, red = no
  weapon bears), then Fire. The ship card lists every weapon with its column, dice and armour
  target, or why it cannot fire. You may then target another enemy with the remaining weapons.
- **End activation** finishes the minimum move automatically.
- Keyboard: `W`/↑ ahead, `A`/← port, `D`/→ starboard, `F` fire, `T` cycle targets, `E` end.
- Every roll tumbles in the dice tray (green dice succeeded) and is explained in the combat log.

## Design

```
src/engine/   pure rules engine, no DOM (types, data, rng, geometry, stats, combat,
              damage, shooting, legal, game, victory) + vitest tests
src/ai/       heuristic AI (move search, evaluation, decisions) + headless autoplay
src/ui/       SVG board, ship art, dice tray, log, panel, screens, controller, snapshot
```

- **Pure engine.** Every action (`activate`, `forward`, `turn`, `order`, `fire`,
  `endActivation`) mutates a `GameState` and returns a list of events (rolls, moves, attacks,
  hits, destructions), each carrying a copy of the board at that moment. The UI plays the events
  back with animation; it never changes game state itself.
- **Seeded RNG.** mulberry32 on a hash of the seed string. Its state lives inside `GameState`,
  so the AI can evaluate positions without touching the dice. Animation timing never changes
  the RNG, so `fast=1` only changes speed.
- **AI.** For each candidate unit and order, it lists every legal sequence of steps and turns
  (deduplicated by end pose). Each end pose is scored by the expected hull damage of its best
  fire plan (battery table, armour by aspect, column shifts, shields left, Lock On re-rolls,
  kill/cripple/flagship bonuses) plus a positional term: close to the main weapons' short range,
  keep enemies in a weapon arc, show the armoured prow when Imperial, don't expose the aft, keep
  sea room. Each order is weighed by its pass chance (a failed order costs nothing). Weapons fire
  greedily at the best target first. It uses no randomness; ties break by fleet order.
- **Board.** SVG with a `viewBox` in board units, so the whole board scales to any width
  (390 px phones included). Tokens are `<g data-testid="ship-…">` with a transparent hit circle.
  Clickable tokens are drawn on top. Pips show hits (amber when crippled), shields (cyan) and
  blast markers (orange). While a ship is active, its fire arcs and half-range lines are drawn.

### Choices where the rules leave room

- **Edge waiver (4.1):** the minimum move counts as met while the next step would leave the
  board. If a turn opens room again, the minimum applies again.
- **Brace saves** also apply to explosion hits, because 7.5 says they are "applied as in 6.4".
- **Excess hits** on a unit destroyed partway through a volley are lost. The remaining weapons
  aimed at that target don't fire, and the shooter may pick a new target for them.
- **Immediate victory** is also checked after end-phase fires (a fire can destroy a flagship).
  Victory points are shown on the result screen whatever ended the game.
- **Hulks** stay on the board greyed out and cannot be clicked or targeted. Destroyed squadrons
  and exploded ships are hidden (their tokens remain with `data-destroyed="true"`).
- **Weapons critical** disables the first working weapon in list order. A repair re-enables
  that exact weapon.

### Repository notes

- Adding this workspace required an 8-line `package-lock.json` entry (the workspace link only,
  no new dependencies). Without it, `npm ci` refuses to run, because `demos/*` is an npm
  workspace glob.
- The root `vitest.config.ts` only collects `tests/**`, so the root `npm run test` does not see
  `src/**/*.test.ts`. Run them with `npm run test -w demos/void-war-claude-code`, which uses
  this demo's own `vitest.config.ts`.

All art (ship hulls, starfield, dice) is original SVG/CSS. Fonts are the arena's self-hosted
OFL fonts. There are no network requests at runtime.
