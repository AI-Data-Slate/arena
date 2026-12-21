import type { Comparison, Families } from './types';

/** Family of the entry behind a codename (families.json keys may be slugs or codenames). */
export function entryFamily(
  families: Families | null,
  codename: string,
  slugOf: Record<string, string>,
): string | undefined {
  return families?.entries[codename] ?? families?.entries[slugOf[codename]];
}

/** A verdict is flagged when the judge shares a model family with either entry. */
export function isFlagged(
  c: Comparison,
  families: Families | null,
  slugOf: Record<string, string>,
): boolean {
  const jf = families?.judges[c.judge];
  if (!jf) return false;
  return entryFamily(families, c.a, slugOf) === jf || entryFamily(families, c.b, slugOf) === jf;
}
