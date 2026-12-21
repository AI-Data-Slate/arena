# Fleet Command — contestant runner procedure

You are the **runner**, not the contestant. You start one contestant session, stop it at the time
limit, and record what happened. You never write, fix or tidy contestant code.

Inputs from your card: `ID`, `MODEL` (display name), `HARNESS`, and the launch command.

## 1. Clean room

The contestant must not see other entries, the v1 demos, the judging rules or the judge tooling.

1. Confirm `main` contains `bakeoffs/fleet-command/BRIEF.md`, `HARNESS.md` and `tools/capture/`
   (with `bin/shot.mjs`). If not, `kanban_block(kind="dependency")`.
2. Create `ROOM=$(mktemp -d)/arena` and copy into it only:
   `package.json`, `package-lock.json`, `tsconfig*.json`, `tools/capture/`,
   `bakeoffs/fleet-command/BRIEF.md`, `bakeoffs/fleet-command/HARNESS.md`,
   and an empty `demos/fleet-<ID>/`.
   Remove `site` from the copied root `package.json` workspaces. `git init` and commit, so the
   session has a baseline.
3. Run `npm ci` and `npx playwright install chromium` in the room before the clock starts.
   Setup time is not contestant time.

Where to run it: the session does builds and headless-browser screenshots. If the harness CLI is
installed and logged in on `lane-box` (`ssh lane-box 'which <cli>'`), create the room and run the
session there. Otherwise run it on this machine with memory bounded:
`systemd-run --user --scope -p MemoryMax=6G -p CPUQuota=400% -- <launch command>`.
Never run two contestant sessions at once.

## 2. The session

- Working directory: `$ROOM`.
- Prompt: the exact text of `BRIEF.md` with `<id>` replaced by the contestant id, preceded by one
  line: `Your contestant id is <ID>. The repository root is the current directory.` Nothing else.
- Top reasoning effort the harness offers for that model. Record the effort setting.
- Permissions: allow file edits and shell inside the room without prompts.
- Wrap the launch in `timeout --signal=INT --kill-after=30s 60m`. Record start and end times.
- Capture the harness's JSON/stream output to a file outside the room.

**Nudges.** None, with one exception: if the session ends on its own before 30 minutes and
`npm run build` in the entry fails, resume it once with exactly
`The build fails. Output:\n<last 60 lines>` and the remaining time. Log the nudge verbatim.

If the harness cannot start (not installed, not logged in, model unavailable, quota exhausted),
do not substitute another model or harness. `kanban_block(kind="capability")` with the exact
error.

## 3. After the bell

1. Copy `$ROOM/demos/fleet-<ID>/` into your worktree at `demos/fleet-<ID>/` exactly as left,
   excluding `node_modules`, `dist` and `shots`. Do not edit any file in it, including to fix a
   failing build, lint or formatting. Add the directory to `.prettierignore` and the eslint
   ignore list instead; contestant code is an exhibit, not our source.
2. Write `demos/fleet-<ID>/demo.json` (the only file you author there), valid against
   `schema/demo.schema.json`: title from the contestant's `entry.json` (or "Untitled" if absent),
   `slug: "fleet-<ID>"`, `family: "fleet-command"`, `model`, `harness`, `route`, `date`,
   `prompt_ref: "bakeoffs/fleet-command/BRIEF.md"`, receipts (wall minutes, tokens in/out and
   cost as the harness reports them, zero only when the harness reports nothing — say which in
   the transcript), `nudges`, `scores: {}`, tags `["bakeoff:fleet-command"]`. If the schema on
   `main` already has `effort`, fill it.
3. Write `bakeoffs/fleet-command/transcripts/<ID>.md`: launch command, model, effort, start/end,
   where it ran, nudges, and the session's step log. Strip home paths, hostnames, tokens and
   emails.
4. From the worktree root run `npm run gates -- fleet-<ID>` (off this machine:
   `skrun -- 'npm ci && npx playwright install chromium && npm run gates -- fleet-<ID>'`).
   Paste the gate table into the PR body. **A failed gate is a result. Do not fix it.**
5. Make sure the root build and `npm run check` still pass with the entry present. If the entry
   breaks the root build, exclude it from the root build the way the repo provides (or leave it
   unbuilt and say so); do not change the entry.

## 4. Publish

PR contains only `demos/fleet-<ID>/**`, `bakeoffs/fleet-command/transcripts/<ID>.md`, ignore-file
lines and lockfile changes. PR body: gate table, wall time, receipts, nudges, and a statement
that no contestant file was edited (`git diff --stat` between the room's final commit and the
PR's entry directory is empty apart from `demo.json`).

Publish with `ikitclaw git` and `ikitclaw gh AI-Data-Slate/arena -- pr create ...`, follow
kanban-pr-review-cycle, do not merge your own PR, schedule the card while it waits, complete
after merge. Reviewers of a contestant PR check the procedure, not the game's code quality:
review findings about contestant code are not acted on.

No inline `python -c` / `node -e`, no shell heredocs. Never exit without `kanban_complete`,
`kanban_block` or a schedule/review handoff.

## 5. Reviewing a contestant PR

A contestant PR (`demos/fleet-<id>/**` plus its transcript) publishes an exhibit. The bake-off
measures what the model produced in the time box, so the entry is published exactly as the session
left it. Fixing it would falsify the result.

**Reviewers check:**

- The diff is limited to the entry directory, the transcript, ignore-file lines and lockfile
  workspace entries.
- `demo.json` is valid and its receipts match the transcript.
- The gate table is present, and failed gates are reported, not hidden.
- Nothing in the entry reaches outside its own directory at build time, or the network at runtime.
- No secrets, home paths, hostnames or emails are published.
- No third-party IP or downloaded assets are evident.

**Not review findings:** defects in the entry's game logic, UI, code quality, tests, or its
fidelity to BRIEF.md and HARNESS.md. They are results, measured by the gates, the blind playtest
and the judges. A reviewer may list them under a heading "Observations (not blocking)".

**Blocking findings** are limited to the procedure items above and to anything that would harm the
repository or visitors to the published site (for example malicious code, a secret, or a build
script that writes outside the entry directory).
