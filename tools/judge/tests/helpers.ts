import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildBoard, type Board } from '../src/rate';
import { type Synthetic } from '../src/synth';

export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'judge-test-'));
}

export function slugOf(s: Synthetic): Record<string, string> {
  return Object.fromEntries(Object.entries(s.codenames).map(([slug, cn]) => [cn, slug]));
}

export function agentBoard(s: Synthetic, resamples = 0): Board {
  return buildBoard('agent', s.comparisons, 'test', resamples);
}

/** Codenames from strongest to weakest according to the true strengths. */
export function trueOrder(s: Synthetic): string[] {
  return Object.entries(s.truth)
    .sort((x, y) => y[1] - x[1])
    .map(([cn]) => cn);
}
