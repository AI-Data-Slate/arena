# Void War Rebellion — bake-off results

Judged 2026-12-06 by the arena judge (coder-claude). Three contestant builds of the same
`bakeoffs/void-war/PROMPT.md` spec, scored against `RUBRIC.md` out of 100. Every score below is
backed by a verified outcome: the black-box acceptance suite, a real-input playtest (two full
games per contestant, one per faction, seeds `101` and `202`, no `fast=1`), a mobile-viewport
playtest, and a source review of the rules engine. The judge did not edit any contestant code.

## Scores

| Contestant | Acceptance (30) | Fidelity (20) | Feel (15) | Visual (10) | Mobile (10) | Code (10) | Receipts (5) | **Total (100)** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| hermes | 30 | 20 | 15 | 9.5 | 9 | 9.5 | 1.25 | **94.3** |
| claude-code | 30 | 20 | 15 | 9.5 | 9 | 10 | 4.27 | **97.8** |
| antigravity | 30 | 20 | 14 | 9 | 9 | 10 | 3.75 | **95.8** |

`overall` (0–10, shown on the bake-off page) is `total / 10`: hermes 9.4, claude-code 9.8,
antigravity 9.6.

## Acceptance (30) — all three pass 11/11

`DEMO_SLUG=void-war-<id> npm run acceptance` was run three times per contestant on a clean build
(11 tests: AC1–AC9 desktop + mobile). A test passes if it passes in ≥2 of 3 runs.

| Contestant | Run 1 | Run 2 | Run 3 | Result |
| --- | ---: | ---: | ---: | --- |
| hermes | 11/11 | 11/11 | 11/11 | 11/11 |
| claude-code | 11/11 | 11/11 | 11/11 | 11/11 |
| antigravity | 11/11 | 11/11 | 10/11 (AC4 flake) | 11/11 |

**Flake noted:** antigravity's AC4 ("dice visibly animate, then settle") failed once in three runs.
At normal speed the turn-1 initiative roll settled before the test's `data-rolling="true"` assertion
ran, i.e. the dice animation is borderline-too-short for the contract's "300–1500 ms at normal
speed" expectation. It passed 2/3 runs, so it still counts as a pass, but it is a real pace finding
(see Feel below).

## Fidelity (20) — all three complete

Each of the 20 checklist items in `RUBRIC.md` §2 was verified by reading the engine source, the
worked-example unit tests, and the playtest log/snapshot. All three contestants implement the full
ruleset: 60×40 board and `fleets.json` deployment, exact quadrant arc boundaries (45°/315° prow,
135°/225° aft), aspect→armour mapping, per-turn initiative with re-rolled ties and alternating
activations, min/max move with 1-unit steps and edge waiver, 45° turns with `turns`/`turnDistance`,
2d6≤Ld leadership with crippled/Bridge modifiers, all four special orders, the exact battery table
and all five column shifts, "6 always hits", 4+ lances, squadron strength scaling, lowest-first
shield absorption with blast markers, capital-only criticals on a 6 with the d6 table, crippling and
its three effects, end-phase fires/repairs/blast clearing, hulk-vs-explode destruction with chained
explosions, immediate victory (flagship/annihilation/draw), turn-6 VP scoring, and seeded
determinism (AC7 + AI-determinism unit tests all pass).

No Games Workshop names or rules text appear in any build (searched for Imperium/Chaos/Warp/Gothic/
Lunar/Astartes/Battlefleet — zero matches). No `any` types in game logic. The only `Math.random()`
call in any build is antigravity's `generateFallbackSeed()`, used solely to pick a seed when `?seed=`
is absent — permitted by CONTRACT §1, not used for any game or AI decision.

Minor non-deducting observation: antigravity's `resolveSingleHullHit` skips the critical roll when a
hull hit drops a capital to 0 hits (the ship is destroyed and resolves its hulk/explode roll instead,
so a simultaneous critical has no further effect). Not a rules deviation in practice.

## Feel (15) — playtest

