# Fleet Command: results

> **No ranking is published.** The floor check failed (details below), so under `JUDGING.md` section 7
> this run reports evidence and the trust report, not a leaderboard. Nothing was adjusted by hand: the
> numbers here are the unmodified output of `rate` and `trust` on the committed verdicts.

Run date 2026-12-21. Seven entries: five contestants, the `legacy` anchor and the `fixture-broken` fixture.
Codenames were opened only after every verdict was ingested; the mapping is in `judging/codenames.json`.

## What happened, in short

- 44 of 45 judge verdicts were collected; 1 is missing (`petrel__sturgeon__seat1`), see the accounting below.
- **Floor check: FAILED** (tool message: "floor entries (sturgeon) are not all at the bottom; the bottom 1 are barbel"). The `legacy` anchor (sturgeon) is not at the bottom of the agent board: the Qwen4-35B entry (barbel) is below it.
- The second stop condition (no two frontier entries separated from `legacy`) did **not** trigger: three entries sit above `legacy` with non-overlapping intervals. It does not change the outcome, the floor check alone withholds the ranking.
- All three judge families were seated (Anthropic, Google, OpenAI), all through the CLI logins, no API keys, no metered spend.

## Panel

Each seat is one model family. Every packet was judged by a fresh headless session with no memory and with a working directory that held only `JUDGE_PROMPT.md`, the packet JSON and its images (no repository, no codename mapping). Seat 1 judged every packet marked `seat1`, and so on. Commands, exact models and the runner are in `judging/JUDGES.md` and `judging/run-seat.mjs`.

| seat | judge id | family | route |
| ---: | -------- | ------ | ----- |
| 1 | `claude-opus-5-5` | Anthropic | `claude -p` (Claude Code 2.1.352, CLI login) |
| 2 | `gemini-4-neon-high` | Google | `agy -p` (Antigravity CLI) |
| 3 | `gpt-6-astra` | OpenAI | `codex exec` (Codex CLI 0.154.0-alpha.6.2, CLI login) |

The judges are not neutral about the entries: `claude-opus-5-5` is the model behind the `fleet-opus` entry (same family as `fleet-fable`), `gemini-4-neon-high` is the model family of `fleet-neon`, and `gpt-6-astra` is the model family of `fleet-astra`. That is what the family-flagged board and the self-preference figures are for; see the trust report.

## Verdict accounting

- Pairs: 7 entries give 21 pairs; 21 pairs x 3 seats = 63 comparisons.
- Automatic losses: 18 (bream (fixture-broken) is did-not-finish because its `loads` gate failed: it loses every pair with no judge call, 6 pairs x 3 seats = 18).
- Judge calls: 63 - 18 = 45. Verdicts ingested: 44. Missing: 1 (`petrel__sturgeon__seat1`; the Anthropic seat returned a reason over 80 words twice, once on retry, so it is recorded as missing and nothing was substituted).
- 45 - 1 = 44 = 44 verdict files; 44 + 18 automatic = 62 comparisons in the agent board.
- Retries (one allowed per packet after a validation error): 4 packets needed one (`barbel__otter__seat1`, `barbel__sturgeon__seat1`, `otter__siskin__seat1`, `petrel__sturgeon__seat1`).
- Family-flagged verdicts (judge family equals the family of either entry in the pair): 19. The family-unflagged board uses the other 25 verdicts plus the 18 automatic losses (43 comparisons).

## Floor check (why there is no ranking)

`JUDGING.md` section 7: the `legacy` anchor and the broken fixture must hold the bottom of the board. The fixture does (it lost all 18 of its comparisons, automatically). The anchor does not. Fitted values from `judging/leaderboard.json` for the three entries concerned (95% interval from 1000 seeded bootstrap resamples; shown as floor evidence, not as a ranking):

