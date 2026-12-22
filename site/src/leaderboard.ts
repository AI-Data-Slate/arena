/** Leaderboard shape (JUDGING.md section 6) and the pure helpers the board views share. */
export const AXES = ['fun', 'look', 'juice', 'clarity', 'ambition'] as const;
export type Axis = (typeof AXES)[number];

export const AXIS_HELP: Record<Axis, string> = {
  fun: 'Real decisions, and you want another turn.',
  look: 'Art direction, ships, battlefield, typography, layout.',
  juice: 'Motion, weapon and damage effects, sound, feedback.',
  clarity: 'You can tell what to do, what is possible and what just happened.',
  ambition: 'How much game is here, and how much of it is finished.',
};

export interface Receipts {
  wall_minutes: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
}

export interface BoardEntry {
  id: string;
  codename: string;
  rating: number;
  lo: number;
  hi: number;
  wins: number;
  losses: number;
  ties: number;
  axes: Record<Axis, number>;
  gates: { passed: number; total: number };
  dnf?: boolean;
  anchor?: boolean;
  receipts?: Receipts;
}

export interface Cell {
  w: number;
  l: number;
  t: number;
}

/** Where the comparisons on a board came from. */
export interface Tally {
  judged: number;
  automatic: number;
  missing: number;
  judges: number;
  /** Entries that did not finish and therefore lose every pair without a judge call. */
  dnf: number;
}

export interface Board {
  verdicts: number;
  tally?: Tally;
  entries: BoardEntry[];
  matrix: { ids: string[]; cells: Array<Array<Cell | null>> };
}

/** One entry's plain record, shown instead of a rating when no ranking is published. */
export interface RecordRow {
  id: string;
  codename: string;
  wins: number;
  losses: number;
  ties: number;
  gates: { passed: number; total: number };
  dnf?: boolean;
}

export interface Trust {
  floor_check: { passed: boolean; detail: string };
  judge_agreement: number;
  family_agreement?: Array<{ pair: string; rate: number }>;
  order_effect: number;
  self_preference: Array<{ family: string; own: number; others: number; gap?: number; n?: number }>;
  human_agreement: number | null;
  flagged_changes_top?: boolean;
}

export interface Leaderboard {
  bakeoff: string;
  generated: string;
  headline: 'agent' | 'human';
  /** False when the floor check failed: records, pair matrix and trust report only, no ranking. */
  published?: boolean;
  withheld?: string;
  records?: RecordRow[];
  boards: { agent: Board; human?: Board };
  trust: Trust;
}

export type BoardKind = 'agent' | 'human';

/** Entries (already sorted by rating) whose 95% interval overlaps the one at `index`. */
export function overlapping(entries: BoardEntry[], index: number): number[] {
  const me = entries[index];
  if (!me) return [];
  const out: number[] = [];
  entries.forEach((other, i) => {
    if (i !== index && other.lo <= me.hi && me.lo <= other.hi) out.push(i);
  });
  return out;
}

/** "#2" or "#2–#4" style label for the ranks an entry is not separated from. */
export function notSeparatedLabel(ranks: number[]): string {
  if (ranks.length === 0) return '';
  const sorted = [...ranks].sort((a, b) => a - b).map((r) => r + 1);
  const contiguous = sorted.every((r, i) => i === 0 || r === (sorted[i - 1] ?? 0) + 1);
  return contiguous && sorted.length > 1
    ? `#${sorted[0]}–#${sorted[sorted.length - 1]}`
    : sorted.map((r) => `#${r}`).join(', ');
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const plural = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Judged verdicts, automatic losses and gaps, stated separately. */
export function tallyText(board: Board): string {
  const t = board.tally;
  if (!t) return `${board.verdicts} pairwise verdicts`;
  const parts = [
    `${plural(t.judged, 'judged verdict')} from ${WORDS[t.judges] ?? t.judges} agent judge${t.judges === 1 ? '' : 's'}`,
  ];
  // Two entries that did not finish tie each other, so those are not all losses.
  if (t.automatic > 0 && t.dnf === 1)
    parts.push(
      `${t.automatic} automatic loss${t.automatic === 1 ? '' : 'es'} for the entry that did not finish`,
    );
  else if (t.automatic > 0)
    parts.push(
      `${plural(t.automatic, 'automatic result')} for the ${t.dnf} entries that did not finish`,
    );
  if (t.missing > 0) parts.push(`${plural(t.missing, 'verdict')} missing`);
  return parts.join(', ');
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function scaleOf(entries: BoardEntry[]): { min: number; max: number } {
  const min = Math.min(...entries.map((e) => e.lo));
  const max = Math.max(...entries.map((e) => e.hi));
  const pad = Math.max(10, (max - min) * 0.04);
  return { min: Math.floor(min - pad), max: Math.ceil(max + pad) };
}
