import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadCodenames, loadEntries, readGates, isDidNotFinish } from './entries';
import { verdictSchema } from './schemas';
import { type Entry, type Packet, type PacketSide, QUESTION, SEATS } from './types';
import {
  type Paths,
  listDir,
  makeRng,
  pairId,
  readJsonIfExists,
  writeJson,
  writeText,
} from './util';

export const FRAME_COUNT = 8;

export function judgePrompt(): string {
  return `# Judge prompt

You are one of three judges comparing two entries, **A** and **B**, of a tabletop space fleet
battle game. Each entry is shown only under a codename. You see screenshots, frames from the
entry's self-playing demo, a blind playtester's notes and screenshots, and the result of the
automatic gates. You never see source code, model names or harness names.

## Question

${QUESTION}

Answer \`overall\` with that question in mind. Then give a winner for each axis:

- **fun** — are there real decisions, and do you want another turn?
- **look** — art direction, ships, battlefield, typography, layout.
- **juice** — motion, weapon and damage effects, sound, feedback for every action.
- **clarity** — can a new player tell what to do, what is possible and what just happened?
- **ambition** — how much game is here and how much of it is finished.

Use \`tie\` only when you truly cannot separate them. Base everything on what is on screen.
Do not guess who built an entry. \`reason\` is at most 80 words, about what is on screen.

## Output

Return one JSON object and nothing else. Copy \`pair\` and \`order\` from the packet; \`order\`
is the packet's recorded side order, \`["<A codename>", "<B codename>"]\`. Add \`seat\` from the
packet. Save it as \`judging/verdicts/<pair>__<judge id>.json\`.

\`\`\`json
{
  "pair": "kestrel__marlin",
  "judge": "<judge id>",
  "seat": 1,
  "order": ["kestrel", "marlin"],
  "overall": "A | B | tie",
  "axes": { "fun": "A", "look": "B", "juice": "A", "clarity": "tie", "ambition": "A" },
  "reason": "at most 80 words, about what is on screen"
}
\`\`\`

JSON schema:

\`\`\`json
${JSON.stringify(verdictSchema, null, 2)}
\`\`\`
`;
}

function listPng(dir: string, rel: string): string[] {
  return listDir(dir, '.png').map((f) => `${rel}/${f}`);
}

function hasTool(cmd: string): boolean {
  try {
    execFileSync(cmd, ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Sample FRAME_COUNT evenly spaced frames from the attract video with ffmpeg. */
export function extractFrames(p: Paths, codename: string): string[] {
  const video = join(p.evidence, codename, 'attract.webm');
  if (!existsSync(video)) return [];
  const relDir = `judging/frames/${codename}`;
  const names = Array.from({ length: FRAME_COUNT }, (_, i) => `${relDir}/frame-${i + 1}.png`);
  if (names.every((n) => existsSync(join(p.root, n)))) return names;
  if (!hasTool('ffmpeg') || !hasTool('ffprobe')) {
    console.warn(`warning: ffmpeg/ffprobe missing, no frames sampled for ${codename}`);
    return [];
  }
  mkdirSync(join(p.root, relDir), { recursive: true });
  const probe = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video],
    { encoding: 'utf8' },
  );
  const duration = Number.parseFloat(probe.trim());
  if (!Number.isFinite(duration) || duration <= 0) return [];
  names.forEach((n, i) => {
    const t = ((i + 0.5) / FRAME_COUNT) * duration;
    execFileSync(
      'ffmpeg',
      ['-v', 'error', '-y', '-ss', t.toFixed(2), '-i', video, '-frames:v', '1', join(p.root, n)],
      { stdio: 'ignore' },
    );
  });
  return names;
}

function buildSide(p: Paths, codename: string, frames: string[], anchor: boolean): PacketSide {
  const ev = join(p.evidence, codename);
  const rel = `evidence/${codename}`;
  return {
    codename,
    shots: listPng(join(ev, 'shots'), `${rel}/shots`),
    video: existsSync(join(ev, 'attract.webm')) ? `${rel}/attract.webm` : null,
    frames,
    playtestShots: listPng(join(ev, 'playtest'), `${rel}/playtest`),
    playtest: readJsonIfExists(join(ev, 'playtest.json')),
    gates: readGates(p, codename),
    anchor,
  };
}

/** Throw when any slug, model, harness or family string of any entry appears in `text`. */
export function assertBlind(text: string, entries: Entry[], where: string): void {
  const hay = text.toLowerCase();
  for (const e of entries) {
    for (const s of [e.slug, e.model, e.harness, e.family]) {
      if (s && s.length >= 3 && hay.includes(s.toLowerCase())) {
        throw new Error(`blindness violation: "${s}" appears in ${where}`);
      }
    }
  }
}

export interface PacketRun {
  written: string[];
  kept: string[];
  skippedDidNotFinish: string[];
}

export function runPackets(
  p: Paths,
  opts: { seed?: string; force?: boolean; frames?: boolean } = {},
): PacketRun {
  const entries = loadEntries(p);
  const codenames = loadCodenames(p);
  const seed = opts.seed ?? randomBytes(8).toString('hex');
  const run: PacketRun = { written: [], kept: [], skippedDidNotFinish: [] };

  const playable: { entry: Entry; codename: string }[] = [];
  for (const entry of entries) {
    const codename = codenames[entry.slug];
    if (!codename) throw new Error(`no codename for "${entry.slug}": run codenames first`);
    if (!existsSync(join(p.evidence, codename))) continue;
    if (isDidNotFinish(p, entry, codename)) run.skippedDidNotFinish.push(codename);
    else playable.push({ entry, codename });
  }
  playable.sort((x, y) => (x.codename < y.codename ? -1 : 1));

  const sides = new Map<string, PacketSide>();
  for (const { entry, codename } of playable) {
    const frames = opts.frames === false ? [] : extractFrames(p, codename);
    sides.set(codename, buildSide(p, codename, frames, entry.role === 'anchor'));
  }

  const prompt = judgePrompt();
  assertBlind(prompt, entries, 'JUDGE_PROMPT.md');
  writeText(join(p.packets, 'JUDGE_PROMPT.md'), prompt);

  for (let i = 0; i < playable.length; i++) {
    for (let j = i + 1; j < playable.length; j++) {
      const x = playable[i].codename;
      const y = playable[j].codename;
      const pair = pairId(x, y);
      for (let seat = 1; seat <= SEATS; seat++) {
        const file = join(p.packets, `${pair}__seat${seat}.json`);
        if (existsSync(file) && !opts.force) {
          run.kept.push(file);
          continue;
        }
        const orderSeed = `${seed}:${pair}:${seat}`;
        const flip = makeRng(orderSeed)() < 0.5;
        const order: [string, string] = flip ? [y, x] : [x, y];
        const packet: Packet = {
          pair,
          seat,
          order,
          orderSeed,
          question: QUESTION,
          sides: { A: sides.get(order[0]) as PacketSide, B: sides.get(order[1]) as PacketSide },
        };
        assertBlind(JSON.stringify(packet), entries, file);
        writeJson(file, packet);
        run.written.push(file);
      }
    }
  }
  return run;
}

export function loadPackets(p: Paths): Packet[] {
  return listDir(p.packets, '.json').map(
    (f) => readJsonIfExists<Packet>(join(p.packets, f)) as Packet,
  );
}