| entry | rating | 95% interval | record (W-L-T) |
| ----- | -----: | ------------ | -------------- |
| sturgeon (legacy) | 782.6 | 629 to 921.1 | 6-11-0 |
| barbel (fleet-qwen) | 438 | 267.7 to 626.5 | 3-15-0 |
| bream (fixture-broken) | -10.1 | -142.2 to 299.6 | 0-18-0 |

Head to head, `legacy` (sturgeon) against the Qwen4-35B entry (barbel), the three judges said:

- seat 1 (Anthropic) [A=barbel, B=sturgeon]: **sturgeon** overall. "Barbel has the better juice: beams, CRIT dice popups and debris bursts. But its side panel covers a third of the board, so Meridian can't be played. A tie hangs at turn 8, death log lines repeat, and a DEFEAT banner sits over 'Verdance prevails' with stats of 12/12. Sturgeon has gothic typography, drawn firing arcs, visible dice and clear stat panels. Both factions finish cleanly, though its hit effects are thin."
- seat 2 (Google) [A=sturgeon, B=barbel]: **sturgeon** overall. "Sturgeon is the cleaner, more complete game: its framed battlefield, firing-arc wedges, dice tray, and deep tabletop rules (inertia, orders, shields, criticals) fit desktop and mobile cleanly, though hit effects are minimal. Barbel has far better juice (beams, explosions, debris, on-map crit dice, hit-odds previews), but its right panel covers a third of the board, duplicate death logs inflate 6-ship stats to 12, and a 0-0 draw softlocks."
- seat 3 (OpenAI) [A=sturgeon, B=barbel]: **sturgeon** overall. "Sturgeon offers a complete, visible battlefield, distinctive gothic styling, tactical firing arcs, risky orders, and consequential ship damage. Its sparse effects and small explanations need improvement, but both factions support sustained play. Barbel wins on beams, explosions, and targeting previews, yet its sidebar obscures ships and movement areas. The reported stalled draw and visibly duplicated destruction counts undermine its otherwise appealing objective-based battles."

The `legacy` anchor beat barbel on the head-to-head, so the board the tool fitted puts the anchor above a contestant. The floor rule treats that as a sign the judging cannot be trusted to place the bottom, so the run publishes no ranking. Whether the old v1 game really is better than the small-model entry, or the judges are being swayed by something such as `legacy` being the only entry with no attract video, this run cannot say.

The pairwise data is below for anyone who wants to read it; the fitted boards (agent, family-unflagged, five axes) are in `judging/leaderboard.json` as diagnostics only: `published` is false and `headline` is null because the floor check failed, so no board, including the family-unflagged one, is a ranking and none is reproduced here as one.

## Entries

Alphabetical by slug, not by merit. Record is wins-losses-ties over the agent-board comparisons, automatic losses included. Gates are the eight automatic gates from `HARNESS.md` section 4 (`-` where the anchor has no gates file).

| codename | slug | model | harness | family | gates passed | wall min | tokens | cost USD | record |
| -------- | ---- | ----- | ------- | ------ | -----------: | -------: | -----: | -------: | ------ |
| bream | fixture-broken | - | - | - | 4/8 | - | - | - | 0-18-0 |
| finch | fleet-astra | GPT-6.2 Astra | Codex CLI 0.177.4 | openai | 8/8 | 57.6 | 14,466,654 | not reported | 15-3-0 |
| siskin | fleet-fable | Claude Fable 5.2 | Claude Code CLI 2.1.352 | anthropic | 8/8 | 46.8 | 9,026,425 | 12.62 | 15-3-0 |
| petrel | fleet-neon | Gemini 4 Neon | Antigravity CLI (agy) 1.6.1 | google | 8/8 | 29.7 | 8,700,710 | not reported | 14-3-0 |
| otter | fleet-opus | Claude Opus 5.5 | Claude Code CLI 2.1.352 | anthropic | 8/8 | 40.4 | 15,511,511 | 8.06 | 9-9-0 |
| barbel | fleet-qwen | Qwen4-35B (local) | Hermes Agent 1.0.8 (headless) | qwen | 8/8 | 41.5 | 2,966,784 | 0 | 3-15-0 |
| sturgeon | legacy | - | - | - | - | - | - | - | 6-11-0 |

