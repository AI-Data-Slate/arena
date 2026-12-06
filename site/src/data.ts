/** Arena data helpers. Pure functions here are shared by the site and unit tests. */
export interface DemoReceipts {
  wall_minutes: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  transcript_ref: string;
  nudges: string[];
}

export interface DemoManifest {
  title: string;
  slug: string;
  family: string;
  model: string;
  harness: string;
  route: string;
  date: string;
  prompt_ref: string;
  receipts: DemoReceipts;
  scores: Record<string, number>;
  tags: string[];
}

export interface DemoFilters {
  model: string;
  harness: string;
  family: string;
}

export interface GalleryState {
  filters: DemoFilters;
}

export const EMPTY_FILTERS: DemoFilters = { model: '', harness: '', family: '' };

export function resetFilters(): GalleryState {
  return { filters: { ...EMPTY_FILTERS } };
}

export async function loadDemos(base: string): Promise<DemoManifest[]> {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  const response = await fetch(`${prefix}demos.json`);
  if (!response.ok) throw new Error(`demos.json: HTTP ${response.status}`);
  return (await response.json()) as DemoManifest[];
}

export function filterDemos(demos: DemoManifest[], filters: DemoFilters): DemoManifest[] {
  return demos.filter(
    (d) =>
      (!filters.model || d.model === filters.model) &&
      (!filters.harness || d.harness === filters.harness) &&
      (!filters.family || d.family === filters.family),
  );
}

export function filterOptions(demos: DemoManifest[], key: keyof DemoFilters): string[] {
  return [...new Set(demos.map((d) => d[key]))].sort((a, b) => a.localeCompare(b));
}

export function contestantsFor(demos: DemoManifest[], bakeoffId: string): DemoManifest[] {
  const tag = `bakeoff:${bakeoffId}`;
  return demos.filter((d) => d.tags.includes(tag));
}

/** Score badge text for a demo; null when unscored. */
export function highestScore(demo: DemoManifest): string | null {
  const values = Object.values(demo.scores).filter((n) => Number.isFinite(n));
  if (values.length === 0) return null;
  const overall = demo.scores.overall;
  const value = Number.isFinite(overall)
    ? overall
    : values.reduce((a, b) => a + b, 0) / values.length;
  return `${Number(value.toFixed(1))} / 10`;
}

export function formatDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : date.toISOString().slice(0, 10);
}

/** Optional mobile screenshot tag: shot:<relative path>. */
export function shotFor(demo: DemoManifest): string | null {
  return demo.tags.find((t) => t.startsWith('shot:'))?.slice(5) ?? null;
}
