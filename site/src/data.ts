/** Arena data helpers. Pure functions here are shared by the site and unit tests. */
import type { BoardEntry, Leaderboard, RecordRow } from './leaderboard.js';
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
  /** Optional v2 fields (see schema/demo.schema.json). v1 manifests omit all of them. */
  id?: string;
  tagline?: string;
  controls?: string;
  bakeoff?: string;
  effort?: string | Record<string, string | number | boolean>;
  evidence?: DemoEvidence;
  gates?: Record<string, boolean>;
  /** Build-time additions to demos.json. */
  role?: 'anchor' | 'broken';
  codename?: string;
  status?: 'ok' | 'dnf';
  dnf_reason?: string;
}

export interface DemoEvidence {
  poster?: string;
  video?: string;
  shots?: string[];
  playtest?: string;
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

export interface BakeoffInfo {
  id: string;
  title: string;
  question: string;
  status: 'current' | 'legacy';
  leaderboard: string | null;
  docs: Record<string, string>;
  fixture: boolean;
}

export interface Arena {
  demos: DemoManifest[];
  bakeoffs: BakeoffInfo[];
  boards: Record<string, Leaderboard>;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** Everything the pages need: manifests, bake-off index and any published leaderboards. */
export async function loadArena(base: string): Promise<Arena> {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  const [demos, index] = await Promise.all([
    loadDemos(base),
    getJson<{ bakeoffs: BakeoffInfo[] }>(`${prefix}arena.json`).catch(() => ({ bakeoffs: [] })),
  ]);
  const boards: Record<string, Leaderboard> = {};
  await Promise.all(
    index.bakeoffs.map(async (b) => {
      if (b.leaderboard) boards[b.id] = await getJson<Leaderboard>(`${prefix}${b.leaderboard}`);
    }),
  );
  return { demos, bakeoffs: index.bakeoffs, boards };
}

/** Entries of one bake-off in board order (ranked first, then unranked ones by title). */
export function entriesOf(arena: Arena, bakeoffId: string): DemoManifest[] {
  const board = arena.boards[bakeoffId];
  const order = board?.boards[board.headline]?.entries.map((e) => e.id) ?? [];
  const mine = arena.demos.filter((d) => d.bakeoff === bakeoffId);
  const rank = (d: DemoManifest): number => {
    const at = order.indexOf(d.id ?? '');
    return at === -1 ? order.length : at;
  };
  return mine.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

/**
 * The entry the home hero shows while no ranking is published: any contestant that built, at
 * random, so the page implies no order. Anchors and the broken fixture are never picked.
 */
export function pickShowcase(
  entries: DemoManifest[],
  random: () => number = Math.random,
): DemoManifest | undefined {
  const pool = entries.filter((d) => !d.role && d.status !== 'dnf');
  return pool[Math.floor(random() * pool.length)];
}

/** The plain record of an entry on a board that publishes no ranking. */
export function recordOf(arena: Arena, demo: DemoManifest): RecordRow | undefined {
  const board = demo.bakeoff ? arena.boards[demo.bakeoff] : undefined;
  if (board?.published !== false) return undefined;
  return board.records?.find((r) => r.id === (demo.id ?? demo.slug));
}

export function boardEntry(arena: Arena, demo: DemoManifest): BoardEntry | undefined {
  const board = demo.bakeoff ? arena.boards[demo.bakeoff] : undefined;
  return board?.boards[board.headline]?.entries.find((e) => e.id === demo.id);
}
