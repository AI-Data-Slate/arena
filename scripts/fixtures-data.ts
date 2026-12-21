/**
 * Definitions for the sample Fleet Command data under site/fixtures/fleet-command/.
 * Everything here is invented: names, numbers and art. It exists so the showcase can be built and
 * screenshotted before real contestants and judging output exist. See site/fixtures/README.md.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const FIXTURE_DIR = 'site/fixtures/fleet-command';
export const GATE_NAMES = [
  'build',
  'size',
  'loads',
  'hook',
  'offline',
  'clean',
  'attract',
  'seeded',
] as const;
export const AXES = ['fun', 'look', 'juice', 'clarity', 'ambition'] as const;

export interface FixtureEntry {
  id: string;
  codename: string;
  title: string;
  tagline: string;
  controls: string;
  model: string;
  harness: string;
  family: string;
  hue: number;
  rating: number;
  lo: number;
  hi: number;
  humanRating: number;
  humanLo: number;
  humanHi: number;
  axes: Record<(typeof AXES)[number], number>;
  failedGates: string[];
  dnf?: boolean;
  wall: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
}

export const ENTRIES: FixtureEntry[] = [
  {
    id: 'lantern',
    codename: 'kestrel',
    title: 'Lantern Reach',
    tagline: 'Hold the lamp-line against a swarm of salvage barons.',
    controls: 'Click a ship, click a heading, Space to fire the broadside.',
    model: 'Atlas-7',
    harness: 'Plover CLI',
    family: 'alpha',
    hue: 38,
    rating: 1112,
    lo: 1031,
    hi: 1197,
    humanRating: 1060,
    humanLo: 950,
    humanHi: 1170,
    axes: { fun: 1120, look: 1090, juice: 1135, clarity: 1060, ambition: 1155 },
    failedGates: [],
    wall: 58,
    tokensIn: 2_410_000,
    tokensOut: 141_000,
    cost: 18.4,
  },
  {
    id: 'ember',
    codename: 'marlin',
    title: 'Ember Tide',
    tagline: 'Two fleets, one dying star, and a tide of burning wreckage.',
    controls: 'Drag to plot a course. Dice are rolled when you press Engage.',
    model: 'Borealis-3',
    harness: 'Quill Agent',
    family: 'beta',
    hue: 12,
    rating: 1066,
    lo: 986,
    hi: 1148,
    humanRating: 1090,
    humanLo: 980,
    humanHi: 1190,
    axes: { fun: 1050, look: 1110, juice: 1075, clarity: 1100, ambition: 1010 },
    failedGates: [],
    wall: 60,
    tokensIn: 3_050_000,
    tokensOut: 188_000,
    cost: 9.7,
  },
  {
    id: 'meridian',
    codename: 'osprey',
    title: 'Quiet Meridian',
    tagline: 'A slow, heavy duel of arcs, shields and patience.',
    controls: 'Arrow keys steer, Q/E rotate, Enter commits the turn.',
    model: 'Cinder-2',
    harness: 'Rook Runner',
    family: 'gamma',
    hue: 190,
    rating: 1010,
    lo: 931,
    hi: 1090,
    humanRating: 1020,
    humanLo: 900,
    humanHi: 1130,
    axes: { fun: 1005, look: 1020, juice: 960, clarity: 1070, ambition: 985 },
    failedGates: ['seeded'],
    wall: 60,
    tokensIn: 1_220_000,
    tokensOut: 96_000,
    cost: 4.1,
  },
  {
    id: 'gate',
    codename: 'heron',
    title: 'Tallow Gate',
    tagline: 'Guard the gate, burn the convoy, count the dice.',
    controls: 'Click to select, right-click to target, Tab to end the turn.',
    model: 'Dune-1',
    harness: 'Plover CLI',
    family: 'delta',
    hue: 280,
    rating: 952,
    lo: 880,
    hi: 1030,
    humanRating: 940,
    humanLo: 820,
    humanHi: 1050,
    axes: { fun: 940, look: 930, juice: 990, clarity: 915, ambition: 950 },
    failedGates: [],
    wall: 47,
    tokensIn: 880_000,
    tokensOut: 61_000,
    cost: 2.2,
  },
  {
    id: 'crown',
    codename: 'tern',
    title: 'Hollow Crown',
    tagline: 'A throne-world siege that never finished loading.',
    controls: 'Not available: the build did not produce a playable page.',
    model: 'Echo-9',
    harness: 'Rook Runner',
    family: 'epsilon',
    hue: 330,
    rating: 860,
    lo: 760,
    hi: 960,
    humanRating: 890,
    humanLo: 760,
    humanHi: 1000,
    axes: { fun: 840, look: 870, juice: 850, clarity: 860, ambition: 880 },
    failedGates: ['build', 'size', 'loads', 'hook', 'offline', 'clean', 'attract', 'seeded'],
    dnf: true,
    wall: 60,
    tokensIn: 600_000,
    tokensOut: 39_000,
    cost: 1.3,
  },
];

/** Verdict counts per unordered pair, three judges each: [winsOfFirst, winsOfSecond, ties]. */
const half = (n: number, human: boolean): number => (human ? Math.floor(n / 2) : n);
const PAIRS: Array<[string, string, [number, number, number]]> = [
  ['lantern', 'ember', [2, 1, 0]],
  ['lantern', 'meridian', [3, 0, 0]],
  ['lantern', 'gate', [3, 0, 0]],
  ['lantern', 'crown', [3, 0, 0]],
  ['ember', 'meridian', [2, 1, 0]],
  ['ember', 'gate', [3, 0, 0]],
  ['ember', 'crown', [3, 0, 0]],
  ['meridian', 'gate', [2, 0, 1]],
  ['meridian', 'crown', [3, 0, 0]],
  ['gate', 'crown', [3, 0, 0]],
];

