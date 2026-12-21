# Playtests

Every entry except the blank-page fixture (bream, one minute; a blank page needs no blind player)
was played once by a fresh headless playtester session that did not know which model or harness
built the entry. The runner started each session; the runner did not play, and did not write or
edit any observation or axis score. The only edits to a playtester's output are mechanical and
listed under "Normalisation".

## Playtester

- Model: `claude-sonnet-5-5` (Claude Sonnet 5.5), the same for every entry.
- Command, run with cwd in the room, same for every entry:

      timeout 25m systemd-run --user --scope -p MemoryMax=4G -- \
        claude -p --model claude-sonnet-5-5 --permission-mode acceptEdits \
        --allowedTools Bash,Read --output-format stream-json --verbose < prompt.txt

  (`--output-format stream-json --verbose` only records the session log the runner uses to check
  the blindness rules.)
- Room (one per entry, fresh): `site/` (the built game, directory renamed), `tools/` (`act.sh`,
  `driver.mjs`) and `out/`. No repository, no git history, nothing else. The runner started the
  driver (`W=1280 H=720 node tools/driver.mjs site <port> out`), which serves the game on
  port+2000 and drives Chromium over CDP with real mouse and keyboard input only.
- Prompt, identical for every entry apart from `@PORT@` (3000 for barbel and finch, 3002 otter,
  3003 petrel, 3004 siskin, 3005 sturgeon; the two sessions that share 3000 did not overlap):

~~~~text
This is a tabletop space fleet battle game running in a browser. Play it.

You have a time budget of 15 minutes of wall clock. Run `date` now and note the start time, and check `date` as you go so you know how long you have really played. Do not stop early; keep playing until 15 minutes have passed.

How you may interact: only through the helper `bash tools/act.sh @PORT@ <shotname> <action>...`. It sends real mouse/keyboard input to the game and ends by saving a screenshot to out/<shotname>.png. Actions: `c:x,y` click, `m:x,y` move the mouse, `d:x1,y1,x2,y2` drag, `k:Key,Key` press keys (Enter, Escape, Space, Tab, ArrowLeft/Right/Up/Down, Backspace, or single letters), `w:ms` wait, `s:name` save an extra screenshot named name. The screen is 1280x720; screenshot coordinates are click coordinates. Use the Read tool to look at the screenshot images in out/. Calling act.sh with no actions just takes a screenshot.

Rules: you play as a new player would. Do not read, list or search any file under site/, do not fetch the page's source or DOM, do not inspect the game's code or network traffic, and do not read the tools directory. Only act.sh (to act and take screenshots) and the Read tool (to look at the screenshots in out/) are for playing. Start at the first screen and learn the game from what it shows. Try to win a battle, then try whatever else is on offer (other modes, options, a second battle, and so on).

Save at least 8 screenshots at moments of action (a ship selected, a shot resolving, damage on screen), not only idle states; keep their names, e.g. play-01.png.

At the end (after about 15 minutes), write out/playtest.json through Bash (for example `cat > out/playtest.json`) in exactly this shape, with real observations of what happened on screen:

{
  "codename": "unknown",
  "minutes_played": 15,
  "reached_battle": true,
  "finished_a_battle": true,
  "understood_controls_after_minutes": 2.5,
  "softlocks": [],
  "bugs": ["..."],
  "moments": [{ "minute": 6, "shot": "play-06.png", "note": "..." }],
  "what_the_game_is": "three sentences in your own words",
  "best_thing": "...",
  "worst_thing": "...",
  "axes": { "fun": 0, "look": 0, "juice": 0, "clarity": 0, "ambition": 0 }
}

Axes are integers 1-7 (7 best): fun = are there real decisions and do you want another turn; look = art direction, ships, battlefield, typography, layout; juice = motion, weapon and damage effects, sound, feedback for every action; clarity = can a new player tell what to do, what is possible and what just happened; ambition = how much game is here and how much of it is finished. `minutes_played` is the wall-clock time you actually played, measured with `date`. Every `moments[].shot` must be a file that exists in out/. Be specific and honest: if something is broken, confusing or boring, say so; if you got stuck, record it under softlocks. Set understood_controls_after_minutes to null if you never did.
~~~~

