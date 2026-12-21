import { fitWithInterval, type Game } from './bt';
import { isDidNotFinish, loadCodenames, loadEntries, loadFamilies, readGates } from './entries';
import { runIngest, autoLosses } from './ingest';
import { isFlagged } from './family';
import { floorCheck, type FloorResult } from './floor';
import { AXES, type Axis, type Comparison, type Entry, type Families, type Side } from './types';
import { type Paths, makeRng, writeJson } from './util';

export interface RatedEntry {
  codename: string;
  rank: number;
  rating: number;
  low: number;
  high: number;
  /** Codenames whose 95% intervals overlap this one. */
  notSeparatedWith: string[];
}

export interface Record3 {
  wins: number;
  losses: number;
  ties: number;
}

export interface Board {
  id: 'agent' | 'agent_unflagged' | 'human';
  comparisons: number;
  overall: RatedEntry[];
  axes: Record<Axis, RatedEntry[]>;
  records: Record<string, Record3>;
  /** pairMatrix[x][y] = how x did against y. */
  pairMatrix: Record<string, Record<string, Record3>>;
}

export interface Leaderboard {
  version: 1;
  seed: string;
  bootstrap: number;
  revealed: boolean;
  headline: { board: Board['id']; reason: string } | null;
  entries: Record<string, Record<string, unknown>>;
  boards: Partial<Record<Board['id'], Board>>;
  floor: FloorResult;
  /** Ranking may only be published when the floor check passed. */
  published: boolean;
  flaggedVerdicts: number | null;
}

export function outcome(c: Comparison, axis: Axis | 'overall'): Side {
  return axis === 'overall' ? c.overall : c.axes[axis];
}

function rankRows(codes: string[], iv: ReturnType<typeof fitWithInterval>): RatedEntry[] {
  const rows = codes
    .map((codename, k) => ({ codename, ...iv[k] }))
    .sort((x, y) => y.rating - x.rating || (x.codename < y.codename ? -1 : 1));
  return rows.map((r, k) => ({
    codename: r.codename,
    rank: k + 1,
    rating: round(r.rating),
    low: round(r.low),
    high: round(r.high),
    notSeparatedWith: rows
      .filter((o) => o !== r && o.low <= r.high && r.low <= o.high)
      .map((o) => o.codename),
  }));
}

const round = (x: number): number => Math.round(x * 10) / 10;

export function buildBoard(
  id: Board['id'],
  comps: Comparison[],
  seed: string,
  resamples: number,
): Board {
  const codes = [...new Set(comps.flatMap((c) => [c.a, c.b]))].sort();
  const idx = new Map(codes.map((c, k) => [c, k]));
  const records: Record<string, Record3> = {};
  const pairMatrix: Record<string, Record<string, Record3>> = {};
  const cell = (x: string, y: string): Record3 => {
    pairMatrix[x] ??= {};
    return (pairMatrix[x][y] ??= { wins: 0, losses: 0, ties: 0 });
  };
  for (const c of codes) records[c] = { wins: 0, losses: 0, ties: 0 };
  for (const c of comps) {
    const [x, y] = [cell(c.a, c.b), cell(c.b, c.a)];
    const [rx, ry] = [records[c.a], records[c.b]];
    if (c.overall === 'tie') {
      for (const r of [x, y, rx, ry]) r.ties++;
    } else {
      const [w, l, rw, rl] = c.overall === 'A' ? [x, y, rx, ry] : [y, x, ry, rx];
      w.wins++;
      l.losses++;
      rw.wins++;
      rl.losses++;
    }
  }
  const fit = (axis: Axis | 'overall'): RatedEntry[] => {
    const games: Game[] = comps.map((c) => {
      const o = outcome(c, axis);
      return {
        i: idx.get(c.a) as number,
        j: idx.get(c.b) as number,
        score: o === 'A' ? 1 : o === 'B' ? 0 : 0.5,
      };
    });
    return rankRows(
      codes,
      fitWithInterval(codes.length, games, makeRng(`${seed}:${id}:${axis}`), resamples),
    );
  };
  const axes = Object.fromEntries(AXES.map((a) => [a, fit(a)])) as Board['axes'];
  return { id, comparisons: comps.length, overall: fit('overall'), axes, records, pairMatrix };
}

const HUMAN_MIN_VOTES = 30;

export interface RateInput {
  comparisons: Comparison[];
  human: Comparison[];
  entries: Entry[];
  codenames: Record<string, string>;
  families: Families | null;
  gates?: Record<string, Record<string, boolean | null>>;
  /** Codenames that did not finish; they lose by rule and are left out of the floor check. */
  didNotFinish?: string[];
  seed: string;
  bootstrap: number;
  reveal: boolean;
}