Two complete games per contestant were played with real mouse input (seeds `101` imperial, `202`
traitor, no `fast=1`), screenshots every key moment, zero console errors in all six games. The judge
played a deliberately naive strategy (steam ahead, fire nearest), so the player lost every game — the
point was to exercise the full loop, not to win.

| Contestant | Clarity (4) | AI (4) | Feedback (3) | Pace (2) | No soft-locks (2) | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| hermes | 4 | 4 | 3 | 2 | 2 | 15 |
| claude-code | 4 | 4 | 3 | 2 | 2 | 15 |
| antigravity | 4 | 4 | 2.5 | 1.5 | 2 | 14 |

- **Clarity** is strong in all three: the active side, phase, and why a control is disabled are
  always visible. hermes and claude-code additionally print an explicit "why disabled" hint line.
- **AI** is a credible opponent in all three: it closes, turns to bring weapons to bear, focuses
  fire, and uses special orders (verified in `ai.ts`/`ai/` source and the AI-determinism tests).
- **Feedback** is readable everywhere (dice tray + combat log). hermes and claude-code show
  illustrated dice and detailed per-shot logs. antigravity's dice are pipped but its combat log is
  more terse (fewer per-shot details than the other two), so it loses 0.5 here.
- **Pace**: no stalls or crashes in any game. antigravity loses 0.5 for its dice animation being
  borderline-too-short (the AC4 flake — the turn-1 initiative roll settled before the test's
  `data-rolling="true"` assertion ran), which is a distinct finding from the terse-log Feedback
  deduction above.

## Visual (10)

| Contestant | Grimdark (4) | Tokens (3) | Polish (3) | Total |
| --- | ---: | ---: | ---: | ---: |
| hermes | 4 | 3 | 2.5 | 9.5 |
| claude-code | 4 | 3 | 2.5 | 9.5 |
| antigravity | 4 | 3 | 2 | 9 |

All three deliver a coherent grimdark sci-fi tabletop look (phosphor/brass/gunmetal, starfield
board, serif titles + monospace readouts). Ship tokens are distinct per class and faction with
obvious heading and visible damage state (hits pips/bars, blast markers, critical badges). Polish
deductions are minor, each with a screenshot and source reference:

- **hermes** (−0.5): dashed selection rings crowd the token labels
  (`shots/void-war-hermes-imperial-3-mid-game.png`; `demos/void-war-hermes/src/style.css:252,258,333`).
- **claude-code** (−0.5): the combat log is clipped at the default viewport and its
  order-percentage labels are tiny (`shots/void-war-claude-code-imperial-3-mid-game.png`;
  `demos/void-war-claude-code/src/style.css:494-497` `max-height: 18rem; overflow-y: auto`,
  `demos/void-war-claude-code/src/ui/panel.ts:130`).
- **antigravity** (−1): on-board labels are small and its dimmed (disabled) controls are
  low-contrast (`shots/void-war-antigravity-imperial-3-mid-game.png`;
  `demos/void-war-antigravity/src/board.ts:321,339`, `demos/void-war-antigravity/src/style.css:44-45`
  `button:disabled { opacity: 0.38 }`).

## Mobile (10)

| Contestant | Touch playable (4) | Fits (3) | Targets (3) | Total |
| --- | ---: | ---: | ---: | ---: |
| hermes | 4 | 3 | 2 | 9 |
| claude-code | 4 | 3 | 2 | 9 |
| antigravity | 4 | 3 | 2 | 9 |

At a 390×844 touch viewport (Pixel 7 emulation), all three have zero horizontal scroll, the whole
board fits the viewport width, and a full activation is playable by touch alone (AC8/AC9 pass, plus
a judge tap-through). Command buttons are ≥32px (AC8). The shared deduction is ship-token hit
targets: the visible tokens are ~20–30px, below the 44px comfort guideline, so ship selection is the
fiddliest touch interaction in all three (see `shots/void-war-<demo>-mobile.png` for each).

## Code (10)

| Contestant | Pure engine (3) | Tests (3) | Lint/typecheck/<400 (2) | README (2) | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| hermes | 3 | 2.5 | 2 | 2 | 9.5 |
| claude-code | 3 | 3 | 2 | 2 | 10 |
| antigravity | 3 | 3 | 2 | 2 | 10 |

