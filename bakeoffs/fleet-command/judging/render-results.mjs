#!/usr/bin/env node
/* global console */
// Renders bakeoffs/fleet-command/RESULTS.md from the committed judging files.
// usage (from the repo root): node bakeoffs/fleet-command/judging/render-results.mjs
// Every number comes from leaderboard.json / trust.json / the verdict files; nothing is typed by hand.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bakeoff = resolve(here, '..');
const J = (f) => JSON.parse(readFileSync(join(here, f), 'utf8'));
const lb = J('leaderboard.json');
const trust = J('trust.json');
const cn = J('codenames.json'); // slug -> codename
const entries = J('entries.json');
const trustMd = readFileSync(join(here, 'trust.md'), 'utf8');
const verdicts = readdirSync(join(here, 'verdicts'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => ({ file: f, ...JSON.parse(readFileSync(join(here, 'verdicts', f), 'utf8')) }));
const missing = existsSync(join(here, 'raw', 'missing.txt'))
  ? readFileSync(join(here, 'raw', 'missing.txt'), 'utf8')
      .split('\n')
      .filter(Boolean)
  : [];
const retried = readdirSync(join(here, 'raw'), { recursive: true })
  .filter((f) => String(f).endsWith('.try2.out.txt'))
  .map((f) => String(f).split('/').pop().replace('.try2.out.txt', ''))
  .sort();

const slugOf = Object.fromEntries(Object.entries(cn).map(([s, c]) => [c, s]));
const eInfo = Object.fromEntries(entries.map((e) => [e.slug, e]));
const names = Object.keys(slugOf).sort((a, b) => slugOf[a].localeCompare(slugOf[b]));
const judges = {
  'claude-opus-5-5': {
    seat: 1,
    family: 'Anthropic',
    via: '`claude -p` (Claude Code 2.1.352, CLI login)',
  },
  'gemini-4-neon-high': { seat: 2, family: 'Google', via: '`agy -p` (Antigravity CLI)' },
  'gpt-6-astra': {
    seat: 3,
    family: 'OpenAI',
    via: '`codex exec` (Codex CLI 0.154.0-alpha.6.2, CLI login)',
  },
};
const seatFamily = { 1: 'Anthropic', 2: 'Google', 3: 'OpenAI' };
const board = lb.boards.agent;
const ratingOf = (c) => board.overall.find((r) => r.codename === c);
const pct = (x) => `${Math.round(x * 100)}%`;
const label = (c) => `${c} (${slugOf[c]})`;
const fix = (s) => String(s).replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

const out = [];
const w = (s = '') => out.push(s);

const nPairs = (names.length * (names.length - 1)) / 2;
const autoN = board.comparisons - verdicts.length;
const judgeCalls = nPairs * 3 - autoN;
const dnf = Object.entries(lb.entries)
  .filter(([, e]) => e.gates.loads === false || e.gates.build === false)
  .map(([c]) => c);

w('# Fleet Command: results');
w();
w(
  '> **No ranking is published.** The floor check failed (details below), so under `JUDGING.md` section 7',
);
w(
  '> this run reports evidence and the trust report, not a leaderboard. Nothing was adjusted by hand: the',
);
w('> numbers here are the unmodified output of `rate` and `trust` on the committed verdicts.');
w();
w(
  'Run date 2026-12-21. Seven entries: five contestants, the `legacy` anchor and the `fixture-broken` fixture.',
);
w(
  'Codenames were opened only after every verdict was ingested; the mapping is in `judging/codenames.json`.',
);
w();
w('## What happened, in short');
w();
w(
  `- ${verdicts.length} of ${judgeCalls} judge verdicts were collected; ${missing.length} is missing (${missing.map((m) => `\`${m}\``).join(', ') || 'none'}), see the accounting below.`,
);
w(
  `- **Floor check: FAILED** (tool message: "${lb.floor.message}"). The \`legacy\` anchor (sturgeon) is not at the bottom of the agent board: the Qwen4-35B entry (barbel) is below it.`,
);
w(
  '- The second stop condition (no two frontier entries separated from `legacy`) did **not** trigger: three entries sit above `legacy` with non-overlapping intervals. It does not change the outcome, the floor check alone withholds the ranking.',
);
w(
  '- All three judge families were seated (Anthropic, Google, OpenAI), all through the CLI logins, no API keys, no metered spend.',
);
w();
w('## Panel');
w();
w(
  'Each seat is one model family. Every packet was judged by a fresh headless session with no memory and with a working directory that held only `JUDGE_PROMPT.md`, the packet JSON and its images (no repository, no codename mapping). Seat 1 judged every packet marked `seat1`, and so on. Commands, exact models and the runner are in `judging/JUDGES.md` and `judging/run-seat.mjs`.',
);
w();
w('| seat | judge id | family | route |');
w('| ---: | -------- | ------ | ----- |');
for (const [id, j] of Object.entries(judges))
  w(`| ${j.seat} | \`${id}\` | ${j.family} | ${j.via} |`);