export function buildLeaderboard(input: RateInput): Leaderboard {
  const { entries, codenames, families } = input;
  const slugOf = Object.fromEntries(Object.entries(codenames).map(([s, c]) => [c, s]));
  const boards: Leaderboard['boards'] = {};
  const agent = input.comparisons;
  boards.agent = buildBoard('agent', agent, input.seed, input.bootstrap);
  let flagged: number | null = null;
  if (families) {
    const flags = agent.map((c) => isFlagged(c, families, slugOf));
    flagged = flags.filter(Boolean).length;
    boards.agent_unflagged = buildBoard(
      'agent_unflagged',
      agent.filter((_, k) => !flags[k]),
      input.seed,
      input.bootstrap,
    );
  }
  if (input.human.length > 0) {
    boards.human = buildBoard('human', input.human, input.seed, input.bootstrap);
  }

  const covered = new Set(input.human.flatMap((c) => [c.a, c.b]));
  const everyEntry = boards.agent.overall.every((r) => covered.has(r.codename));
  let headline: Leaderboard['headline'] = {
    board: 'agent',
    reason: 'agent board is the only board',
  };
  const topAgent = boards.agent.overall[0]?.codename;
  const topUnflagged = boards.agent_unflagged?.overall[0]?.codename;
  if (boards.human && input.human.length >= HUMAN_MIN_VOTES && everyEntry) {
    headline = { board: 'human', reason: `${input.human.length} human votes cover every entry` };
  } else if (boards.agent_unflagged && topUnflagged !== topAgent) {
    headline = {
      board: 'agent_unflagged',
      reason: 'top place differs once family-flagged verdicts are removed',
    };
  } else if (boards.agent_unflagged) {
    headline = {
      board: 'agent',
      reason: 'top place is the same with and without flagged verdicts',
    };
  }
  if (boards.agent.overall.length === 0) headline = null;

  const floorCodes = entries
    .filter((e) => e.role === 'anchor' || e.role === 'broken')
    .map((e) => codenames[e.slug])
    .filter((cn) => cn && !input.didNotFinish?.includes(cn));
  const floor = floorCheck(
    boards.agent.overall.filter((r) => !input.didNotFinish?.includes(r.codename)),
    floorCodes,
  );
  // A failed floor check vacates every board: no headline is named (JUDGING.md: no ranking is published).
  if (!floor.passed) headline = null;

  const ent: Leaderboard['entries'] = {};
  for (const e of entries) {
    const cn = codenames[e.slug];
    if (!cn) continue;
    const row: Record<string, unknown> = {
      role: e.role ?? 'contestant',
      gates: input.gates?.[cn] ?? {},
    };
    if (input.reveal) {
      Object.assign(row, {
        slug: e.slug,
        model: e.model,
        harness: e.harness,
        family: e.family,
        receipts: e.receipts,
      });
    }
    ent[cn] = row;
  }
  return {
    version: 1,
    seed: input.seed,
    bootstrap: input.bootstrap,
    revealed: input.reveal,
    headline,
    entries: ent,
    boards,
    floor,
    published: floor.passed,
    flaggedVerdicts: flagged,
  };
}

export interface RateOptions {
  seed?: string;
  bootstrap?: number;
  reveal?: boolean;
  allowRejected?: boolean;
}

export function runRate(p: Paths, opts: RateOptions = {}): Leaderboard {
  const ing = runIngest(p);
  if (ing.rejected.length > 0 && !opts.allowRejected) {
    const msg = ing.rejected.map((r) => `  ${r.file}: ${r.message}`).join('\n');
    throw new Error(`${ing.rejected.length} verdict/ballot file(s) rejected:\n${msg}`);
  }
  const entries = loadEntries(p);
  const codenames = loadCodenames(p);
  const gates = Object.fromEntries(Object.values(codenames).map((cn) => [cn, readGates(p, cn)]));
  const lb = buildLeaderboard({
    comparisons: [...ing.comparisons.filter((c) => c.source === 'agent'), ...autoLosses(p)],
    human: ing.comparisons.filter((c) => c.source === 'human'),
    entries,
    codenames,
    families: loadFamilies(p),
    gates,
    didNotFinish: entries
      .filter((e) => isDidNotFinish(p, e, codenames[e.slug]))
      .map((e) => codenames[e.slug]),
    seed: opts.seed ?? 'arena',
    bootstrap: opts.bootstrap ?? 1000,
    reveal: opts.reveal ?? false,
  });
  writeJson(p.leaderboard, lb);
  return lb;
}