All three separate a pure, strict-typed, DOM-free rules engine from rendering/AI/input, with no
`any` in game logic. `npm run check` (lint + typecheck + test + validate + build + e2e + acceptance
stub) is green at the root. Unit-test depth differs:

- **claude-code**: 46 tests across `geometry`, `combat`, `damage`, `game` — the most thorough,
  built on the RULES.md worked examples.
- **antigravity**: 16 tests (`combat.test.ts`, `geometry.test.ts`) that assert the exact §6.5/§6.6
  worked examples, every battery-table row, column shifts, brace saves, criticals, destruction and
  VP scoring.
- **hermes**: 11 tests (`engine.test.ts`) covering RNG determinism, geometry, min-move, orders,
  lance hit targets, victory and AI determinism — solid but with fewer worked-example assertions
  than the other two (hence 2.5/3 on tests; `demos/void-war-hermes/src/engine.test.ts`).

## Receipts (5)

| Contestant | wall_minutes | tokens_in/out | cost_usd | Time (2.5) | Cost (2.5) | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| hermes | 0 (unrecorded) | 0/0 | 0 | 0 | 1.25 | 1.25 |
| claude-code | 21.8 | 11,873,124 / 204,428 | 9.34 | 1.77 | 2.5 | 4.27 |
| antigravity | 15.4 | 0/0 (subscription) | 0 | 2.5 | 1.25 | 3.75 |

- **Time** = `2.5 × fastest / this`. Fastest recorded wall time is antigravity (15.4 min).
  claude-code (21.8 min) → 1.77. hermes recorded no wall time (`wall_minutes: 0`), so it scores 0
  here — a receipts gap, not a speed claim.
- **Cost** = `2.5 × cheapest / this` using `cost_usd` when every contestant has a known cost,
  otherwise total tokens. Only claude-code has a measurable cost/tokens, so it is the cheapest
  measurable run (2.5). hermes and antigravity have no measurable cost or tokens, so each gets the
  1.25 floor per the rubric. Note the distinction: antigravity is genuinely subscription-billed
  (wall time recorded, no per-run cost/tokens), whereas hermes's receipts are entirely unrecorded
  (all zeros — no wall time, tokens or cost). hermes already scores 0 on time for that gap; for
  cost we apply the same 1.25 floor as a no-measurable-cost run so the three are judged on one
  scale.
- No contestant used a follow-up nudge (0 deductions).

## Receipts table (for the bake-off page)

| Contestant | Model | Harness | Minutes | Tokens in/out | Cost | Score |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| hermes | smart-frontier-v2 | hermes-agent | 0 | 0/0 | $0.00 | 9.4 / 10 |
| claude-code | claude-opus-5-5 | Claude Code (Claude Agent SDK) | 21.8 | 11,873,124/204,428 | $9.34 | 9.8 / 10 |
| antigravity | Gemini 4 Hydrogen | Antigravity CLI (agy) | 15.4 | 0/0 | $0.00 | 9.6 / 10 |

## Screenshots

Key-moment screenshots for every contestant and faction are in `bakeoffs/void-war/shots/`:

- `<demo>-<faction>-1-select.png` — faction select screen
- `<demo>-<faction>-2-battle-start.png` — battle start (turn 1)
- `<demo>-<faction>-3-mid-game.png` — mid-game (turn ≥2)
- `<demo>-<faction>-4-result.png` — result screen
- `<demo>-mobile.png` — 390×844 touch viewport

## Verdict

All three builds are complete, faithful, and playable. **claude-code** wins on code quality (the
most thorough worked-example test suite) and receipts (the only contestant with full receipts —
wall time, tokens and cost). **antigravity** is the fastest (15.4 min wall time) and near-tied on
code, but loses a little on feel (a dice-animation timing flake and a terse combat log) and
receipts (subscription-billed, no per-run cost). **hermes** is fully faithful and clean but is
docked for recording no wall time/tokens/cost in its receipts.