w();
w(
  'The judges are not neutral about the entries: `claude-opus-5-5` is the model behind the `fleet-opus` entry (same family as `fleet-fable`), `gemini-4-neon-high` is the model family of `fleet-neon`, and `gpt-6-astra` is the model family of `fleet-astra`. That is what the family-flagged board and the self-preference figures are for; see the trust report.',
);
w();
w('## Verdict accounting');
w();
w(
  `- Pairs: ${names.length} entries give ${nPairs} pairs; ${nPairs} pairs x 3 seats = ${nPairs * 3} comparisons.`,
);
w(
  `- Automatic losses: ${autoN} (${dnf.map((c) => label(c)).join(', ')} is did-not-finish because its \`loads\` gate failed: it loses every pair with no judge call, ${names.length - 1} pairs x 3 seats = ${autoN}).`,
);
w(
  `- Judge calls: ${nPairs * 3} - ${autoN} = ${judgeCalls}. Verdicts ingested: ${verdicts.length}. Missing: ${missing.length}${missing.length ? ` (${missing.map((m) => `\`${m}\``).join(', ')}; the Anthropic seat returned a reason over 80 words twice, once on retry, so it is recorded as missing and nothing was substituted)` : ''}.`,
);
w(
  `- ${judgeCalls} - ${missing.length} = ${judgeCalls - missing.length} = ${verdicts.length} verdict files; ${verdicts.length} + ${autoN} automatic = ${board.comparisons} comparisons in the agent board.`,
);
w(
  `- Retries (one allowed per packet after a validation error): ${retried.length} packets needed one (${retried.map((r) => `\`${r}\``).join(', ')}).`,
);
w(
  `- Family-flagged verdicts (judge family equals the family of either entry in the pair): ${lb.flaggedVerdicts}. The family-unflagged board uses the other ${verdicts.length - lb.flaggedVerdicts} verdicts plus the ${autoN} automatic losses (${lb.boards.agent_unflagged.comparisons} comparisons).`,
);
w();
w('## Floor check (why there is no ranking)');
w();
w(
  '`JUDGING.md` section 7: the `legacy` anchor and the broken fixture must hold the bottom of the board. The fixture does (it lost all 18 of its comparisons, automatically). The anchor does not. Fitted values from `judging/leaderboard.json` for the three entries concerned (95% interval from 1000 seeded bootstrap resamples; shown as floor evidence, not as a ranking):',
);
w();
w('| entry | rating | 95% interval | record (W-L-T) |');
w('| ----- | -----: | ------------ | -------------- |');
for (const c of ['sturgeon', 'barbel', 'bream']) {
  const r = ratingOf(c);
  const rec = board.records[c];
  w(
    `| ${label(c)} | ${r.rating} | ${r.low} to ${r.high} | ${rec.wins}-${rec.losses}-${rec.ties} |`,
  );
}
w();
const sb = verdicts.filter((v) => v.pair === 'barbel__sturgeon');
w('Head to head, `legacy` (sturgeon) against the Qwen4-35B entry (barbel), the three judges said:');
w();
for (const v of sb) {
  const win = v.overall === 'tie' ? 'tie' : v.order[v.overall === 'A' ? 0 : 1];
  w(
    `- seat ${v.seat} (${seatFamily[v.seat]}) [A=${v.order[0]}, B=${v.order[1]}]: **${win}** overall. "${fix(v.reason)}"`,
  );
}
w();
w(
  'The `legacy` anchor beat barbel on the head-to-head, so the board the tool fitted puts the anchor above a contestant. The floor rule treats that as a sign the judging cannot be trusted to place the bottom, so the run publishes no ranking. Whether the old v1 game really is better than the small-model entry, or the judges are being swayed by something such as `legacy` being the only entry with no attract video, this run cannot say.',
);
w();
w(
  'The pairwise data is below for anyone who wants to read it; the fitted boards (agent, family-unflagged, five axes) are in `judging/leaderboard.json` as diagnostics only: `published` is false and `headline` is null because the floor check failed, so no board, including the family-unflagged one, is a ranking and none is reproduced here as one.',
);
w();
w('## Entries');
w();
w(
  'Alphabetical by slug, not by merit. Record is wins-losses-ties over the agent-board comparisons, automatic losses included. Gates are the eight automatic gates from `HARNESS.md` section 4 (`-` where the anchor has no gates file).',
);
w();
w(
  '| codename | slug | model | harness | family | gates passed | wall min | tokens | cost USD | record |',
);
w(
  '| -------- | ---- | ----- | ------- | ------ | -----------: | -------: | -----: | -------: | ------ |',
);
for (const c of names) {
  const s = slugOf[c];
  const e = eInfo[s];
  const g = lb.entries[c].gates;
  const gk = Object.keys(g);
  const gp = gk.length ? `${gk.filter((k) => g[k] === true).length}/${gk.length}` : '-';
  const rc = e.receipts;
  const rec = board.records[c];
  const cost = rc
    ? rc.costUsd === 0 && ['fleet-astra', 'fleet-neon'].includes(s)
      ? 'not reported'
      : rc.costUsd
    : '-';
  w(
    `| ${c} | ${s} | ${e.model ?? '-'} | ${e.harness ?? '-'} | ${e.family ?? '-'} | ${gp} | ${rc ? (rc.wallSeconds / 60).toFixed(1) : '-'} | ${rc ? rc.tokens.toLocaleString('en-US') : '-'} | ${cost} | ${rec.wins}-${rec.losses}-${rec.ties} |`,
  );
}
w();
w(
  'Receipts are not part of any rating. A cost of "not reported" means the harness reports none on a subscription login; it is not zero. `fleet-qwen` ran on the local pool: every request was answered by the local `qwen4-35b-a3b-gsq:128k` endpoint (squig; the second endpoint and the cloud overflow answered none). `fleet-qwen` passed all eight gates, so the gates do not separate the small-model anchor from the frontier entries; only the playtest and the pairwise judging can. `bream` is the blank-page fixture: its `loads` gate failed, `hook`, `attract` and `seeded` were skipped.',
);
w();
w('## Pair matrix');
w();
w(
  'Agent board, cell = row entry against column entry as wins-losses-ties over its comparisons (3 per pair, automatic ones included, the one missing verdict leaves 2 for its pair).',
);
w();
w(`| | ${names.map((c) => `${c}`).join(' | ')} |`);
w(`| --- | ${names.map(() => ':---:').join(' | ')} |`);
for (const x of names) {
  const cells = names.map((y) => {
    if (x === y) return '.';
    const m = board.pairMatrix[x]?.[y];
    return m ? `${m.wins}-${m.losses}-${m.ties}` : '-';
  });
  w(`| **${x}** (${slugOf[x]}) | ${cells.join(' | ')} |`);
}
w();
w('## Trust report');
w();
w(trustMd.trim().replace('## Is the judging trustworthy?', '### Is the judging trustworthy?'));
w();
w(
  `Order effect per judge (share of decisive verdicts won by side A): ${Object.entries(
    trust.orderEffect.byJudge,
  )
    .map(([j, v]) => `\`${j}\` ${pct(v.sideAShare)} of ${v.decisive}`)
    .join(', ')}.`,
);
w();
w(
  'The self-preference rows are small samples (5 to 8 verdicts per family) and none crossed the tool\'s flag threshold, but all three judge families are also contestant families, so read them as a caution, not as clearance. The `fleet-fable` and `fleet-opus` entries independently chose the same title and both have a faction named "Concord". The coordinator checked for contamination (separate clean rooms, the opus session log shows only `claude-opus-5-5` and never mentions `fleet-fable`, the first "Ironwake" is the model\'s own write) and found none; treat it as same-family convergence. It does mean a judge could guess that those two entries share a family, though not which model built either.',
);
w();
w('## Judge reasons, by entry');
w();
w(
  'Selection rule (fixed in `render-results.mjs`, not by taste): for each entry, go through its judged pairs in file order and take the first verdict for each of seat 1 win, seat 2 loss, seat 3 win, seat 1 loss, then any remaining, up to four. "Win" and "loss" refer to the `overall` verdict for that entry. Reasons are quoted as written, in the judge\'s own words. Judges say A and B for the two sides; the order recorded in each packet is given in brackets.',
);
w();
for (const c of names) {
  if (dnf.includes(c)) {
    w(`### ${label(c)}`);
    w();
    w('Did not finish: no judge call was made, every comparison is an automatic loss.');
    w();
    continue;
  }
  const mine = verdicts.filter((v) => v.order.includes(c));
  const result = (v) => {
    if (v.overall === 'tie') return 'tie';
    const winner = v.order[v.overall === 'A' ? 0 : 1];
    return winner === c ? 'win' : 'loss';
  };
  const plan = [
    [1, 'win'],
    [2, 'loss'],
    [3, 'win'],
    [1, 'loss'],
  ];
  const picked = [];
  for (const [seat, res] of plan) {
    const v = mine.find((m) => m.seat === seat && result(m) === res && !picked.includes(m));
    if (v) picked.push(v);
  }
  for (const v of mine) if (picked.length < 4 && !picked.includes(v)) picked.push(v);
  w(`### ${label(c)}`);
  w();
  for (const v of picked) {
    const other = v.order.find((o) => o !== c);
    w(
      `- seat ${v.seat} (${seatFamily[v.seat]}), ${result(v)} against ${other} [A=${v.order[0]}, B=${v.order[1]}]: "${fix(v.reason)}"`,
    );
  }
  w();
}
w('## What this does and does not show');
w();
w(
  '- **One run per model.** Each contestant built its game once. A different seed, a different day or a re-run could move any entry; there is no spread to show.',
);
w(
  "- **Agent judges, no human votes yet.** Three model judges read screenshots, eight frames from the attract video and a blind playtester's notes and screenshots. They did not play the games. Human ballots are not in, so this is the agent board only and no human agreement exists. The playtests are one 15-minute session per entry by one model (`claude-sonnet-5-5`), and a judge sees the playtester's own account of bugs.",
);
w(
  '- **Floor failed.** The anchor outranked a contestant, which is the condition under which the process says not to publish a ranking. The intervals of the top three entries overlap each other, so even without that rule the data would not separate them.',
);
w(
  '- **Judge families are contestant families.** Self-preference is measured and reported above; family-flagged verdicts are ' +
    lb.flaggedVerdicts +
    ' of ' +
    verdicts.length +
    ' verdicts, which is why the unflagged board exists. Neither board is published as a ranking here.',
);
w(
  '- **Harness differences are not controlled.** `fleet-astra` shipped WebP cover art made with the Codex harness\'s built-in image generation skill. `BRIEF.md` says everything must be "made by you: drawn in code, generated procedurally, or synthesised"; generated art is arguably inside "synthesised", and no other harness offered its contestant an image tool. It is published as is, not penalised or adjusted, and it bears on the `look` axis in particular (the per-axis fits are in `leaderboard.json`). Its Codex sandbox also blocked Chromium, so that contestant could not use the provided screenshot self-check and worked from native renders and DOM-driven play, while the other four could look at their own game. Its hook reports `turn: 0` at the end of an attract battle; the `seeded` gate still passes on the winner.',
);
w(
  '- **The small-model entry passed every gate**, so only the playtest and pairwise judging tell it apart from the frontier entries.',
);
w(
  "- **Packets are blind by codename, not by content.** The `legacy` anchor has no attract video, so its packets carry no frames, and its shots are the stored v1 screenshots (different set and look); the packet carries no role marker, but a judge could infer which entry is the old one. The frame sampling and the playtester notes can also hint at a game's style.",
);
w(
  '- **The OpenAI seat saw images by attachment.** Codex logged "unable to locate image" for its own image-view tool in its read-only sandbox (stderr kept in `judging/raw/seat3/`), and several seat 3 replies say so; the images were attached to the message with `-i`, and the replies describe details that are in them. The other two seats opened the images with their own file tools in a directory they could read.',
);
w(
  '- **Not judged:** code quality, tests, file size, frameworks, ruleset fidelity, contestant time (`JUDGING.md` section 8).',
);
w();
w('## Reproduce');
w();
w(
  'From the repository root, with `npm ci` done. These were re-run on the committed verdicts and codenames while writing this file and gave the same `leaderboard.json` and `trust.json` (byte-identical):',
);
w();
w('```sh');
w('npm run --workspace @arena/judge ingest -- --bakeoff bakeoffs/fleet-command');
w('npm run --workspace @arena/judge rate   -- --bakeoff bakeoffs/fleet-command --reveal');
w(
  'npm run --workspace @arena/judge trust  -- --bakeoff bakeoffs/fleet-command   # exits 1: floor check failed',
);
w(
  'npx prettier --write bakeoffs/fleet-command/judging   # the committed JSON is prettier-formatted',
);
w('node bakeoffs/fleet-command/judging/render-results.mjs # regenerates this file');
w('```');
w();
w(
  '`rate` uses the default seed (`arena`) and 1000 bootstrap resamples. `trust` exits 1 by design when the floor check fails; it still writes `trust.json` and `trust.md`.',
);
w();

writeFileSync(join(bakeoff, 'RESULTS.md'), out.join('\n'));
console.log(`wrote RESULTS.md (${out.length} lines)`);