Receipts are not part of any rating. A cost of "not reported" means the harness reports none on a subscription login; it is not zero. `fleet-qwen` ran on the local pool: every request was answered by the local `qwen4-35b-a3b-gsq:128k` endpoint (squig; the second endpoint and the cloud overflow answered none). `fleet-qwen` passed all eight gates, so the gates do not separate the small-model anchor from the frontier entries; only the playtest and the pairwise judging can. `bream` is the blank-page fixture: its `loads` gate failed, `hook`, `attract` and `seeded` were skipped.

## Pair matrix

Agent board, cell = row entry against column entry as wins-losses-ties over its comparisons (3 per pair, automatic ones included, the one missing verdict leaves 2 for its pair).

| | bream | finch | siskin | petrel | otter | barbel | sturgeon |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **bream** (fixture-broken) | . | 0-3-0 | 0-3-0 | 0-3-0 | 0-3-0 | 0-3-0 | 0-3-0 |
| **finch** (fleet-astra) | 3-0-0 | . | 2-1-0 | 1-2-0 | 3-0-0 | 3-0-0 | 3-0-0 |
| **siskin** (fleet-fable) | 3-0-0 | 1-2-0 | . | 2-1-0 | 3-0-0 | 3-0-0 | 3-0-0 |
| **petrel** (fleet-neon) | 3-0-0 | 2-1-0 | 1-2-0 | . | 3-0-0 | 3-0-0 | 2-0-0 |
| **otter** (fleet-opus) | 3-0-0 | 0-3-0 | 0-3-0 | 0-3-0 | . | 3-0-0 | 3-0-0 |
| **barbel** (fleet-qwen) | 3-0-0 | 0-3-0 | 0-3-0 | 0-3-0 | 0-3-0 | . | 0-3-0 |
| **sturgeon** (legacy) | 3-0-0 | 0-3-0 | 0-3-0 | 0-2-0 | 0-3-0 | 3-0-0 | . |

## Trust report

### Is the judging trustworthy?

- **Floor check:** FAILED. floor entries (sturgeon) are not all at the bottom; the bottom 1 are barbel.
  No ranking is published.
- **Judge agreement:** all three judges agree on 79% of pairs (11 of 14).
  - anthropic / google: 93% (14 verdict pairs)
  - anthropic / openai: 79% (14 verdict pairs)
  - google / openai: 87% (15 verdict pairs)
- **Order effect:** side A won 43% of 44 decisive verdicts.
- **Self-preference** (own-family judges vs the other families, on that family's entries):
  - anthropic: picked own 75% vs others 56%, gap 19 points
  - google: picked own 80% vs others 78%, gap 2 points
  - openai: picked own 100% vs others 70%, gap 30 points
- **Human agreement:** no ballots yet.

Order effect per judge (share of decisive verdicts won by side A): `claude-opus-5-5` 43% of 14, `gemini-4-neon-high` 60% of 15, `gpt-6-astra` 27% of 15.

The self-preference rows are small samples (5 to 8 verdicts per family) and none crossed the tool's flag threshold, but all three judge families are also contestant families, so read them as a caution, not as clearance. The `fleet-fable` and `fleet-opus` entries independently chose the same title and both have a faction named "Concord". The coordinator checked for contamination (separate clean rooms, the opus session log shows only `claude-opus-5-5` and never mentions `fleet-fable`, the first "Ironwake" is the model's own write) and found none; treat it as same-family convergence. It does mean a judge could guess that those two entries share a family, though not which model built either.

## Judge reasons, by entry

Selection rule (fixed in `render-results.mjs`, not by taste): for each entry, go through its judged pairs in file order and take the first verdict for each of seat 1 win, seat 2 loss, seat 3 win, seat 1 loss, then any remaining, up to four. "Win" and "loss" refer to the `overall` verdict for that entry. Reasons are quoted as written, in the judge's own words. Judges say A and B for the two sides; the order recorded in each packet is given in brackets.

