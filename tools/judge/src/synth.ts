import { assignCodenames } from './entries';
import { RATING_CENTRE, RATING_SCALE } from './bt';
import {
  AXES,
  type Axis,
  type Comparison,
  type Entry,
  type Families,
  SEATS,
  type Side,
} from './types';
import { type Rng, gaussian, makeRng, pairId } from './util';

export interface JudgeSpec {
  id: string;
  family: string;
  /** Logit divisor: 1 is a clean Bradley-Terry judge, larger is noisier. */
  noise?: number;
  /** Extra logit toward side A. */
  positionBias?: number;
  /** Extra logit toward an entry of the judge's own family. */
  selfPref?: number;
}

export interface SynthOptions {
  n: number;
  seed: string;
  /** True log strengths, strongest first. Default: 0.5 apart, floor entries far below. */
  strengths?: number[];
  judges?: JudgeSpec[];
  /** Family of each entry; default cycles anthropic, openai, google. */
  entryFamilies?: string[];
  tieRate?: number;
  /** How many entries at the bottom are the floor (first = anchor, rest = broken). */
  floorCount?: number;
  /** Repeat every packet this many times (in memory only; ids get `#k` suffix). */
  repeats?: number;
  humanVotes?: number;
}

export const FAMILIES = ['anthropic', 'openai', 'google'];

export const DEFAULT_JUDGES: JudgeSpec[] = FAMILIES.map((family) => ({
  id: `${family}-judge`,
  family,
}));

export interface Synthetic {
  entries: Entry[];
  codenames: Record<string, string>;
  /** codename -> true log strength */
  truth: Record<string, number>;
  /** codename -> per-axis true log strength */
  axisTruth: Record<string, Record<Axis, number>>;
  families: Families;
  judges: JudgeSpec[];
  comparisons: Comparison[];
  human: Comparison[];
}

/** True rating on the leaderboard scale (mean log strength maps to 1000). */
export function trueRatings(truth: Record<string, number>): Record<string, number> {
  const vals = Object.values(truth);
  const m = vals.reduce((s, v) => s + v, 0) / vals.length;
  return Object.fromEntries(
    Object.entries(truth).map(([k, v]) => [k, RATING_CENTRE + RATING_SCALE * (v - m)]),
  );
}

export interface Judgment {
  overall: Side;
  axes: Record<Axis, Side>;
}

export interface Subject {
  codename: string;
  strength: number;
  axes: Record<Axis, number>;
  family: string;
}

function pick(
  rng: Rng,
  spec: JudgeSpec,
  a: Subject,
  b: Subject,
  ds: number,
  tieRate: number,
): Side {
  if (rng() < tieRate) return 'tie';
  const delta =
    ds +
    (spec.positionBias ?? 0) +
    (spec.selfPref ?? 0) *
      ((spec.family === a.family ? 1 : 0) - (spec.family === b.family ? 1 : 0));
  return rng() < 1 / (1 + Math.exp(-delta / (spec.noise ?? 1))) ? 'A' : 'B';
}

/** One simulated judge looking at side A and side B. */
export function simulateJudgment(
  rng: Rng,
  spec: JudgeSpec,
  a: Subject,
  b: Subject,
  tieRate = 0.05,
): Judgment {
  const overall = pick(rng, spec, a, b, a.strength - b.strength, tieRate);
  const axes = Object.fromEntries(
    AXES.map((ax) => [ax, pick(rng, spec, a, b, a.axes[ax] - b.axes[ax], tieRate)]),
  ) as Record<Axis, Side>;
  return { overall, axes };
}

export function defaultStrengths(n: number, floorCount: number): number[] {
  const top = n - floorCount;
  return Array.from({ length: n }, (_, i) =>
    i < top ? (top - 1 - i) * 0.5 : -2 - (i - top) * 0.3,
  );
}

export function generateSynthetic(opts: SynthOptions): Synthetic {
  const rng = makeRng(opts.seed);
  const floorCount = opts.floorCount ?? 0;
  const strengths = opts.strengths ?? defaultStrengths(opts.n, floorCount);
  const judges = opts.judges ?? DEFAULT_JUDGES;
  const tieRate = opts.tieRate ?? 0.05;
  const famOf = (i: number): string => opts.entryFamilies?.[i] ?? FAMILIES[i % FAMILIES.length];

  const entries: Entry[] = Array.from({ length: opts.n }, (_, i) => {
    const f = i - (opts.n - floorCount);
    const role = f < 0 ? 'contestant' : f === 0 ? 'anchor' : 'broken';
    return {
      slug: `entry-${i}`,
      model: `model-${i}`,
      harness: `harness-${i}`,
      family: famOf(i),
      role,
    } as Entry;
  });
  const codenames = assignCodenames(
    entries.map((e) => e.slug),
    {},
    (m) => Math.floor(rng() * m),
  );

  const subjects: Subject[] = entries.map((e, i) => ({
    codename: codenames[e.slug],
    strength: strengths[i],
    family: famOf(i),
    axes: Object.fromEntries(AXES.map((ax) => [ax, strengths[i] + 0.3 * gaussian(rng)])) as Record<
      Axis,
      number
    >,
  }));
  const truth = Object.fromEntries(subjects.map((s) => [s.codename, s.strength]));
  const axisTruth = Object.fromEntries(subjects.map((s) => [s.codename, s.axes]));
  const families: Families = {
    judges: Object.fromEntries(
      judges.flatMap((j) =>
        Array.from({ length: opts.repeats ?? 1 }, (_, rep) => [
          rep === 0 ? j.id : `${j.id}#${rep}`,
          j.family,
        ]),
      ),
    ),
    entries: Object.fromEntries(entries.map((e, i) => [e.slug, famOf(i)])),
  };

  const comparisons: Comparison[] = [];
  const toComparison = (
    pair: string,
    first: Subject,
    second: Subject,
    judge: string,
    source: 'agent' | 'human',
    j: Judgment,
  ): Comparison => ({
    pair,
    a: first.codename,
    b: second.codename,
    judge,
    source,
    overall: j.overall,
    axes: j.axes,
  });
  const sorted = [...subjects].sort((x, y) => (x.codename < y.codename ? -1 : 1));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const pair = pairId(sorted[i].codename, sorted[j].codename);
      for (let rep = 0; rep < (opts.repeats ?? 1); rep++) {
        for (let seat = 1; seat <= SEATS; seat++) {
          const spec = judges[(seat - 1) % judges.length];
          const flip = rng() < 0.5;
          const [first, second] = flip ? [sorted[j], sorted[i]] : [sorted[i], sorted[j]];
          const id = rep === 0 ? spec.id : `${spec.id}#${rep}`;
          comparisons.push(
            toComparison(
              pair,
              first,
              second,
              id,
              'agent',
              simulateJudgment(rng, spec, first, second, tieRate),
            ),
          );
        }
      }
    }
  }

  const human: Comparison[] = [];
  const humanSpec: JudgeSpec = { id: 'human', family: 'human', noise: 1.2 };
  for (let v = 0; v < (opts.humanVotes ?? 0); v++) {
    const x = Math.floor(rng() * sorted.length);
    let y = Math.floor(rng() * (sorted.length - 1));
    if (y >= x) y++;
    const [first, second] = rng() < 0.5 ? [sorted[x], sorted[y]] : [sorted[y], sorted[x]];
    human.push(
      toComparison(
        pairId(first.codename, second.codename),
        first,
        second,
        `voter-${v}`,
        'human',
        simulateJudgment(rng, humanSpec, first, second, tieRate),
      ),
    );
  }
  return { entries, codenames, truth, axisTruth, families, judges, comparisons, human };
}
