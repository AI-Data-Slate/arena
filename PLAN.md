# AI Data Slate Arena — PLAN

Status: approved 2026-12-05. MVP in progress. Nothing below is built yet unless the README says so.

## What this is
A public static site that shows TypeScript UI demos built by our AI agents. Every demo is tagged
with the model and harness that built it, plus receipts (wall time, tokens/cost where known, the
prompt used). It works like World of AI or LMArena, except it only holds our own demos.

The MVP is a **bake-off**: one fixed prompt and spec, built independently by 3 model/harness
contestants, shown side by side with a scorecard.

First demo: **Void War Rebellion**. It's a turn-based fleet battle in the style of tabletop
spaceship games: the Imperial fleet against the Traitor fleet, d6 dice, top-down 2D space.

## Rules source
- Battlefleet Gothic: Games Workshop copyright and trademarks. The free PDFs come with no reuse
  license, so we use nothing from them: no text, names or stat lines.
- Full Thrust (Cross Dimensions / Remixed): CC BY-NC-ND. "No Derivatives" rules out adapting it.
- No permissively licensed fleet ruleset fits, so we write our own **Void War Rules v0.1**
  (CC BY 4.0) from genre-standard mechanics. Game mechanics can't be copyrighted; text and names can.
- Naming stays generic: Imperial and Traitor are fine. Never use Imperium, Chaos, Gothic, Warp,
  Astartes, Lunar or any other Games Workshop term.

## Void War Rules v0.1 (sketch; card 2 finalizes it in `rules/RULES.md`)
- Map: 2D starfield of about 60x40 units. Optional planets and asteroid fields block line of sight;
  asteroids cost a hazard roll to enter.
- Ship classes: Escort squadron (x3), Cruiser, Battleship. Each ship has Hits, Speed, Turn
  (45°/90°), Shields, Armour (prow/flank/aft), weapon batteries (firepower, range, arcs) and lances.
- Turn order: initiative roll, then alternating ship activation:
  Move (at least half speed, turn within arc) → Shoot → End phase (fires burn, repair rolls).
- Special orders use a Leadership test (2d6 ≤ Ld): All Ahead Full, Come to New Heading, Lock On,
  Brace for Impact.
- Batteries roll firepower d6, adjusted for target aspect and range. A die hits when it rolls at
  least the facing armour. Shields soak the first hits and leave blast markers. Lances hit on 4+
  and ignore armour.
- A 6 on a hit also causes a critical: engines, weapons, bridge or fire. A ship at half Hits is
  crippled. A ship at 0 Hits becomes a drifting hulk or explodes (roll).
- Victory: destroy the enemy flagship, or hold more points after 6 turns.
- Factions: Imperial ships have armoured prows, heavy broadsides and a prow nova lance. Traitor
  ships are faster, with longer-range batteries, more lances and weaker prows.
- The player picks a side and the AI opponent plays the other. All dice come from a seeded RNG,
  so every battle can be replayed.

## Architecture
- Repo: `AI-Data-Slate/arena` (public), served from GitHub Pages via actions/deploy-pages,
  with `VITE_BASE` defaulting to `/` locally and `/arena/` on Pages.
- `site/`: the arena shell (Vite + TS). It has a gallery, filters by model/harness/demo family,
  a demo page (iframe plus metadata and receipts panel) and a bake-off compare page.
- `demos/<slug>/`: each demo is a self-contained Vite TS app built into `dist/demos/<slug>/`.
- `demos/<slug>/demo.json`: title, family, model, harness, route, date, prompt ref, receipts
  (wall time, tokens, cost, transcript ref) and scores. CI validates it against
  `schema/demo.schema.json`.
- `bakeoffs/void-war/`: PROMPT.md (identical for every contestant), ACCEPTANCE.md, a black-box
  Playwright acceptance suite that uses a required `data-testid` contract, RUBRIC.md and RESULTS.md.
- `rules/`: RULES.md (CC BY 4.0) plus `fleets.json` (ship stats and preset fleets) shared by all
  contestants.

## Bake-off contestants (MVP)
| id | Harness | Model | Billing |
|---|---|---|---|
| `hermes` | Hermes kanban coder worker | `smart-frontier-v2` route (DeepSeek V4 Pro → Sonnet) | switchyard |
| `claude-code` | Claude Code CLI, headless | Claude Opus latest | Anthropic sub/credits |
| `antigravity` | Antigravity CLI (`agy`), headless | Gemini (top tier) | Google AI Ultra sub |

