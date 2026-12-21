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
