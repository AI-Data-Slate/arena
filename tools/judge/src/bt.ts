import { type Rng } from './util';

/** One comparison between entry indices; `score` is the win share of `i` (1, 0.5 or 0). */
export interface Game {
  i: number;
  j: number;
  score: number;
}

/** Natural-log strength to rating points: 400 / ln(10) per ln unit, centred on 1000. */
export const RATING_SCALE = 400 / Math.LN10;
export const RATING_CENTRE = 1000;

/** Weight of a phantom average opponent per entry; keeps all-win/all-loss entries finite. */
const PRIOR = 0.5;

export function toRating(logStrength: number): number {
  return RATING_CENTRE + RATING_SCALE * logStrength;
}

export function buildWins(n: number, games: Game[]): number[][] {
  const w = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (const g of games) {
    w[g.i][g.j] += g.score;
    w[g.j][g.i] += 1 - g.score;
  }
  return w;
}

/**
 * Bradley-Terry maximum likelihood by minorise-maximise (Hunter 2004), with a small phantom
 * opponent of average strength. Returns log strengths with mean zero.
 */
export function fitBT(w: number[][], start?: number[]): number[] {
  const n = w.length;
  let lp = start ? [...start] : new Array<number>(n).fill(0);
  const wins = w.map((row, i) => row.reduce((s, v) => s + v, 0) + PRIOR / 2 - (w[i][i] ?? 0));
  for (let iter = 0; iter < 5000; iter++) {
    const pi = lp.map(Math.exp);
    const next = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let denom = PRIOR / (pi[i] + 1);
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const games = w[i][j] + w[j][i];
        if (games > 0) denom += games / (pi[i] + pi[j]);
      }
      next[i] = Math.log(wins[i] / denom);
    }
    const mean = next.reduce((s, v) => s + v, 0) / n;
    let delta = 0;
    for (let i = 0; i < n; i++) {
      next[i] -= mean;
      delta = Math.max(delta, Math.abs(next[i] - lp[i]));
    }
    lp = next;
    if (delta < 1e-9) break;
  }
  return lp;
}

export function ratings(w: number[][], start?: number[]): number[] {
  return fitBT(w, start).map(toRating);
}

function percentile(sorted: number[], q: number): number {
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export interface Interval {
  rating: number;
  low: number;
  high: number;
}

/** Point fit plus a 95% percentile interval from `resamples` bootstrap resamples of the games. */
export function fitWithInterval(n: number, games: Game[], rng: Rng, resamples = 1000): Interval[] {
  if (!Number.isInteger(resamples) || resamples < 0) {
    throw new Error(`resamples must be a whole number of 0 or more, got ${resamples}`);
  }
  const base = fitBT(buildWins(n, games));
  const point = base.map(toRating);
  if (games.length === 0 || resamples === 0) {
    return point.map((r) => ({ rating: r, low: r, high: r }));
  }
  const draws: number[][] = Array.from({ length: n }, () => []);
  for (let r = 0; r < resamples; r++) {
    const sample: Game[] = new Array(games.length);
    for (let k = 0; k < games.length; k++) sample[k] = games[Math.floor(rng() * games.length)];
    const fit = fitBT(buildWins(n, sample), base);
    for (let i = 0; i < n; i++) draws[i].push(toRating(fit[i]));
  }
  return point.map((rating, i) => {
    const s = draws[i].sort((x, y) => x - y);
    return { rating, low: percentile(s, 0.025), high: percentile(s, 0.975) };
  });
}
