# Fleet Command — judging

The result is a ranking by **blind pairwise preference**, not a rubric total. Nobody who judges
sees source code, model names or harness names.

## 1. Codenames

Before any evidence is captured, each entry gets a random codename (`Entry Kestrel`, ...). The
mapping is written to `judging/codenames.json` and is not shown to playtesters or judges. All
evidence files, packets and verdicts use codenames. The site shows real names only after the
reveal (and never in vote mode).

## 2. Evidence (`tools/capture`)

Captured identically for every entry, from the built `dist/`, into
`bakeoffs/fleet-command/evidence/<codename>/`:

- `gates.json` — every gate in HARNESS.md section 4, plus the reported measurements.
- `attract.webm` — 60 s of `?attract=1&seed=show` at 1280x720, 8 MB at most.
- `poster.png` — the frame at 20 s.
- `shots/` — first screen, attract at 10 s, 30 s and 60 s, the result screen, and 390x844.

The `legacy` anchor has no attract mode. Its evidence is the stored v1 screenshots and it is
marked `"anchor": true`.

## 3. Blind playtest

A playtester agent plays each entry for **15 minutes** through a real browser using only what a
player has: the screen (screenshots) and mouse/keyboard input. No DOM queries, no
`window.__arena`, no source. It starts on the first screen with no instructions beyond "this is
a tabletop space fleet battle game; play it".

It writes `evidence/<codename>/playtest.json`:

```json
{
  "codename": "...",
  "minutes_played": 15,
  "reached_battle": true,
  "finished_a_battle": true,
  "understood_controls_after_minutes": 2.5,
  "softlocks": [],
  "bugs": ["..."],
  "moments": [{ "minute": 6, "shot": "play-06.png", "note": "..." }],
  "what_the_game_is": "three sentences in the playtester's words",
  "best_thing": "...",
  "worst_thing": "...",
  "axes": { "fun": 0, "look": 0, "juice": 0, "clarity": 0, "ambition": 0 }
}
```

Axes are 1–7 and are descriptive context for judges, not the score:

- **fun** — are there real decisions, and do you want another turn?
- **look** — art direction, ships, battlefield, typography, layout.
- **juice** — motion, weapon and damage effects, sound, feedback for every action.
- **clarity** — can a new player tell what to do, what is possible and what just happened?
- **ambition** — how much game is here and how much of it is finished.

At least 8 screenshots are taken during play, at moments of action (a ship selected, a shot
resolving, damage on screen), never only idle states. Every entry is playtested by the same
agent on the same model, and that model is not one of the contestants' families where avoidable.

## 4. Pairwise judging

Every pair of entries is judged. A **packet** for a pair holds, for each side under its codename:
the six evidence shots, 8 frames sampled from the attract video, the playtest JSON and its
screenshots, and the gates result. Side order (A/B) is randomised per judge and recorded.

Each packet goes to **three judges from different model families** (Anthropic, OpenAI, Google).
A judge returns:

```json
{
  "pair": "kestrel__marlin",
  "judge": "<judge id>",
  "order": ["kestrel", "marlin"],
  "overall": "A | B | tie",
  "axes": { "fun": "A", "look": "B", "juice": "A", "clarity": "tie", "ambition": "A" },
  "reason": "at most 80 words, about what is on screen"
}
```

The question for `overall` is the brief's question: *which would you rather keep playing and
show to a friend?*

Rules:

- An entry listed "did not finish" loses its comparisons without a judge call.
- After the reveal, verdicts where the judge and an entry share a model family are flagged.
  The leaderboard is computed twice — with and without flagged verdicts — and both are published.
  If they disagree on the top place, the version without flagged verdicts is the headline.

## 5. Human votes

The site's vote mode shows two entries under codenames, playable, and asks the same question
plus the five axes. Votes are kept in the browser and exported as a ballot (a prefilled GitHub
issue labelled `ballot`). `tools/judge` ingests ballots into `judging/ballots/`.

Human and agent results are separate leaderboards. Once there are at least 30 human pairwise
votes covering every entry, the human board is the headline and the agent board is shown beside
it with their agreement rate.

## 6. Rating

Bradley-Terry strengths fitted on `overall` outcomes (ties count as half a win each way), scaled
to a 1000-centred rating, with a 95% interval from 1000 bootstrap resamples of the verdicts. The
same fit per axis gives five axis boards. `judging/leaderboard.json` holds ratings, intervals,
win–loss records, the pair matrix, gates and receipts.

Two entries whose intervals overlap are reported as **not separated**. Receipts (wall time,
tokens, cost) are shown next to the rating and are not part of it.

## 7. Is the judging trustworthy?

Published with every result, in `RESULTS.md`:

- **Floor check.** `legacy` and the broken fixture must rank at the bottom. If not, no ranking is
  published.
- **Judge agreement.** Share of pairs on which all three judges agree, and pairwise agreement
  between judge families.
- **Order effect.** Share of verdicts won by side A. Far from 50% means position bias.
- **Self-preference.** How often each judge family picked its own family's entry versus how
  often the other two families picked that entry.
- **Human agreement**, once ballots exist.

## 8. What is not judged

Code quality, test coverage, file size, frameworks, fidelity to any ruleset, and how long the
contestant took (the time box is the same for all).
