# AI Data Slate Arena — PLAN v2 ("Fleet Command")

Status: drafted 2026-12-20, replaces the v1 plan. v1 (Void War Rebellion) is kept in the repo as
a legacy bake-off and as the floor anchor for v2 judging.

## Status, 2026-12-21: wave 1 published, no ranking

All eight cards have landed. The five contestant entries, the `legacy` anchor and the broken
fixture are on the live site with their gates, evidence, pair matrix, records and trust report.
**The site publishes no ranking for wave 1**, because the floor check failed (RESULTS.md has the
numbers). Nothing was re-fitted, re-labelled or presented as a ranking after the fact. The
entries are listed alphabetically with their judged records, and the human ballot is open at
`/vote/` (ballots arrive as GitHub issues labelled `ballot`; `tools/judge/README.md` shows how to
ingest them).

**The floor rule was mis-specified by the coordinator, and this is a plan error, not a judging
fault.** It required the `legacy` anchor to sit below every entry. That included the small local
`qwen` entry, which was itself in the roster as a low anchor. `legacy` was built by a frontier
model under the v1 spec, and it beat `qwen` 3-0 with consistent judge reasons. That is not
evidence of broken judging; the rule asked for an ordering nobody had a reason to expect. The
correction is a wave-2 change, written into JUDGING.md **before any wave-2 run** and never applied
back to wave 1: the floor check is (a) the broken fixture is last, and (b) `legacy` is below
every entry declared in advance as a frontier entry. Entries declared in advance as low anchors
are exempt. Each entry's role (frontier or low anchor) is written into the roster before runs
start.

### Wave-2 follow-ups

- **Floor rule** as above, in JUDGING.md and in the roster, before any run.
- **Second seed per model**, then more models (Sonnet, DeepSeek, a second local model). One run
  per model cannot separate a model from its luck.
- **Judges must not see the playtester's bug list verbatim.** Three judges repeating one
  playtester's softlock report is one observation, not three. Give them the frames and the
  playtest outcome, not the playtester's prose.
- **`legacy` is identifiable.** It has no attract video. Give it one, or strip videos from every
  packet, so the anchor is not recognisable as the odd one out.
- **The OpenAI seat**: its image access failed in its read-only sandbox (it could not view some
  images), and it showed a 30-point self-preference gap in the trust report. Fix the sandbox and
  re-measure before its verdicts carry weight.
- **Word-limit failures on the Anthropic seat**: one verdict was missing. Tighten the prompt and
  re-run the seat.
- **A judge seat from a family with no contestant**, if one is available. Today every judge family
  is also a contestant family, so self-preference can only be measured, not removed.
- **Entries run in a sandboxed iframe (opaque origin)**: Vite's `crossorigin` module scripts need
  the host to send CORS headers. GitHub Pages does; a plain static preview does not, so
  `npm run e2e:live` is the check that matters for entry pages.

## Why v1 stalled

v1 shipped everything it planned and still produced nothing worth showing. The causes are in the
design, not in the contestants.

1. **The task had no ceiling.** `RULES.md`, `fleets.json` and `CONTRACT.md` fixed the rules, the
   stats, the fleets (3 units a side), the board (empty, no terrain), the game length (6 turns)
   and even the controls. All three contestants built the same small game. An older or smaller
   model could have passed it too, so the bake-off could not show what a frontier model adds.
2. **The contract dictated bad UX.** It required one `<button>` per action (`cmd-forward` moves
   one unit per click, `cmd-turn-port`, ...). Every build is therefore a board with a panel of
   disabled web buttons. Contestants were not allowed to design the interaction.
3. **The rubric paid for compliance.** Acceptance 30 + fidelity 20 + code 10 = 60 points for
   following the spec. Visual was 10, feel 15. Nothing measured whether the game was fun.
4. **The scores did not discriminate.** Results were 94.3 / 95.8 / 97.8. One LLM judge read the
   source and awarded near-full marks everywhere. A scale on which everything scores 9.5 is not
   measuring.
5. **Teaching to the test.** The acceptance suite was in the repo and contestants read it before
   writing code (see `transcripts/claude-code.md`, step 7).
6. **Contestants were not comparable.** Three different harnesses, one of them on a routed model
   alias, one with no receipts. It compared setups, not models.
7. **The site hid the work.** A CRT-styled grid of small iframes. The playtest screenshots were
   all taken in an idle state (no ship selected, every button disabled) and were never published.

## What the outside benches do