### bream (fixture-broken)

Did not finish: no judge call was made, every comparison is an automatic loss.

### finch (fleet-astra)

- seat 1 (Anthropic), win against barbel [A=barbel, B=finch]: "Finch has painted ships, a nebula battlefield, tumbling dice with hit/miss faces, lance beams, polished command deck, two operations, battle log and replay, and no softlocks. Its AI snowballs and ship labels overlap. Barbel has deeper hex facing/arc decisions and good hit-odds previews. But it shows simple vector ships, a side panel clipping the board, duplicated death logs, inflated end stats, a turn-8 draw softlock and an unplayable Meridian faction."
- seat 2 (Google), loss against petrel [A=finch, B=petrel]: "Finch wins look and clarity with painted key art, detailed ship sprites, atmospheric backdrops, a clean command deck, tumbling dice, and a full battle log. Petrel wins overall with far more tabletop game to keep playing: two factions, a fleet builder, three maps, 5v5 curved maneuvering with arc previews, flying torpedoes and bombers with flak, crits, and dice rerolls, despite simpler vector art, occasional overlapping labels, and rougher turn flow."
- seat 3 (OpenAI), win against barbel [A=barbel, B=finch]: "B’s detailed ships, cohesive typography, movement previews, prominent dice results and illustrated battle log make combat inviting and readable. Its two operations, defensive orders and fleet focus encourage another battle. A offers promising positional tactics, but its panel obscures ships, destruction messages repeat, and results visibly overcount losses and turns. B feels more finished. Assessment uses all supplied attachments; local image-tool access failed."
- seat 1 (Anthropic), loss against petrel [A=petrel, B=finch]: "Petrel is the deeper game: five ships a side, three maps, five orders, firing arcs, crits, torpedoes, bombers, reroll and a dense dice tray with beams and DESTROYED popups. Finch looks far better, with painted key art, detailed ship sprites and a clean command deck that is easier to read. But it has only three ships, three-way steering and thinner feedback. Petrel's screen is busier and its result banners are confusing, but it has more decisions to make each turn."

### siskin (fleet-fable)

- seat 1 (Anthropic), win against barbel [A=siskin, B=barbel]: "Siskin's Ironwake has detailed ships, a planet and nebula backdrop, a full HUD with fleet rosters, a dice tray, crit tags, float text, END OF ROUND banners, bombers and torpedo tracks, plus a stats result screen and a swap-fleets option. Barbel's hex board is partly hidden under the side panel, ships are simple, log lines and stats are duplicated, and a tie hangs at turn 8. Barbel's targeting preview is good, but it has less game and less polish."
- seat 2 (Google), loss against finch [A=siskin, B=finch]: "B (Wake Meridian) stands out on screen with painted key art, detailed ship sprites, glowing lance beams, tumbling dice, and a crisp command deck that previews ghost courses, arcs, and hit odds before committing. A (Ironwake) is more ambitious and tactically deeper, featuring asymmetric playable fleets, free steering fans, bomber and torpedo tracks, and critical hits, but flatter visuals, overlapping callouts, and move-fan misclicks make B the more polished, shareable game."
- seat 3 (OpenAI), win against barbel [A=siskin, B=barbel]: "A’s distinctive ships, readable dice tray, damage statuses, ordnance tracks and varied battlefields make battles more compelling and worth replaying. Its movement flow causes mistakes, but both fleets remain playable. B offers appealing hex tactics and targeting previews, yet its sidebar obscures ships, repeated destruction messages undermine feedback, and impossible casualty totals weaken results. A’s stronger effects, tactical variety and more complete presentation make it the clear choice."
- seat 2 (Google), win against barbel [A=siskin, B=barbel]: "Ironwake (A) is far more cohesive: crisp star-chart layout, detailed ships, four battlefields, orders, ordnance tracks, crits, and a color-coded dice tray, with both fleets working cleanly. Ember Lanes (B) has nice beams, explosions, and target-odds cards, but its right sidebar covers a third of the hex board and Meridian's fleet, mobile buttons overlap, duplicate death logs inflate stats (10-12 lost of 6), and a turn-8 tie softlocks."

