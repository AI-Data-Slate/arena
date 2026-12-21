#!/usr/bin/env node
/* global console, process */
// Runs ONE judge seat on ONE packet as a fresh headless session with no memory.
// usage: node run-seat.mjs <packet.json> [--dry]
// Seat 1 = Anthropic (claude -p), seat 2 = Google (agy -p), seat 3 = OpenAI (codex exec).
// The session's cwd is a new directory holding only JUDGE_PROMPT.md, the packet and the
// images the packet lists (same relative paths). Writes judging/verdicts/<pair>__seat<n>.json
// on success, raw output under judging/raw/. A malformed verdict gets ONE retry with the
// validation error; a second failure is recorded in judging/raw/missing.txt, nothing invented.
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url)); // .../judging
const bakeoff = resolve(here, '..');
const CODEX = '/home/ilintner/.codex/plugins/.plugin-appserver/codex';

const SEATS = {
  1: { id: 'claude-opus-5-5', family: 'anthropic' },
  2: { id: 'gemini-4-neon-high', family: 'google' },
  3: { id: 'gpt-6-astra', family: 'openai' },
};

const packetFile = resolve(process.argv[2]);
const dry = process.argv.includes('--dry');
const packet = JSON.parse(readFileSync(packetFile, 'utf8'));
const seat = packet.seat;
const judge = SEATS[seat];
const name = `${packet.pair}__seat${seat}`;
const outFile = join(here, 'verdicts', `${name}.json`);
const rawDir = join(here, 'raw', `seat${seat}`);
mkdirSync(rawDir, { recursive: true });
mkdirSync(join(here, 'verdicts'), { recursive: true });
if (existsSync(outFile)) {
  console.log(`${name}: already done`);
  process.exit(0);
}

// Sandbox: only the packet, the prompt and the listed images.
const box = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'judge-'));
const images = [];
for (const side of ['A', 'B']) {
  const s = packet.sides[side];
  images.push(...s.shots, ...s.frames, ...s.playtestShots);
}
for (const rel of images) {
  const dest = join(box, rel);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(bakeoff, rel), dest);
}
copyFileSync(join(here, 'packets', 'JUDGE_PROMPT.md'), join(box, 'JUDGE_PROMPT.md'));
const boxPacket = JSON.parse(JSON.stringify(packet));
for (const side of ['A', 'B']) delete boxPacket.sides[side].video; // the frames stand in for it
writeFileSync(join(box, `${name}.json`), JSON.stringify(boxPacket, null, 2));

function prompt(extra) {
  const list = images.map((p) => `- ${p}`).join('\n');
  return [
    `You are judge seat ${seat}. Your judge id is "${judge.id}".`,
    `Read JUDGE_PROMPT.md and ${name}.json in the current directory. Then view EVERY image file listed below (paths are relative to the current directory) with your image viewing tool. Do not read any other file, do not run commands, do not browse. Side A and side B are the two codenames in the packet.`,
    `When you have seen all the images, reply with the verdict JSON object and nothing else: no prose, no code fence. Use "judge": "${judge.id}", "seat": ${seat}, "pair": "${packet.pair}" and "order": ${JSON.stringify(packet.order)}.`,
    `Images:\n${list}`,
    extra ?? '',
  ].join('\n\n');
}

