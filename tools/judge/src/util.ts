import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Deterministic PRNG (mulberry32). */
export type Rng = () => number;

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seed: string | number): Rng {
  let s = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal draw (Box-Muller). */
export function gaussian(rng: Rng): number {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export function readJson<T>(path: string): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch (err) {
    throw new Error(`cannot read JSON ${path}: ${(err as Error).message}`);
  }
}

export function readJsonIfExists<T>(path: string): T | null {
  return existsSync(path) ? readJson<T>(path) : null;
}

export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

export function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** Sorted file names in a directory; empty when it does not exist. */
export function listDir(dir: string, suffix?: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => (suffix ? f.toLowerCase().endsWith(suffix) : true))
    .sort();
}

export function pairId(x: string, y: string): string {
  return x < y ? `${x}__${y}` : `${y}__${x}`;
}

export interface Paths {
  root: string;
  entries: string;
  evidence: string;
  judging: string;
  codenames: string;
  families: string;
  packets: string;
  verdicts: string;
  ballots: string;
  leaderboard: string;
}

export function paths(root: string): Paths {
  const judging = join(root, 'judging');
  return {
    root,
    entries: join(judging, 'entries.json'),
    evidence: join(root, 'evidence'),
    judging,
    codenames: join(judging, 'codenames.json'),
    families: join(judging, 'families.json'),
    packets: join(judging, 'packets'),
    verdicts: join(judging, 'verdicts'),
    ballots: join(judging, 'ballots'),
    leaderboard: join(judging, 'leaderboard.json'),
  };
}
