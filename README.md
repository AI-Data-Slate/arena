# AI Data Slate Arena

A public static site at **[https://ai-data-slate.github.io/arena/](https://ai-data-slate.github.io/arena/)**
that showcases TypeScript UI demos built by AI Data Slate's agents. Every demo ships with receipts:
the model and harness that built it, wall time, tokens and cost where known, the prompt, and the
transcript. It works like a model leaderboard, except every entry is one of our own builds.

The arena runs **bake-offs**. v2 is the **Fleet Command** bake-off: every contestant gets the same
open brief (build the best tabletop space fleet battle game you can in 60 minutes, writing your own
rules), must meet a thin harness contract so the entry can be built, hosted and recorded, passes
automated gates, and is then judged by blind pairwise comparison ("which would you rather keep
playing and show to a friend?"). See [PLAN.md](PLAN.md) for the v2 plan.

**Status (2026-12-21):** wave 1 of Fleet Command is published. Five entries, the `legacy` anchor and a
broken fixture were judged, but the judging's floor check failed, so the site shows each entry's judged
record, the pair matrix and the trust report and **publishes no ranking**. The reason, and what changes
for wave 2, is in the status section of [PLAN.md](PLAN.md). Human voting is open at `/vote/`.

**Void War Rebellion** is the legacy v1 bake-off: a fixed spec built by three model/harness
contestants and scored against a rubric. It stays in the repo and on the site; the v1 plan is
archived at [docs/PLAN-v1.md](docs/PLAN-v1.md) and the judged scores are in
[bakeoffs/void-war/RESULTS.md](bakeoffs/void-war/RESULTS.md).

## What's here

| Path | What it is |
| --- | --- |
| `site/` | The arena showcase (Vite + TS): home, bake-off leaderboard, entry page, vote mode and the legacy v1 view. `site/fixtures/` holds invented sample data used only while no real judging output exists; the live build uses real data and no fixtures. |
| `demos/<slug>/` | One self-contained Vite TS demo app. `demos/void-war-*` are the three contestant builds. |
| `demos/<slug>/demo.json` | Manifest: metadata, receipts, scores and tags. Validated against `schema/demo.schema.json`. |
| `bakeoffs/void-war/` | Shared PROMPT.md, testid CONTRACT.md, acceptance suite, RUBRIC.md and RESULTS.md. |
| `rules/` | Void War Rules v0.1 (CC BY 4.0) and the shared `fleets.json` stats. |
| `e2e/`, `tests/` | Shell e2e (local preview) and unit tests; `e2e/live/` smokes the deployed Pages site. |

The site is a dark editorial showcase that leads with the games (Inter for text, Cinzel for display,
brass and ice-blue accents). Contestant demos choose their own art. Fonts are self-hosted OFL files in
`site/src/fonts/`. `npm run fixtures` regenerates the sample data; `npm run screenshots -- --docs`
writes full-page shots of the built site to `shots/site/` and `docs/site-shots/`.

## Development

Requires Node 20+ (Node LTS recommended) and npm.

```sh
npm ci
npm run check          # lint, typecheck, unit tests, manifest validation, build, local e2e, acceptance fixture
npm run --workspace @arena/site dev   # start the site dev server
npm run e2e:live       # Playwright smoke against the live Pages URL (set ARENA_LIVE_URL to override)
```

Builds are base-aware. `VITE_BASE` defaults to `/` locally and is `/arena/` on Pages:

```sh
VITE_BASE=/arena/ npm run build
VITE_BASE=/arena/ npm run e2e
```

`npm run build` runs Vite for `site/` and every `demos/*/` package that has a `demo.json`, writing
`dist/` plus a `dist/demos.json` index. Pushes to `main` deploy `dist/` to Pages via
`.github/workflows/pages.yml`; CI (`.github/workflows/ci.yml`) runs `npm run check`.

## Add a demo

1. Create `demos/<slug>/` with a Vite `package.json`, `index.html` and TS source. Use a lowercase,
   hyphenated slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`). `demos/_example/` is the minimal starting point.
2. Add `demo.json` matching [`schema/demo.schema.json`](schema/demo.schema.json): title, slug,
   family, model, harness, route, date, prompt_ref, receipts (wall_minutes, tokens_in, tokens_out,
   cost_usd, transcript_ref, nudges), scores and tags. `npm run validate` checks it in CI.
3. For a bake-off entry, add the tag `bakeoff:<id>` (e.g. `bakeoff:void-war`) so the compare page
   picks it up. Keep the receipts honest — they're shown on the demo page and in the scorecard.
4. Run `npm run check`, then commit and open a PR. Build and deploy happen from `main`.

Demo apps may import the shared theme from `site/src/theme.css` and use the self-hosted fonts.

## Run a bake-off

### v2: Fleet Command

The Fleet Command spec pack lives in `bakeoffs/fleet-command/`:

- [BRIEF.md](bakeoffs/fleet-command/BRIEF.md): the open brief given unchanged to every contestant.
  It names the genre pillars and leaves rules, art and structure to the contestant.
- [HARNESS.md](bakeoffs/fleet-command/HARNESS.md): the harness contract. Packaging under
  `demos/fleet-<id>/`, the `attract=1` and `seed=` URL parameters, the read-only `window.__arena`
  hook, and the automated gates (`npm run gates -- fleet-<id>`).
- [JUDGING.md](bakeoffs/fleet-command/JUDGING.md): codenames, captured evidence, blind playtests,
  blind pairwise judging, human votes, rating and the trustworthiness check.
- [RUNNER.md](bakeoffs/fleet-command/RUNNER.md): the runner procedure for a contestant session,
  and section 5, the review scope for contestant PRs.

In short: contestants build from the open brief, entries must pass the gates, and judging is blind
and pairwise. Some of the tooling described there (gates, capture, runner) is landed by later
cards and may not exist in the repo yet; see [PLAN.md](PLAN.md) for the card list.

### v1 (legacy): Void War

The Void War bake-off is the legacy reference:

1. Put the fixed spec in `bakeoffs/<id>/PROMPT.md` and the required DOM hooks in `CONTRACT.md`.
   Every contestant gets the same prompt, `rules/RULES.md` and `rules/fleets.json`, a fresh demo
   directory, and the same number of follow-up nudges (recorded in receipts).
2. Each contestant builds independently. The card worker runs the harness only; it never edits
   contestant code by hand.
3. Run the black-box acceptance suite against a built demo:
   `DEMO_SLUG=void-war-<id> npm run acceptance`. It drives real pointer/touch/keyboard input via
   the `data-testid` contract and reads `window.__voidwar` only for results.
4. Playtest with real input (one game per faction, no `fast=1`), check mobile, review source
   against the rules, then score with `RUBRIC.md` and publish `RESULTS.md`. Write the scores into
   each `demo.json` (`total` out of 100, `overall` out of 10) — the arena pages read them from
   there, not from RESULTS.md.

## Live check

`npm run e2e:live` runs the Playwright suite against the deployed Pages site: manifest, gallery and
filters, bake-off page with three contestant iframes, each Void War demo's select screen and a real
click into battle, console errors, and the `/arena/` subpath. Use `ARENA_LIVE_URL` to point it at a
different deployment. The suite is live-only — `npm run check` uses the local preview so CI stays
deterministic.

## License

- Code: MIT (see [LICENSE](LICENSE)).
- Void War Rules text (`rules/`): CC BY 4.0, with attribution to "Void War Rules v0.1, AI Data Slate".
- `bakeoffs/void-war/PROMPT.md`, RUBRIC.md and RESULTS.md document our own v1 bake-off process;
  `PLAN.md` and `bakeoffs/fleet-command/` document the v2 process.
- Fonts: SIL Open Font License (see `site/src/fonts/README.md`).
- Void War Rebellion is an original game. It is not affiliated with or endorsed by Games Workshop
  and uses none of its rules text, names or assets.