Fairness rules:
- Every contestant gets the same PROMPT.md, rules and fleets data, a fresh empty `demos/void-war-<id>/`
  directory and one session with up to 2 follow-up nudges, all of which are logged.
- The card worker only runs the harness and records receipts. It never fixes contestant code by hand.
- Results are scored with the same acceptance suite plus a real-input playtest rubric.

## MVP must-haves
1. Arena shell, manifest schema and validator, Pages deploy, Playwright subpath smoke test.
2. Spec pack: rules, fleets, prompt, data-testid contract, acceptance suite, rubric.
3. Gallery and side-by-side bake-off compare page with receipts.
4. Three contestant builds of Void War Rebellion. Each one has faction pick, a playable battle
   with visible dice rolls, an AI opponent and a win/lose screen, and works on mobile and desktop.
5. Judged RESULTS.md and scores written into each demo.json.

## Non-goals (MVP)
Multiplayer, fleet builder, campaigns, ordnance/fighters/boarding, accounts, backend, voting.

## Visual direction (arena shell)
The look is a grimdark cogitator pict-display: phosphor-green on near-black CRT glass, scanlines,
riveted brass/gunmetal frame chrome. It matches the AI Data Slate look. Contestant demos may
choose their own art, but PROMPT.md asks for a grimdark sci-fi tabletop feel.

Tokens: `--bg #07090a`, `--glass #0c1410`, `--phosphor #39ff88`, `--phosphor-dim #1f8a4c`,
`--amber #ffb000`, `--alert #ff3b30`, `--brass #b08d57`, `--gunmetal #2a2f33`.
Fonts: "Share Tech Mono" for UI, "Cinzel" for titles (both are OFL Google Fonts, self-hosted).

## Cards
| # | Title | Depends | Assignee | Route |
|---|---|---|---|---|
| 1 | Scaffold: workspace, Vite/TS, lint, vitest, Playwright, CI + Pages, theme tokens, demo.json schema/validator, demo build discovery | - | coder-claude | smart-v2 |
| 2 | Void War spec pack: RULES.md, fleets.json, PROMPT.md, testid contract, acceptance suite, RUBRIC.md | 1 | planner-claude | smart-planner |
| 3 | Arena gallery + demo page + bake-off compare view | 1 | coder-claude | smart-v2 |
| 4a | Contestant build: hermes | 2 | coder-claude | smart-frontier-v2 (the contestant) |
| 4b | Contestant build: claude-code (worker runs `claude -p`) | 2 | coder-claude | smart-v2 |
| 4c | Contestant build: antigravity (worker runs `agy`) | 2 | coder-claude | smart-v2 |
| 5 | Judge + playtest QA: acceptance suite, real-input screenshots, RESULTS.md, scores | 3, 4a-c | coder-claude | smart-frontier-v2 |
| 6 | MVP integration, README, Pages live check | 5 | coder-claude | smart-v2 |

## Later
- More contestants (Codex, OpenCode, local inkling/qwen on Squig).
- Visitor voting.
- A Field Slate Short of the bake-off results.
- More demo families.
- Post-MVP consolidation and an ARCHITECTURE.md lock before feature waves start.

### Post-MVP integration follow-ups (2026-12-06)
- **Receipts gaps:** `void-war-hermes` reports `wall_minutes: 0` and zero tokens; both other
  contestants have complete receipts. Recover the Hermes wall time/token counts from its transcript
  and re-score receipts honestly, or document why they are unavailable. Antigravity has a
  subscription (no per-token cost) — make that explicit in the receipts panel.
- **Acceptance flake:** antigravity failed AC4 in 1 of 3 playtest runs (`RESULTS.md`). Investigate
  the race and harden the contestant or the suite before adding more bake-offs.
- **Live smoke coverage:** `e2e/live/` checks each demo's select screen and a click into battle.
  Extend it to play a full seeded game and assert the win/lose screen on the deployed site.
- **CI parity:** `npm run check` includes `acceptance:stub`, but CI runs only its first five steps.
  Either run the stub acceptance in CI or document why the fixture is local-only.
- **Deploy verification:** GitHub Pages redeploys on every push to `main`; the deploy is not
  instantaneous after a merge. `npm run e2e:live` is a post-merge check, but CI does not gate on it.
  Consider a live-status badge or a manual run after each judge merge.
- **Screenshots unused:** playtest PNGs live under `bakeoffs/void-war/shots/`, but no `demo.json`
  has a `shot:` tag and the build does not copy them into `dist/`, so the compare page shows live
  iframes only. Either publish a curated shot with a `shot:` tag and copy it into `dist/`, or move
  the PNGs out of the repo to keep it small.

