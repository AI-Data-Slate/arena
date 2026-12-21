# Judges

Three seats, one model family each. Every verdict is one fresh headless session for one packet: no
memory, no session persistence, working directory a new empty directory holding only
`JUDGE_PROMPT.md`, `<pair>__seat<n>.json` and the images the packet lists (same relative paths; the
video itself is left out, its eight frames stand in). The task text is the same for all seats
(`prompt()` in `run-seat.mjs`): read the prompt and the packet, view every listed image, reply with
the verdict JSON object only. Seat 1 judges the `seat1` packet of every pair, seat 2 the `seat2`
packet, seat 3 the `seat3` packet. Side order per packet was drawn by the `packets` command and is
recorded in the packet.

| seat | judge id | family | exact model | command |
| ---: | -------- | ------ | ----------- | ------- |
| 1 | `claude-opus-5-5` | Anthropic | `claude-opus-5-5` | `claude -p --model claude-opus-5-5 --tools Read --allowedTools Read --setting-sources project --strict-mcp-config --disable-slash-commands --no-session-persistence` (prompt on stdin; Claude Code 2.1.352) |
| 2 | `gemini-4-neon-high` | Google | `gemini-4-neon-high` | `agy -p "<prompt>" --model gemini-4-neon-high --mode accept-edits --no-server` (Antigravity CLI 1.6.1) |
| 3 | `gpt-6-astra` | OpenAI | `gpt-6-astra` | `codex exec -m gpt-6-astra -s read-only --skip-git-repo-check --ephemeral --ignore-user-config --ignore-rules -C <dir> -o <file> -i <image> ... -` (prompt, `JUDGE_PROMPT.md` and the packet text on stdin, images attached in the listed order; Codex CLI 0.154.0-alpha.6.2) |

Routes: each CLI's own login. No API keys, no metered spend, so the 10 USD cap did not come into play.

Why seat 3 differs: Codex has no file-read tool short of running shell commands, which the task
forbids. A first attempt that asked it to read the files itself (pilot on `barbel__sturgeon`, seat
3) returned an error object and a placeholder, which were not ingested (not counted as a verdict
or as a retry); the runner was changed to inline the two text files and attach the images, and
that packet was then run normally. The pilot packets for seats 1 and 2 used the final runner and
count as ordinary verdicts.

Seat 3 also logged `unable to locate image` from Codex's own image-view tool in its read-only
sandbox (stderr in `raw/seat3/*.err.txt`); the attached images (`-i`) were what it saw, and its
replies describe image details.

Validation and retries: the runner checks each reply against the verdict schema and the packet
(pair, judge, seat, order, enums, at most 80 words of reason, no extra keys). On a failure it runs
one fresh session again with the error appended; a second failure is written to `raw/missing.txt`
and no verdict is invented. `ingest` then re-validates every file. Raw replies of every attempt are
in `raw/seat<n>/`. Re-run for one packet: `node judging/run-seat.mjs judging/packets/<pair>__seat<n>.json`
(skips a packet that already has a verdict); all packets of a seat: `bash judging/run-all.sh <n>`.

Missing verdicts: `petrel__sturgeon__seat1` (the Anthropic seat returned a reason over 80 words on
both attempts).
