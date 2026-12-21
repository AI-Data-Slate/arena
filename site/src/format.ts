/** Display formatting shared by the page renderers. */
export function money(usd: number): string {
  return usd >= 100 ? `$${Math.round(usd)}` : `$${usd.toFixed(2)}`;
}

export function minutes(value: number): string {
  return `${Number(value.toFixed(1))} min`;
}

export function tokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${Math.round(count / 1_000)}k`;
  return String(count);
}

export function titleCase(slug: string): string {
  return slug
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function effortText(
  effort: string | Record<string, string | number | boolean> | undefined,
): string | null {
  if (effort === undefined) return null;
  if (typeof effort === 'string') return effort;
  return Object.entries(effort)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(', ');
}

/** Resolve a manifest-relative media path against the site base, or null when unsafe/absent. */
export function mediaUrl(base: string, rel: string | undefined | null): string | null {
  if (!rel || !/^[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/.test(rel)) return null;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${rel.split('/').map(encodeURIComponent).join('/')}`;
}
