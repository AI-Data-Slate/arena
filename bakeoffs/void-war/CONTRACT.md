# Void War Rebellion: test contract v1

Every contestant build must implement this contract exactly. The black-box acceptance suite in
[`acceptance/`](acceptance/) depends on nothing else: it drives the game only through real pointer,
touch and keyboard input on the elements below, and reads `window.__voidwar` only to check
results. Everything not listed here (layout, art, animation style, extra controls) is up to you.

Rules references (for example "RULES 4.2") point to [`rules/RULES.md`](../../rules/RULES.md).

## 1. URL parameters

| Parameter  | Required behaviour                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------- |
| `seed=<s>` | Any non-empty string. Seeds the single RNG used for **all** dice and any AI randomness. Without it, pick a random seed and show it somewhere in the UI. |
| `fast=1`   | Test speed: every dice animation, movement animation and AI "thinking" delay takes **at most 100 ms**. Game logic and RNG consumption are unchanged. |

**Determinism:** the same `seed` and the same sequence of player inputs must produce the same
game (same AI decisions, same dice, same log text), whether or not `fast=1` is set. Never use
`Math.random()`, `Date.now()` or timing for game or AI decisions.

## 2. Required `data-testid` hooks

Hooks must be real DOM elements (HTML or SVG). A canvas renderer is fine, but each ship token
then needs a transparent DOM hit target positioned over the ship. All buttons must be native
`<button>` elements, so they work with mouse, touch and keyboard (Tab + Enter/Space).

A disabled control must carry the `disabled` attribute (or `aria-disabled="true"`) and do nothing
when activated.

### 2.1 Faction select screen

| testid             | Element                                                                         |
| ------------------ | ------------------------------------------------------------------------------- |
| `game-title`       | Visible heading with the text `Void War Rebellion`. `document.title` must also contain it. |
| `faction-select`   | Container shown on the select screen.                                           |
| `faction-imperial` | Button. Selects Imperial as the player side; sets `aria-pressed="true"` on itself. |
| `faction-traitor`  | Button. Selects Traitor as the player side; sets `aria-pressed="true"` on itself. |
| `start-battle`     | Button. Disabled until a faction is chosen. Starts the battle.                   |

### 2.2 Battle screen

| testid                    | Element                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `board`                   | The play area. Shows the whole 60 x 40 board without scrolling inside it.                                     |
| `ship-<unitId>`           | One token per unit, `unitId` from `rules/fleets.json` (`ship-imp-bs`, `ship-tra-esc`, ...). Attributes: `data-faction="imperial\|traitor"`, `data-destroyed="true\|false"`. Must be visible and clickable at its centre while the unit is not destroyed. |
| `turn-counter`            | Visible text containing `Turn <n>` where `<n>` is the current turn (1-6).                                     |
| `cmd-forward`             | Button. Moves the active unit 1 unit straight ahead (RULES 4.1).                                              |
| `cmd-turn-port`           | Button. Turns the active unit 45° to port (RULES 4.3).                                                        |
| `cmd-turn-starboard`      | Button. Turns the active unit 45° to starboard.                                                               |
| `cmd-fire`                | Button. Fires every unfired, working weapon of the active unit that has the selected target in arc and range (RULES 6). |
| `end-activation`          | Button. Ends the active unit's activation (auto-completing the minimum move, RULES 4.2).                      |
| `order-all-ahead-full`    | Button. Attempts the order (RULES 5).                                                                         |
| `order-come-to-new-heading` | Button. Attempts the order.                                                                                 |
| `order-lock-on`           | Button. Attempts the order.                                                                                   |
| `order-brace`             | Button. Attempts Brace for Impact.                                                                            |
| `dice-tray`               | Always visible during the battle. Shows the dice of the most recent roll.                                     |
| `die`                     | Inside `dice-tray`: one element per die of the most recent roll. `data-value="1".."6"` holds the final value once settled. While animating it has `data-rolling="true"`; when settled `data-rolling` is absent or `"false"`. |
| `combat-log`              | Visible, scrollable log of game events.                                                                       |
| `log-entry`               | Inside `combat-log`: one element per log line.                                                                |

**Every** roll goes through the dice tray: initiative (rolled when each turn starts, including
turn 1 right after `start-battle`), order tests, battery and lance attacks, re-rolls, criticals,
Brace saves, fires, repairs and destruction rolls. At normal speed each roll animates for
**300 to 1500 ms** with `data-rolling="true"` before it settles; with `fast=1` for at most 100 ms.
Every attack also adds at least one `log-entry` naming the shooter, the target and the outcome.