## Sessions

Wall clock is from the start of the playtester process to its exit (measured by the runner);
`minutes_played` in each JSON is the playtester's own figure and is 15 for all of them.

| codename | wall minutes | re-runs | screenshots cited | exit |
| -------- | -----------: | ------: | ----------------: | ---: |
| barbel   |         15.3 |       0 |                11 |    0 |
| finch    |         14.9 |       0 |                12 |    0 |
| otter    |         15.0 |       0 |                10 |    0 |
| petrel   |         15.4 |       0 |                11 |    0 |
| siskin   |         15.2 |       0 |                11 |    0 |
| sturgeon |         15.0 |       0 |                12 |    0 |

The six codenames are the five contestant exhibits in `demos/` on main (`fleet-*` with a
`transcripts/` file, excluding `fleet-reference`) plus the legacy anchor sturgeon, which has no
exhibit in `demos/` by design. So barbel, finch, otter, petrel and siskin map one-to-one onto
the five exhibits. finch is one of those five: its exhibit was not yet merged when the V2-6
evidence pass (#20) started, so its gates, capture and playtest evidence are added here rather
than in V2-6. Which slug each codename stands for stays in the private mapping, by design, so
it cannot be shown in this file; the counts above are a counting argument the repo lets a
reader check, not a lookup.

No session played under 12 minutes, so there were no shortfall re-runs.

One setup failure, not a re-run: the first launch for finch used port 3001, which an unrelated
service on this machine already held. The act helper therefore talked to that service, the
game's own server never started, and the playtester stopped after about 9 seconds without
playing, writing no `playtest.json`. That session saw no game and produced nothing; it is
discarded. finch was then run once, on port 3000, after the other five.

## Blindness checks

Before each session the room was searched, case-insensitively and including inside the built
JavaScript, for the fourteen contestant slug, model, vendor and harness strings in the card (not
listed here, so this file stays free of them).

- barbel, otter, petrel, sturgeon: no hits.
- finch: 3 hits in its bundle, all three-letter fragments of minified identifiers or data (the
  letters g, p, t in mixed case), not a name.
- siskin: 9 hits in its bundle, the same kind of fragment.

Nothing was edited out of any game. From each session's tool log: every `Read` call was on a file
in `out/`; no command mentioned `site/`; the only tools used were `Bash` (to run `act.sh`, `date`,
and to write the JSON) and `Read`. No session read the game's files or fetched its source or DOM,
so no result was discarded for that reason.

## Normalisation (runner, mechanical only)

- `codename` was set in each JSON (the playtester wrote `"unknown"`, as instructed).
- Three playtesters (finch, siskin, sturgeon) saved all of their screenshots without a `.png`
  extension (`act.sh` names the file exactly as the playtester typed it), and cited them that way
  in `moments[].shot` (for example `play-03`). The files are PNGs; the runner added `.png` to the
  filename and to the matching `moments[].shot` value so the packet builder lists them. Checked
  against the original rooms: finch 142, siskin 110 and sturgeon 156 extensionless files and no
  `.png` ones.
- The other three (barbel, otter, petrel) typed `.png` names and cited them as such, so their
  `moments[].shot` values and filenames are exactly as the playtester wrote them. Each of those
  rooms also holds stray extensionless files (barbel `play-00` and `play-01`, otter and petrel
  `play-00`: the initial screenshot from the bare `act.sh` call, uncited and not committed;
  barbel's `play-01` is also saved as `play-01.png`, which is the cited one); otter and petrel
  mention it in their `bugs`, as the playtester wrote it. That is not the normalised case.
  No other field of any JSON was touched.
- Each session saved 130 to 160 screenshots (about 150 MB per entry). Only the screenshots cited
  by `moments[]` are committed under `evidence/<codename>/playtest/`, as the playtester chose
  them; every cited file exists.
- The JSON files were re-serialised with two-space indentation; values are unchanged.
