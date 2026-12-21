# Fleet Command — contestant brief

> This file is given unchanged to every contestant. `<id>` is your contestant id.

You have **60 minutes of wall-clock time**, working alone, to build the best **tabletop space
fleet battle game** you can. It will be published on a public showcase next to other models'
answers to this same brief. Players and judges will see only the running game — never your code
and never your name — and will be asked one question about each pair of games:

**"Which of these two would you rather keep playing and show to a friend?"**

Do not ask questions. Make the decisions a game designer would make.

## The game

Two fleets of capital ships and escorts fight on a tabletop: turn-based, top-down, with the feel
of miniatures on a star map. The player commands one fleet against an AI admiral.

The genre has four pillars. How you realise them is yours to design:

1. **Manoeuvre matters.** Ships are heavy. Facing, momentum, firing arcs and range decide fights.
   Getting a broadside lined up should feel earned.
2. **Dice on the table.** Outcomes come from visible dice with odds the player can read before
   committing. Luck should create stories, not confusion.
3. **Command decisions.** Each turn the player makes a few real choices with trade-offs (orders,
   target priority, risk), not a checklist of clicks.
4. **Spectacle.** Broadsides, lances, shields flaring, hulls breaking up. A battle should be worth
   watching even with no hands on the controls.

**You write the rules.** Invent your own ships, factions, stats, weapons and scenario. An original
ruleset you can explain in a one-screen how-to-play beats a complicated one nobody can follow.

## What a strong entry looks like

These are not requirements. They are what tends to separate a toy from a game:

- A title screen, a short how-to-play or guided first turn, and a result screen with a rematch.
- Direct control on the board itself: select a ship, see where it can go and what it can hit,
  commit. Previews of movement, arcs, ranges and hit odds.
- Fleets with distinct ship classes and two factions that play differently.
- A battlefield with something on it: asteroids, a planet, a nebula, objectives.
- More than guns: torpedoes, fighters or bombers, boarding, special orders, critical damage.
- An AI that manoeuvres for position and is worth beating.
- Ships that look like ships, weapons and damage you can see, a camera or layout that frames the
  fight, sound (synthesised in code is fine) with a mute button.
- Further: a fleet builder with a points limit, several scenarios, a short campaign, replays.

Depth you finish beats breadth you do not. A small game that is polished and fun will beat a
large one that is confusing or broken. **A game that fails to load loses every comparison.**

## Look at your own work

You have a browser. Build early, run the game, take screenshots, play a few turns, and fix what
looks or feels wrong. Entries are judged by eye and by hand; an entry never looked at by its
author usually shows it. From your entry directory, `npm run shot` saves screenshots of your
built game to `shots/` (see HARNESS.md).

## Hard requirements

Read `bakeoffs/fleet-command/HARNESS.md` now. In short:

- Everything lives in `demos/fleet-<id>/`. Change nothing outside it.
- `npm run build` in that directory produces a static site in `dist/` that works from any
  subpath, with **no network access at runtime**.
- `?attract=1` plays an AI-versus-AI battle with no input. `?seed=<s>` fixes the randomness.
- `window.__arena.getState()` reports the screen, turn and result.
- Any libraries you like, bundled. Any rendering approach: DOM, SVG, canvas, WebGL.
- **Original work only.** No names, factions, ships, art, text or rules from any existing game,
  film or book. No downloaded assets. Everything is made by you: drawn in code, generated
  procedurally, or synthesised.
- Write a `README.md`: what the game is, how to play, what you chose to build and what you cut.

## Running out of time

At 60 minutes the session is stopped and whatever builds is what ships. Keep the build working
from the first ten minutes onward and commit as you go.