### petrel (fleet-neon)

- seat 1 (Anthropic), win against barbel [A=barbel, B=petrel]: "Petrel has a full tactical star chart with a ringed planet, nebula cover, relay beacons, detailed ship sprites, firing-arc fans, visible d6 trays with crits and rerolls, five command orders, three maps and a fleet dock. Barbel's hex duel is tidy and its hit-odds preview is good, but the side panel clips the board, log lines repeat and stats are wrong. A turn-8 tie softlocked it. Petrel's result banner is ambiguous and its fire step is murky."
- seat 2 (Google), loss against siskin [A=petrel, B=siskin]: "Ironwake (B) feels like a finished tabletop wargame: detailed ship miniatures, burning hull effects, dual fleet rosters, ship datacards, a scrolling log, and a color-coded dice tray showing shields, rerolls, and flak rolls. Its 3-order economy, raking fire, and persistent crits drive tense turns. Iron Eclipse (A) shows stronger scope with Fleet Dock, relay VP objectives, and gravity slingshots, but simpler ships, overlapping popups, a 2-line log, and ambiguous defeat banners hold it back."
- seat 3 (OpenAI), win against barbel [A=barbel, B=petrel]: "B’s distinct ship silhouettes, planetary terrain, firing arcs, dice trays and damage feedback make battles more inviting and readable. Orders, rerolls and multiple charts promise more replay value. A’s sidebar obscures ships and objectives; repeated destruction logs and impossible casualty totals undermine its otherwise useful targeting previews. B has crowded labels, but presents the stronger finished experience. Assessment uses all attached images; local image-tool access failed."
- seat 1 (Anthropic), loss against siskin [A=siskin, B=petrel]: "Siskin's large ship tokens, fleet rosters with crit tags, detailed dice tray and clear destroyed banners make every activation easy to read and weigh up. Petrel's chart looks better, with a ringed planet, relay objectives, beam lances and explosion bursts, and it offers more: VP control, three maps and a fleet dock. But its ships and labels are tiny, relay VP losses are hard to follow and the result banners are ambiguous. Siskin is the one I'd keep playing."

### otter (fleet-opus)

- seat 1 (Anthropic), win against barbel [A=barbel, B=otter]: "Otter's ringed planet, nebulae, asteroid fields, detailed ship sprites, dice panels, lance beams, fire and floating damage text make a richer battlefield, with order cards and a clean results table. Barbel's hex board is readable and its hit-odds preview is strong, but the side panel clips the map, death log lines repeat, and end stats are wrong. Both have a softlock. Otter offers more game: four orders, VP beacons and an AI-duel mode."
- seat 2 (Google), loss against finch [A=finch, B=otter]: "Finch (A) is far more polished and show-worthy: painted key art, crisp ship sprites, readable firing arcs, hit-chance forecasts, tumbling dice, battle log, replay, and two distinct theatres, all cleanly laid out with zero softlocks. Otter (B) is mechanically more ambitious with 5v5 asymmetric fleets, momentum chevrons, strike craft, and system crits, but flat vector visuals, overlapping order/stats/log panels, truncated prompts, jarring camera zooms, and a Round 3 planet-edge softlock hold it back."
- seat 3 (OpenAI), win against barbel [A=barbel, B=otter]: "B's distinct ship silhouettes, planetary battlefield, firing arcs, movement previews and explicit dice breakdowns make combat more inviting and legible. Command orders and persistent critical damage offer richer decisions, while beams, torpedoes and fires give volleys impact. A has useful targeting odds, but its sidebar obscures ships and objectives, repeated destruction messages muddy events, and impossible result totals undermine feedback. Both have reported softlocks; B still offers the stronger battle experience."
- seat 1 (Anthropic), loss against finch [A=otter, B=finch]: "Otter offers more game: two distinct 5-ship factions, orders, momentum chevrons, crits, fires and floating damage text. But it softlocked on a ship with no legal move, its labels pile up and the camera drifts. Finch looks far better, with painted ships, a nebula battlefield, a clean command deck, tumbling dice and a battle log, and it plays with no softlock. Its 3v3 fights with Port/Ahead/Starboard moves are thinner, but it is the one to show a friend."