Command buttons are enabled exactly when the action is legal for the player's active unit, and
disabled otherwise (including during the AI's activations). Specifically:

- `cmd-forward`: the unit has moved less than its current max move, has not fired, and the step stays on the board.
- `cmd-turn-port` / `cmd-turn-starboard`: a turn is allowed now (RULES 4.3, 5) and the unit has not fired.
- `cmd-fire`: a target is selected, the unit has met its minimum move (RULES 4.2), and at least one unfired working weapon can fire at that target.
- `order-*`: the unit has not moved, turned or attempted an order this activation (and for `order-brace`, it has not fired).
- `end-activation`: the player has an active unit.

### 2.3 Pointer semantics on ship tokens

When it is the player's activation and no player unit is active, clicking (or tapping) an
**own, unactivated** ship token activates that unit. While a player unit is active, clicking an
**enemy** ship token selects it as the target. Other clicks on tokens may show info but must not
change game state.

Tokens that can be clicked right now (own unactivated units, enemy targets) should be drawn above
other tokens when they overlap.

### 2.4 Result screen

| testid          | Element                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------- |
| `result-screen` | Shown when the game ends (RULES 9). Attribute `data-result="victory\|defeat\|draw"` from the player's point of view, plus visible text saying so. |
| `restart`       | Button on the result screen. Returns to the faction select screen with a fresh game using the same seed. |

### 2.5 Layout

At a 390 x 844 CSS-pixel touch viewport the page must not scroll horizontally, the whole board
and every ship token must lie inside the viewport width, and every command button must be at
least 32 x 32 CSS pixels. Vertical page scrolling is allowed.

## 3. `window.__voidwar` (read-only snapshot)

Expose the current game state for **assertions only**. Tests never write to it; writing to it must
not change the game (return a fresh copy from a getter, or replace a frozen object on every
change). It must be up to date by the next animation frame after any state change.

```ts
type Faction = 'imperial' | 'traitor';

interface VoidWarSnapshot {
  version: 1;
  seed: string; // the seed in use, as a string
  screen: 'select' | 'battle' | 'result';
  playerFaction: Faction | null; // null on the select screen
  aiFaction: Faction | null;
  turn: number; // 0 on the select screen, else 1..6
  initiative: Faction | null; // side with initiative this turn
  activeSide: Faction | null; // side whose activation is current or awaited; null in the end phase and on the result screen
  activeShipId: string | null; // unit id currently activating, null while a side must pick one
  phase: 'pick' | 'move' | 'shoot' | 'end-phase' | null; // null outside the battle screen
  targetId: string | null; // currently selected target of the player's active unit
  busy: boolean; // true while animations or the AI run and player input is ignored
  ships: ShipSnapshot[]; // every unit of both fleets, in fleets.json order (Imperial first)
  rolls: number; // total number of individual d6 rolled this game
  log: string[]; // combat log lines, oldest first
  result: 'victory' | 'defeat' | 'draw' | null; // player's point of view
  score: { imperial: number; traitor: number } | null; // victory points once the game ends
}

interface ShipSnapshot {
  id: string; // unit id from fleets.json
  classId: string;
  faction: Faction;
  x: number; // board units, RULES 1.1
  y: number;
  heading: number; // 0..315, RULES 1.3
  hits: number; // current hits (escorts remaining for a squadron)
  maxHits: number;
  blastMarkers: number;
  crippled: boolean;
  destroyed: boolean;
  activated: boolean; // has activated this turn
  moved: number; // units moved in the current activation, 0 when not active
  criticals: string[]; // unrepaired criticals: 'fire' | 'engines' | 'weapons' | 'bridge' | 'hull-breach'
}
```

`phase` meanings: `pick` = the `activeSide` must choose a unit to activate; `move` = the active unit
may still move, turn or attempt an order; `shoot` = the active unit has fired at least once (it
can no longer move); `end-phase` = the end phase is resolving.

When `busy` is `false`, `screen` is `'battle'`, `activeSide === playerFaction` and `phase` is
`pick`, `move` or `shoot`, the game is waiting for the player. The AI must never wait for input:
whenever it is the AI's activation, it acts on its own.
