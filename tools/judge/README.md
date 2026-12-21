# @arena/judge

Offline, model-agnostic judging for the Fleet Command bake-off (contract: `bakeoffs/fleet-command/JUDGING.md`
sections 1 and 4-7). It makes no model calls. A later card runs the judges: they read packets and write verdict files.

```sh
npm run --workspace @arena/judge codenames -- --bakeoff bakeoffs/fleet-command
npm run --workspace @arena/judge packets   -- --bakeoff bakeoffs/fleet-command [--seed S] [--force] [--no-frames]
npm run --workspace @arena/judge ingest    -- --bakeoff bakeoffs/fleet-command
npm run --workspace @arena/judge rate      -- --bakeoff bakeoffs/fleet-command [--seed S] [--bootstrap 1000] [--reveal]
npm run --workspace @arena/judge trust     -- --bakeoff bakeoffs/fleet-command   # exit 1 if the floor check fails
```

`--bakeoff` defaults to `bakeoffs/fleet-command`, resolved from the directory `npm` was started in.
`npm run --workspace @arena/judge example` regenerates `example/`. Tests: `npx vitest run tools/judge`.

## Layout (all under `<bakeoff>/`)

| Path | Written by | Contents |
| --- | --- | --- |
| `judging/entries.json` | you | `[{ "slug", "model", "harness", "family", "role", "status", "receipts" }]`. `role` is `contestant` (default), `anchor` (legacy) or `broken` (the broken fixture); `status: "did-not-finish"` loses every pair without a judge call. Never copied into packets. |
| `judging/codenames.json` | `codenames` | `{ "<slug>": "<codename>" }`. Existing entries are never reassigned. |
| `evidence/<codename>/` | capture tool | `gates.json`, `attract.webm`, `shots/*.png` (six), `playtest.json`, `playtest/*.png`. |
| `judging/packets/<pair>__seat<n>.json` | `packets` | One packet per pair and judge seat (3 seats). Plus `JUDGE_PROMPT.md`. |
| `judging/frames/<codename>/frame-1..8.png` | `packets` | 8 frames sampled evenly from `attract.webm` (needs `ffmpeg`, skipped with a warning without it). |
| `judging/verdicts/*.json` | judges | One verdict per file. |
| `judging/ballots/*.json` | site export | One human ballot per file. |
| `judging/families.json` | you, at reveal | `{ "judges": { "<judge id>": "<family>" }, "entries": { "<slug or codename>": "<family>" } }`. |
| `judging/leaderboard.json` | `rate` | See below. |
| `judging/trust.json`, `trust.md` | `trust` | The section 7 report; `trust.md` is the fragment for `RESULTS.md`. |

A pair id is the two codenames sorted alphabetically and joined with `__` (`kestrel__marlin`).

## Packet

```json
{
  "pair": "kestrel__marlin",
  "seat": 1,
  "order": ["marlin", "kestrel"],
  "orderSeed": "<seed>:kestrel__marlin:1",
  "question": "Which would you rather keep playing and show to a friend?",
  "sides": {
    "A": {
      "codename": "marlin",
      "shots": ["evidence/marlin/shots/first-screen.png"],
      "video": "evidence/marlin/attract.webm",
      "frames": ["judging/frames/marlin/frame-1.png"],
      "playtestShots": ["evidence/marlin/playtest/play-01.png"],
      "playtest": {},
      "gates": { "build": true }
    },
    "B": {}
  }
}
```

`order` is `[side A, side B]`, drawn from a seeded RNG per pair and seat and recorded. All paths are relative to the
bakeoff directory. `packets` does not write a packet if any slug, model, harness or family string from
`entries.json` appears in its text values as a whole token (case-insensitive; "ern" does not match "concern"). Such
packets are listed as `BLOCKED` with the leaked strings, the other packets are still written, and the command exits 1,
so scrub the evidence and rerun. The fixed `JUDGE_PROMPT.md` holds no evidence, so a clash there is only a warning.
Packets carry no role or anchor marker. Existing packets are kept unless `--force`, so recorded orders stay valid.
Name each verdict file `<pair>__seat<n>.json`, after its packet.

## Human ballots from GitHub issues

Vote mode (`/vote/` on the site) never writes to the repository. A voter's browser keeps their votes in
`localStorage` and, on "Submit ballot", opens a prefilled new-issue page on `AI-Data-Slate/arena` with the label
`ballot`. The issue body is a short sentence and one fenced `json` block:

```json
{ "schema": "arena-ballot/1", "bakeoff": "fleet-command", "votes": [
  { "pair": "finch__otter", "order": ["otter", "finch"], "overall": "A",
    "axes": { "fun": "A", "look": "B", "juice": "A", "clarity": "tie", "ambition": "A" }, "at": "2026-12-21T18:04:11Z" } ] }
```

`order` is the A/B order the voter saw (side A first), so position effects can be measured. Only codenames appear.
To fold the submitted ballots into the human board:

