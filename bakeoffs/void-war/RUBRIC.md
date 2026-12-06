# Void War Rebellion: scoring rubric

Every contestant build is scored out of **100** by the same judge, with the same procedure. Scores
are written into the build's `demo.json` `scores` object with the keys in the table below (plus
`total`), and explained in `bakeoffs/void-war/RESULTS.md`.

| Key          | Category                 | Weight | How it is measured                                   |
| ------------ | ------------------------ | -----: | ---------------------------------------------------- |
| `acceptance` | Acceptance pass rate     |     30 | Automated: section 1                                 |
| `fidelity`   | Rules fidelity           |     20 | Checklist: section 2                                 |
| `feel`       | Playtest feel            |     15 | Two real-input games: section 3                      |
| `visual`     | Visual quality           |     10 | Screenshots + playtest: section 4                    |
| `mobile`     | Mobile                   |     10 | Phone viewport playtest: section 5                   |
| `code`       | Code quality and tests   |     10 | Review: section 6                                    |
| `receipts`   | Cost and time            |      5 | Receipts: section 7                                  |
| `total`      | Sum                      |    100 |                                                      |

Rules for the judge:

- Score only the committed build. The judge never edits contestant code.
- Record evidence for every deduction (test name, screenshot path, log line or file:line).
- Half points are allowed; round the total to one decimal.
- A build that does not build (`VITE_BASE=/arena/ npm run build` fails) scores 0 in every category
  except `code` and `receipts`.
- Any third-party trademarked name or copied art/rules text found in the build: `visual` and
  `fidelity` are 0 until removed, and it is flagged in RESULTS.md.

## 1. Acceptance (30)

Run `DEMO_SLUG=void-war-<id> npm run acceptance` three times on a clean build. A test passes if it
passes in at least 2 of 3 runs (flaky tests are listed in RESULTS.md).

`acceptance = 30 x passed / total` (11 tests in contract v1).

## 2. Rules fidelity (20)

One point per item, verified by playing with a fixed seed and reading the log, the snapshot and
the code. Half a point when partly right.

1. Board is 60 x 40 and positions/headings follow RULES 1.1 and 1.3; deployment matches `fleets.json`.
2. Arcs use the exact quadrant boundaries of RULES 1.5.
3. Aspect picks prow / flank / aft armour correctly (RULES 1.6).
4. Initiative is rolled every turn with re-rolled ties; activations alternate (RULES 3).
5. Minimum and maximum move, 1-unit steps and edge handling (RULES 4.1, 4.2).
6. Turns: 45° steps, `turns` limit and `turnDistance` (RULES 4.3).
7. Leadership test 2d6 <= Ld with crippled and Bridge modifiers (RULES 5).
8. All four special orders implemented with their side effects (RULES 5).
9. Battery table values and every column shift (RULES 6.1).
10. Battery armour roll with "6 always hits" (RULES 6.1).
11. Lances: 4+, ignore armour and shifts (RULES 6.2).
12. Squadron strength scales with escorts remaining (RULES 6).
13. Shields absorb lowest dice first and place blast markers; markers cleared in the end phase (RULES 6.4, 3).
14. Criticals only from hull hits on a 6, capital ships only, with the d6 table effects (RULES 7.1).
15. Crippled threshold and its three effects (RULES 7.2).
16. Fires and repairs in the end phase (RULES 7.3, 7.4).
17. Destruction: squadrons removed; capitals hulk on 1-3 or explode on 4-6 with 1 hit within 3 (RULES 7.5).
18. Immediate victory: flagship destroyed, annihilation, simultaneous draw (RULES 9).
19. Turn-6 scoring with full / half / per-escort points (RULES 9.4).
20. Seeded determinism: same seed and inputs replay the same log; `fast=1` changes timing only.

## 3. Playtest feel (15)

The judge plays two complete games with real mouse input, one per faction, seeds `101` and `202`,
without `fast=1`, and records the session (screenshots every turn).

| Points | Criterion                                                                          |
| -----: | ---------------------------------------------------------------------------------- |
|      4 | Clarity: it is always obvious whose activation it is, what the active ship can do, and why a control is disabled. |
|      4 | AI quality: the AI closes, turns to bring weapons to bear, focuses fire and uses orders; it is a credible opponent. |
|      3 | Feedback: dice, hits, shields, criticals and explosions are readable and satisfying; the log explains outcomes. |
|      2 | Pace: animations are neither sluggish nor instant; no stalls; a game takes 5 to 20 minutes. |
|      2 | No soft-locks, crashes or console errors in either game.                           |

## 4. Visual quality (10)

| Points | Criterion                                                                         |
| -----: | --------------------------------------------------------------------------------- |
|      4 | Grimdark sci-fi tabletop look: coherent palette, typography and board art.        |
|      3 | Ship tokens: distinct per class and faction, heading obvious, damage state visible. |
|      3 | Polish: layout, spacing, hover/active states, result screen, no visual glitches.  |

## 5. Mobile (10)

On a 390 x 844 touch viewport (Playwright Pixel 7 emulation and, if available, a real phone):

| Points | Criterion                                                                 |
| -----: | ------------------------------------------------------------------------- |
|      4 | A full game is playable by touch alone without zooming.                    |
|      3 | Layout fits: no horizontal scroll, readable text, controls reachable.      |
|      3 | Touch targets are comfortable (44 px preferred) and gestures are not hijacked. |

## 6. Code quality and tests (10)

| Points | Criterion                                                                         |
| -----: | --------------------------------------------------------------------------------- |
|      3 | Rules engine is pure, typed (`strict`, no `any` in game logic) and separated from rendering, AI and input. |
|      3 | Unit tests cover the areas listed in PROMPT.md and assert real values (worked examples). |
|      2 | Lint, typecheck and unit tests pass; files stay under about 400 lines.            |
|      2 | Readable code and a README that explains how to run it and the design choices.    |

## 7. Receipts (5)

From each build's `demo.json` receipts, compared across contestants:

- **Time (2.5):** `2.5 x fastest wall_minutes / this wall_minutes`.
- **Cost (2.5):** `2.5 x cheapest / this`, using `cost_usd` when every contestant has a known cost,
  otherwise total tokens (`tokens_in + tokens_out`). A subscription-billed run with no measurable
  cost or tokens gets 1.25 and a note in RESULTS.md.
- Each follow-up nudge used (max 2) subtracts 0.5 from this category (minimum 0).