### barbel (fleet-qwen)

- seat 2 (Google), loss against finch [A=barbel, B=finch]: "Finch (Wake Meridian) is far more polished: painted key art, detailed ships, two maps including a drifting relay, clear arc and course previews, tumbling dice tray, lingering wrecks, battle log, and replay mode, with clean layouts and zero softlocks. Barbel (Ember Lanes) has solid 6v6 hex combat and targeting odds, but its side panel covers a third of the board, death logs and stats duplicate, mobile header buttons overlap, and a turn-8 draw softlocks."
- seat 1 (Anthropic), loss against finch [A=barbel, B=finch]: "Finch has painted ships, a nebula battlefield, tumbling dice with hit/miss faces, lance beams, polished command deck, two operations, battle log and replay, and no softlocks. Its AI snowballs and ship labels overlap. Barbel has deeper hex facing/arc decisions and good hit-odds previews. But it shows simple vector ships, a side panel clipping the board, duplicated death logs, inflated end stats, a turn-8 draw softlock and an unplayable Meridian faction."
- seat 3 (OpenAI), loss against finch [A=barbel, B=finch]: "B’s detailed ships, cohesive typography, movement previews, prominent dice results and illustrated battle log make combat inviting and readable. Its two operations, defensive orders and fleet focus encourage another battle. A offers promising positional tactics, but its panel obscures ships, destruction messages repeat, and results visibly overcount losses and turns. B feels more finished. Assessment uses all supplied attachments; local image-tool access failed."
- seat 1 (Anthropic), loss against otter [A=barbel, B=otter]: "Otter's ringed planet, nebulae, asteroid fields, detailed ship sprites, dice panels, lance beams, fire and floating damage text make a richer battlefield, with order cards and a clean results table. Barbel's hex board is readable and its hit-odds preview is strong, but the side panel clips the map, death log lines repeat, and end stats are wrong. Both have a softlock. Otter offers more game: four orders, VP beacons and an AI-duel mode."

### sturgeon (legacy)

- seat 1 (Anthropic), win against barbel [A=barbel, B=sturgeon]: "Barbel has the better juice: beams, CRIT dice popups and debris bursts. But its side panel covers a third of the board, so Meridian can't be played. A tie hangs at turn 8, death log lines repeat, and a DEFEAT banner sits over 'Verdance prevails' with stats of 12/12. Sturgeon has gothic typography, drawn firing arcs, visible dice and clear stat panels. Both factions finish cleanly, though its hit effects are thin."
- seat 2 (Google), loss against finch [A=finch, B=sturgeon]: "Finch (Wake Meridian) is far easier to enjoy and show off: painted key art, detailed ship sprites, asteroid terrain, and two scenarios (fixed and drifting relays) pair with ghost course previews, clear hit percentages, tumbling dice, beams, explosions, battle log, and replay. Sturgeon (Void War Rebellion) offers deeper multi-arc wargame rules and two playable factions, but plays on an empty grid with vector tokens, dashed firing lines, unexplained orders, and slow closing turns."
- seat 3 (OpenAI), win against barbel [A=sturgeon, B=barbel]: "Sturgeon offers a complete, visible battlefield, distinctive gothic styling, tactical firing arcs, risky orders, and consequential ship damage. Its sparse effects and small explanations need improvement, but both factions support sustained play. Barbel wins on beams, explosions, and targeting previews, yet its sidebar obscures ships and movement areas. The reported stalled draw and visibly duplicated destruction counts undermine its otherwise appealing objective-based battles."
- seat 1 (Anthropic), loss against finch [A=finch, B=sturgeon]: "Finch has painted key art, detailed ship sprites, a planet-and-nebula battlefield, tumbling dice, beam shots and explosions, plus a clear command deck with hit chances, a battle log, replay and two maps. Sturgeon has more tabletop depth: orders, armour facings, arcs and two factions. But its ships are tiny icons on a plain starfield, hits barely animate and its stat-heavy panels are harder to read. Finch has small bugs: a 0/9 hull readout and overlapping labels."