```sh
gh issue list -R AI-Data-Slate/arena --label ballot --state all --limit 1000 \
  --json number,body > /tmp/ballot-issues.json
npm run --workspace @arena/judge ballots -- --bakeoff bakeoffs/fleet-command --from /tmp/ballot-issues.json
npm run --workspace @arena/judge ingest  -- --bakeoff bakeoffs/fleet-command   # validates every ballot file
npm run --workspace @arena/judge rate    -- --bakeoff bakeoffs/fleet-command --reveal
npm run --workspace @arena/judge trust   -- --bakeoff bakeoffs/fleet-command
```

`ballots` writes one file per voter and pair into `judging/ballots/` as `issue-<number>__<pair>.json` with
`voter: "issue-<number>"` (the GitHub login is never copied, so the board cannot be tied to an account). If one issue
holds two votes on the same pair, the later one is kept, because `ingest` allows one ballot per voter and pair. Issues
that are not an `arena-ballot/1` for this bake-off are listed as `SKIPPED` and left alone. Nothing is trusted at this
step: `ingest` still rejects any file with a bad schema, an unknown codename, a pair that does not match its `order`,
or an over-long reason, and `rate` refuses to run while any file is rejected. Review the rejected list and delete or
fix those files (issues are public, so anyone can submit one) before rating. The human board becomes the headline once
there are 30 human votes covering every entry. Commit `judging/ballots/` with the regenerated `leaderboard.json`,
`trust.json` and `RESULTS.md`, so the published numbers can be reproduced from the repository alone.

## Verdict (`judging/verdicts/*.json`)

```json
{
  "pair": "kestrel__marlin",
  "judge": "<judge id>",
  "seat": 1,
  "order": ["marlin", "kestrel"],
  "overall": "A",
  "axes": { "fun": "A", "look": "B", "juice": "A", "clarity": "tie", "ambition": "A" },
  "reason": "at most 80 words, about what is on screen"
}
```

`overall` and each axis are `A`, `B` or `tie`. `seat` is optional; when present `order` must equal that packet's
recorded order, otherwise it must equal one of the pair's packets. A ballot is the same with `voter` instead of `judge`, no `seat`,
and an optional `reason`. `ingest` rejects files that fail the schema, name a different pair, have a
wrong order, an over-long reason, or duplicate a (pair, judge, seat), printing the file and the reason. `rate` and `trust`
refuse to run while any file is rejected (`rate --allow-rejected` overrides).

## `leaderboard.json`

```text
version, seed, bootstrap, revealed
headline        { board: "human" | "agent" | "agent_unflagged", reason }
published       false when the floor check failed: publish "no separation", not a ranking
floor           { passed, floor: [codename], bottom: [codename], message }
flaggedVerdicts count of verdicts where judge family == an entry's family (null without families.json)
entries         codename -> { role, gates }; with --reveal also slug, model, harness, family, receipts
boards          agent | agent_unflagged | human (each only when it has data):
  comparisons   number of verdicts or ballots in the board
  overall       [{ codename, rank, rating, low, high, notSeparatedWith: [codename] }]  best first
  axes          { fun, look, juice, clarity, ambition } each shaped like overall
  records       codename -> { wins, losses, ties }
  pairMatrix    pairMatrix[x][y] = { wins, losses, ties } of x against y
```

Ratings are Bradley-Terry strengths on a 1000-centred scale (400/ln 10 points per natural-log unit, mean log strength
at 1000). A tie counts as half a win each way, and every entry gets a small phantom average opponent so an entry that
only lost still gets a finite rating. `low`/`high` are the 2.5th and 97.5th percentiles of `--bootstrap` (default 1000)
seeded resamples of the verdicts. Entries whose intervals overlap list each other in `notSeparatedWith`: report them as
not separated. Did-not-finish entries get automatic losses (3 per opponent, judge `auto:seat<n>`) in the agent boards and
are left out of the floor check. Receipts are only written with `--reveal`.

The headline board is `human` once there are 30 human votes covering every entry; otherwise `agent_unflagged` when the
top place differs with flagged verdicts removed, otherwise `agent`.

## Trust report

Floor check (anchor and broken entries must hold the bottom places of the agent board), share of pairs where all three
judges agree, pairwise family agreement, side-A share of decisive verdicts (flagged as position bias when |z| > 2.58
and more than 5 points from 50%), self-preference per family (own-family judges against the other families on that
family's entries, flagged at a gap over 10 points and z > 2), and human agreement. The family sections need `families.json`.

## Example

`example/` is a complete synthetic bakeoff: 8 entries (one did-not-finish, the anchor, the broken fixture), evidence
placeholders, packets, simulated verdicts and the resulting `leaderboard.json` and `trust.json`. The site can build against
`example/judging/leaderboard.json`. `src/synth.ts` is the generator (known true strengths, per-judge noise, position bias,
self-preference).
