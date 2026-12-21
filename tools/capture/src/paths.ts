import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/** Resolve a slug to `demos/<slug>`; refuses anything that is not a plain directory name. */
export async function resolveEntry(slug: string): Promise<{ dir: string; slug: string }> {
  if (!SLUG.test(slug)) throw new Error(`"${slug}" is not a valid entry slug`);
  const dir = path.join(repoRoot, 'demos', slug);
  try {
    if ((await stat(dir)).isDirectory()) return { dir, slug };
  } catch {
    // fall through to the error below
  }
  throw new Error(`no entry directory at demos/${slug}`);
}

/** Turn a `--flag <seconds>` into `{ key: ms }`, or nothing when the flag is absent. */
export function secondsFlag<K extends string>(
  key: K,
  value: string | undefined,
): Partial<Record<K, number>> {
  if (value === undefined) return {};
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error(`invalid seconds value "${value}"`);
  return { [key]: Math.round(seconds * 1000) } as Partial<Record<K, number>>;
}