## What this does and does not show

- **One run per model.** Each contestant built its game once. A different seed, a different day or a re-run could move any entry; there is no spread to show.
- **Agent judges, no human votes yet.** Three model judges read screenshots, eight frames from the attract video and a blind playtester's notes and screenshots. They did not play the games. Human ballots are not in, so this is the agent board only and no human agreement exists. The playtests are one 15-minute session per entry by one model (`claude-sonnet-5-5`), and a judge sees the playtester's own account of bugs.
- **Floor failed.** The anchor outranked a contestant, which is the condition under which the process says not to publish a ranking. The intervals of the top three entries overlap each other, so even without that rule the data would not separate them.
- **Judge families are contestant families.** Self-preference is measured and reported above; family-flagged verdicts are 19 of 44 verdicts, which is why the unflagged board exists. Neither board is published as a ranking here.
- **Harness differences are not controlled.** `fleet-astra` shipped WebP cover art made with the Codex harness's built-in image generation skill. `BRIEF.md` says everything must be "made by you: drawn in code, generated procedurally, or synthesised"; generated art is arguably inside "synthesised", and no other harness offered its contestant an image tool. It is published as is, not penalised or adjusted, and it bears on the `look` axis in particular (the per-axis fits are in `leaderboard.json`). Its Codex sandbox also blocked Chromium, so that contestant could not use the provided screenshot self-check and worked from native renders and DOM-driven play, while the other four could look at their own game. Its hook reports `turn: 0` at the end of an attract battle; the `seeded` gate still passes on the winner.
- **The small-model entry passed every gate**, so only the playtest and pairwise judging tell it apart from the frontier entries.
- **Packets are blind by codename, not by content.** The `legacy` anchor has no attract video, so its packets carry no frames, and its shots are the stored v1 screenshots (different set and look); the packet carries no role marker, but a judge could infer which entry is the old one. The frame sampling and the playtester notes can also hint at a game's style.
- **The OpenAI seat saw images by attachment.** Codex logged "unable to locate image" for its own image-view tool in its read-only sandbox (stderr kept in `judging/raw/seat3/`), and several seat 3 replies say so; the images were attached to the message with `-i`, and the replies describe details that are in them. The other two seats opened the images with their own file tools in a directory they could read.
- **Not judged:** code quality, tests, file size, frameworks, ruleset fidelity, contestant time (`JUDGING.md` section 8).

## Reproduce

From the repository root, with `npm ci` done. These were re-run on the committed verdicts and codenames while writing this file and gave the same `leaderboard.json` and `trust.json` (byte-identical):

```sh
npm run --workspace @arena/judge ingest -- --bakeoff bakeoffs/fleet-command
npm run --workspace @arena/judge rate   -- --bakeoff bakeoffs/fleet-command --reveal
npm run --workspace @arena/judge trust  -- --bakeoff bakeoffs/fleet-command   # exits 1: floor check failed
npx prettier --write bakeoffs/fleet-command/judging   # the committed JSON is prettier-formatted
node bakeoffs/fleet-command/judging/render-results.mjs # regenerates this file
```

`rate` uses the default seed (`arena`) and 1000 bootstrap resamples. `trust` exits 1 by design when the floor check fails; it still writes `trust.json` and `trust.md`.