function invoke(text) {
  let r;
  const opts = { cwd: box, encoding: 'utf8', timeout: 1500_000, maxBuffer: 64 << 20 };
  if (seat === 1) {
    r = spawnSync(
      'claude',
      [
        '-p',
        '--model',
        'claude-opus-5-5',
        '--tools',
        'Read',
        '--allowedTools',
        'Read',
        '--setting-sources',
        'project',
        '--strict-mcp-config',
        '--disable-slash-commands',
        '--no-session-persistence',
      ],
      { ...opts, input: text },
    );
  } else if (seat === 2) {
    r = spawnSync(
      'agy',
      ['-p', text, '--model', 'gemini-4-neon-high', '--mode', 'accept-edits', '--no-server'],
      opts,
    );
  } else {
    const last = join(box, '.last-message.txt');
    // Codex has no file-read tool without shell access, so the prompt and packet are inlined
    // and the images are attached in the order the prompt lists them.
    const inline = [
      text,
      '--- JUDGE_PROMPT.md ---',
      readFileSync(join(box, 'JUDGE_PROMPT.md'), 'utf8'),
      `--- ${name}.json ---`,
      readFileSync(join(box, `${name}.json`), 'utf8'),
      'The images are attached to this message in exactly the order listed above. Do not run commands.',
    ].join('\n\n');
    const imgArgs = images.flatMap((p) => ['-i', join(box, p)]);
    r = spawnSync(
      CODEX,
      [
        'exec',
        '-m',
        'gpt-6-astra',
        '-s',
        'read-only',
        '--skip-git-repo-check',
        '--ephemeral',
        '--ignore-user-config',
        '--ignore-rules',
        '-C',
        box,
        '-o',
        last,
        ...imgArgs,
        '-',
      ],
      { ...opts, input: inline },
    );
    if (existsSync(last)) r.stdout = readFileSync(last, 'utf8');
  }
  return { out: r.stdout ?? '', err: r.stderr ?? '', code: r.status };
}

function extract(text) {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no JSON object in the reply');
  return JSON.parse(text.slice(a, b + 1));
}

const AX = ['fun', 'look', 'juice', 'clarity', 'ambition'];
const ABT = ['A', 'B', 'tie'];
function validate(v) {
  const errs = [];
  if (v.pair !== packet.pair) errs.push(`pair must be "${packet.pair}"`);
  if (v.judge !== judge.id) errs.push(`judge must be "${judge.id}"`);
  if (v.seat !== seat) errs.push(`seat must be ${seat}`);
  if (JSON.stringify(v.order) !== JSON.stringify(packet.order))
    errs.push(`order must be ${JSON.stringify(packet.order)}`);
  if (!ABT.includes(v.overall)) errs.push('overall must be "A", "B" or "tie"');
  if (!v.axes || typeof v.axes !== 'object') errs.push('axes missing');
  else {
    for (const a of AX)
      if (!ABT.includes(v.axes[a])) errs.push(`axes.${a} must be "A", "B" or "tie"`);
    for (const k of Object.keys(v.axes)) if (!AX.includes(k)) errs.push(`axes.${k} is not allowed`);
  }
  if (typeof v.reason !== 'string' || !v.reason.trim())
    errs.push('reason must be a non-empty string');
  else if (v.reason.trim().split(/\s+/).length > 80) errs.push('reason must be at most 80 words');
  for (const k of Object.keys(v))
    if (!['pair', 'judge', 'seat', 'order', 'overall', 'axes', 'reason'].includes(k))
      errs.push(`field "${k}" is not allowed`);
  return errs;
}

if (dry) {
  console.log(`${name}: sandbox ${box}, ${images.length} images`);
  process.exit(0);
}

let extra = '';
for (let attempt = 1; attempt <= 2; attempt++) {
  const t0 = Date.now();
  const { out, err, code } = invoke(prompt(extra));
  writeFileSync(join(rawDir, `${name}.try${attempt}.out.txt`), out);
  if (err) writeFileSync(join(rawDir, `${name}.try${attempt}.err.txt`), err.slice(-4000));
  let problem;
  try {
    const v = extract(out);
    const errs = validate(v);
    if (errs.length === 0) {
      writeFileSync(outFile, JSON.stringify(v, null, 2) + '\n');
      console.log(
        `${name}: ok overall=${v.overall} try=${attempt} ${Math.round((Date.now() - t0) / 1000)}s`,
      );
      process.exit(0);
    }
    problem = errs.join('; ');
  } catch (e) {
    problem = `${e.message} (exit ${code})`;
  }
  console.log(`${name}: try ${attempt} failed: ${problem}`);
  extra = `Your previous reply was rejected: ${problem}. Reply again with a valid verdict JSON object only.`;
}
appendFileSync(join(here, 'raw', 'missing.txt'), `${name}\n`);
console.log(`${name}: MISSING after retry`);
process.exit(2);
