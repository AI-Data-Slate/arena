/** Vote mode logic: local storage, pair selection and the GitHub issue ballot. No DOM here. */
import { AXES, type Axis } from './leaderboard.js';

export type Choice = 'A' | 'B' | 'tie';

export interface Vote {
  /** Codenames in the order they were shown. */
  order: [string, string];
  overall: Choice;
  axes: Record<Axis, Choice>;
  at: string;
  sent?: boolean;
}

export const STORAGE_KEY = 'arena.votes.v1';
export const REPO = 'AI-Data-Slate/arena';
/** Keeps the prefilled issue URL comfortably under GitHub's URL length limit. */
export const MAX_URL_LENGTH = 7000;

export function pairKey(a: string, b: string): string {
  return [a, b].sort().join('__');
}

export function loadVotes(storage: Pick<Storage, 'getItem'>): Vote[] {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? (parsed as Vote[]).filter(isVote) : [];
  } catch {
    return [];
  }
}

const CHOICES = ['A', 'B', 'tie'];

function isChoice(value: unknown): value is Choice {
  return typeof value === 'string' && CHOICES.includes(value);
}

function isVote(value: unknown): value is Vote {
  const v = value as Partial<Vote> | null;
  if (!v || !Array.isArray(v.order) || v.order.length !== 2) return false;
  if (!v.order.every((o) => typeof o === 'string' && /^[a-z0-9-]{1,40}$/.test(o))) return false;
  if (!isChoice(v.overall) || typeof v.at !== 'string') return false;
  const axes = v.axes as Record<string, unknown> | null | undefined;
  return !!axes && typeof axes === 'object' && AXES.every((a) => isChoice(axes[a]));
}

export function saveVotes(storage: Pick<Storage, 'setItem'>, votes: Vote[]): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(votes));
}

/** Count of local votes per unordered pair. */
export function voteCounts(votes: Vote[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const v of votes) {
    const key = pairKey(v.order[0], v.order[1]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Pick the next pair: among all pairs, the ones with the fewest local votes (ties broken at
 * random), never the pair just shown when another exists. Side order is randomised.
 */
export function pickPair(
  codenames: string[],
  votes: Vote[],
  random: () => number = Math.random,
  avoid?: [string, string],
): [string, string] | null {
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < codenames.length; i += 1)
    for (let j = i + 1; j < codenames.length; j += 1)
      pairs.push([codenames[i] as string, codenames[j] as string]);
  if (pairs.length === 0) return null;
  const counts = voteCounts(votes);
  const avoidKey = avoid ? pairKey(avoid[0], avoid[1]) : null;
  const allowed = pairs.length > 1 ? pairs.filter(([a, b]) => pairKey(a, b) !== avoidKey) : pairs;
  const fewest = Math.min(...allowed.map(([a, b]) => counts.get(pairKey(a, b)) ?? 0));
  const best = allowed.filter(([a, b]) => (counts.get(pairKey(a, b)) ?? 0) === fewest);
  const chosen = best[Math.floor(random() * best.length)] ?? (best[0] as [string, string]);
  return random() < 0.5 ? chosen : [chosen[1], chosen[0]];
}

interface BallotVote {
  pair: string;
  order: [string, string];
  overall: Choice;
  axes: Record<Axis, Choice>;
  at: string;
}

export interface Ballot {
  schema: 'arena-ballot/1';
  bakeoff: string;
  votes: BallotVote[];
}

export function buildBallot(bakeoff: string, votes: Vote[]): Ballot {
  return {
    schema: 'arena-ballot/1',
    bakeoff,
    votes: votes.map((v) => ({
      pair: pairKey(v.order[0], v.order[1]),
      order: v.order,
      overall: v.overall,
      axes: Object.fromEntries(AXES.map((a) => [a, v.axes[a] ?? 'tie'])) as Record<Axis, Choice>,
      at: v.at,
    })),
  };
}

export function issueUrl(ballot: Ballot): string {
  const n = ballot.votes.length;
  const body = [
    `Ballot with ${n} vote${n === 1 ? '' : 's'} for ${ballot.bakeoff}, exported from vote mode.`,
    '',
    '```json',
    JSON.stringify(ballot),
    '```',
  ].join('\n');
  const params = new URLSearchParams({
    labels: 'ballot',
    title: `Ballot: ${n} vote${n === 1 ? '' : 's'} (${ballot.bakeoff})`,
    body,
  });
  return `https://github.com/${REPO}/issues/new?${params.toString()}`;
}

/** Largest prefix of unsent votes whose issue URL fits MAX_URL_LENGTH (at least one vote). */
export function nextBatch(bakeoff: string, votes: Vote[]): Vote[] {
  const unsent = votes.filter((v) => !v.sent);
  let batch = unsent;
  while (batch.length > 1 && issueUrl(buildBallot(bakeoff, batch)).length > MAX_URL_LENGTH)
    batch = batch.slice(0, batch.length - 1);
  return batch;
}