- **single-html-game-bench** (chojondocho): one short, open, ambitious prompt ("3D horror game
  ... Game of the Year quality"), zero-shot, single HTML file, 23 model/client entries hosted as
  playable pages, ranked by one person's hands-on play. The lesson: an open brief with a very
  high ceiling separates models widely, and playable links are the whole product.
- **WebDev Arena** (LMArena): user prompt, two anonymous models build an app, the user plays both
  and votes; ranking by Bradley-Terry over pairwise votes. Game development is about 12% of its
  prompts. The lesson: blind pairwise preference is the measure, not a rubric total.
- **Design Arena**: the same pairwise/Elo idea with a dedicated games category and separate
  boards for models, builder tools and agents. The lesson: label model and harness separately.

None of them tests a game with a DOM contract or scores code quality. They constrain packaging and
judge the result by playing it.

## v2 in one paragraph

Give every contestant the same open creative brief — *build the best tabletop space fleet battle
game you can in the time box* — with rules, art, controls and scope left to the contestant.
Constrain only the packaging and one tiny runtime hook. Capture the same evidence from every
entry automatically, have an agent play each one blind, then rank entries by **blind pairwise
preference** (a multi-family judge panel plus human votes) with a Bradley-Terry rating and
confidence intervals. Present it on a showcase site that leads with video and a play button.

## Design rules

| v1 | v2 |
| --- | --- |
| Fixed rules, stats, fleets | Contestant designs the game; brief gives pillars and a depth ladder |
| `data-testid` contract with ~25 hooks | One hook: `window.__arena.getState()` plus `?attract=1` and `?seed=` |
| Acceptance suite in the repo | Gates only (builds, loads, no errors, no network, attract finishes) |
| 100-point rubric, one judge | Blind pairwise, 3 judge families + humans, Bradley-Terry with CI |
| Source reading as fidelity check | Judges never see source or model names |
| 2 nudges, no time limit | Hard wall-clock box, no nudges (one build-error nudge, logged) |
| Mixed harnesses, routed alias | Each model in its vendor's own harness at top effort, both labelled |
| iframes in a grid | Video-first showcase, leaderboard, blind vote mode |

The **attract mode** requirement does three jobs: the gallery shows a live battle on every card,
the capture tool can record any entry without knowing its UI, and a game that can play itself to
a result has a working rules engine and AI.

## Files (all under the repo root)

- `bakeoffs/fleet-command/BRIEF.md` — the contestant prompt, given unchanged.
- `bakeoffs/fleet-command/HARNESS.md` — packaging and runtime contract.
- `bakeoffs/fleet-command/JUDGING.md` — gates, evidence, playtest, pairwise, rating.
- `demos/fleet-<id>/` — one entry per contestant (own `package.json`, built to `dist/`).
- `tools/capture/` — gates + evidence capture (Playwright).
- `tools/judge/` — pair packets, verdict ingest, Bradley-Terry, leaderboard.
- `bakeoffs/fleet-command/evidence/<slug>/` — gates.json, poster, attract video, shots, playtest.
- `bakeoffs/fleet-command/judging/` — pairs, verdicts, ballots, `leaderboard.json`.
- `site/` — showcase shell (redesigned).

## Roster, wave 1

Subscription or local routes only, so no metered API spend. One run each.

| id | Model | Harness | Why |
| --- | --- | --- | --- |
| `fable` | Claude Fable 5.2 | Claude Code | headline frontier |
| `opus` | Claude Opus 5.5 | Claude Code | same harness, previous tier |
| `astra` | GPT-6.2 Astra | Codex CLI | other frontier family |
| `neon` | Gemini 4 Neon | Antigravity CLI | other frontier family |
| `qwen` | Qwen4-35B (local) | Hermes worker | small-model anchor |
| `legacy` | v1 `void-war-claude-code` | — | floor anchor, not re-run |

Time box: 60 minutes wall clock per contestant, enforced by the runner. Wave 2 (after wave 1 is
judged): a second seed per model, plus Sonnet, DeepSeek and a second local model.

## Does the judging work? (the check before trusting any ranking)

The pipeline must place `legacy` and a deliberately broken fixture at the bottom, and its judges
must agree with each other more often than chance. If the frontier entries cannot be separated
from `legacy`, the brief or the judging is wrong and the result is published as "no separation",
not as a ranking.

## Cards

| # | Card | Owns | Depends |
| --- | --- | --- | --- |
| 1 | Land v2 plan + spec pack | `PLAN.md`, `README.md`, `bakeoffs/fleet-command/*.md` | — |
| 2 | Capture + gates tool, reference entry, broken fixture | `tools/capture/**`, `demos/fleet-reference/**` | 1 |
| 3 | Judge tool: packets, verdict ingest, Bradley-Terry | `tools/judge/**` | 1 |
| 4 | Showcase site redesign | `site/**`, `schema/**`, `scripts/**`, `e2e/**` | 1 |
| 5a–e | Contestant runs (fable, opus, astra, neon, qwen) | `demos/fleet-<id>/**` | 1, 2 |
| 6 | Evidence capture + blind agent playtest for all entries | `bakeoffs/fleet-command/evidence/**` | 5a–e |
| 7 | Judge panel run, leaderboard, RESULTS.md | `bakeoffs/fleet-command/judging/**` | 3, 6 |
| 8 | Publish, live check, human vote open | — | 4, 7 |

## Non-goals

Multiplayer, accounts, a backend, server-side vote storage, scoring code quality.