interface Cell {
  w: number;
  l: number;
  t: number;
}

function matrix(human: boolean): { ids: string[]; cells: Array<Array<Cell | null>> } {
  const ids = ENTRIES.map((e) => e.id);
  const cells: Array<Array<Cell | null>> = ids.map(() => ids.map(() => null));
  for (const [a, b, [wa, wb, t]] of PAIRS) {
    const i = ids.indexOf(a);
    const j = ids.indexOf(b);
    cells[i][j] = { w: half(wa, human), l: half(wb, human), t: half(t, human) };
    cells[j][i] = { w: half(wb, human), l: half(wa, human), t: half(t, human) };
  }
  return { ids, cells };
}

function record(id: string, human: boolean): { wins: number; losses: number; ties: number } {
  const r = { wins: 0, losses: 0, ties: 0 };
  for (const [a, b, [wa, wb, t]] of PAIRS) {
    if (a === id) {
      r.wins += half(wa, human);
      r.losses += half(wb, human);
    } else if (b === id) {
      r.wins += half(wb, human);
      r.losses += half(wa, human);
    } else continue;
    r.ties += half(t, human);
  }
  return r;
}

function board(human: boolean): object {
  const ranked = [...ENTRIES].sort((a, b) =>
    human ? b.humanRating - a.humanRating : b.rating - a.rating,
  );
  return {
    verdicts: human ? 15 : 30,
    entries: ranked.map((e) => ({
      id: e.id,
      codename: e.codename,
      rating: human ? e.humanRating : e.rating,
      lo: human ? e.humanLo : e.lo,
      hi: human ? e.humanHi : e.hi,
      ...record(e.id, human),
      axes: e.axes,
      gates: { passed: GATE_NAMES.length - e.failedGates.length, total: GATE_NAMES.length },
      dnf: e.dnf === true,
      receipts: {
        wall_minutes: e.wall,
        tokens_in: e.tokensIn,
        tokens_out: e.tokensOut,
        cost_usd: e.cost,
      },
    })),
    matrix: matrix(human),
  };
}

export function buildLeaderboard(): object {
  return {
    bakeoff: 'fleet-command',
    generated: '2026-12-20',
    headline: 'agent',
    boards: { agent: board(false), human: board(true) },
    trust: {
      floor_check: { passed: true, detail: 'The did-not-finish entry ranks last on both boards.' },
      judge_agreement: 0.63,
      family_agreement: [
        { pair: 'alpha / beta', rate: 0.74 },
        { pair: 'alpha / gamma', rate: 0.69 },
        { pair: 'beta / gamma', rate: 0.71 },
      ],
      order_effect: 0.53,
      self_preference: [
        { family: 'alpha', own: 0.67, others: 0.61 },
        { family: 'beta', own: 0.58, others: 0.6 },
        { family: 'gamma', own: 0.5, others: 0.49 },
      ],
      human_agreement: 0.7,
      flagged_changes_top: false,
    },
  };
}

export function demoJson(e: FixtureEntry): object {
  const base = `bakeoffs/fleet-command/evidence/${e.codename}`;
  return {
    title: e.title,
    slug: `fleet-${e.id}`,
    family: e.family,
    model: e.model,
    harness: e.harness,
    route: e.model.toLowerCase(),
    date: '2026-12-20',
    prompt_ref: 'bakeoffs/fleet-command/BRIEF.md',
    receipts: {
      wall_minutes: e.wall,
      tokens_in: e.tokensIn,
      tokens_out: e.tokensOut,
      cost_usd: e.cost,
      transcript_ref: `bakeoffs/fleet-command/transcripts/${e.id}.md`,
      nudges: [],
    },
    scores: {},
    tags: ['bakeoff:fleet-command'],
    id: e.id,
    tagline: e.tagline,
    controls: e.controls,
    bakeoff: 'fleet-command',
    effort: 'high',
    ...(e.dnf
      ? { evidence: { shots: [] } }
      : {
          evidence: {
            poster: `${base}/poster.png`,
            video: `${base}/attract.webm`,
            shots: ['title', 'attract-3s', 'mobile'].map((s) => `${base}/shots/${s}.png`),
            playtest: `${base}/playtest.json`,
          },
        }),
    gates: Object.fromEntries(GATE_NAMES.map((g) => [g, !e.failedGates.includes(g)])),
  };
}

export function playtestJson(e: FixtureEntry): object {
  return {
    codename: e.codename,
    minutes_played: 15,
    reached_battle: true,
    finished_a_battle: e.id !== 'meridian',
    understood_controls_after_minutes: 1 + (e.hue % 5) / 2,
    softlocks: [],
    bugs: e.id === 'meridian' ? ['Result screen repeats the previous winner.'] : [],
    moments: [{ minute: 6, shot: 'attract-3s.png', note: 'Two fleets trade broadsides.' }],
    what_the_game_is:
      'Two fleets of heavy ships trade broadsides on a star map. The playtester reached a battle and read the controls without help.',
    best_thing: 'Ships drift and turn with weight, so lining up a broadside feels earned.',
    worst_thing: 'The first turn gives few hints about what the dice odds mean.',
    axes: Object.fromEntries(AXES.map((a, i) => [a, 3 + ((e.hue + i * 7) % 4)])),
  };
}

/** The sample game page for one fixture entry (title and accent hue filled in). */
export async function renderFixtureGame(
  entry: Pick<FixtureEntry, 'hue' | 'title'>,
): Promise<string> {
  const template = await readFile(path.join(process.cwd(), FIXTURE_DIR, 'game.html'), 'utf8');
  return template.replaceAll('__HUE__', String(entry.hue)).replaceAll('__TITLE__', entry.title);
}
