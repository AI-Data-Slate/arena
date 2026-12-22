/**
 * Bake-off data for the showcase: evidence media, judging output, codenames, vote index.
 * Real data from bakeoffs/<id>/ wins; site/fixtures/<id>/ fills in only where it is absent.
 */
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DemoManifest } from '../site/src/data.js';
import type { Axis, Board, Cell, Leaderboard, Tally, Trust } from '../site/src/leaderboard.js';
import { AXES } from '../site/src/leaderboard.js';
import { isDidNotFinish, loadCodenames, loadEntries } from '../tools/judge/src/entries.js';
import { autoLosses, runIngest } from '../tools/judge/src/ingest.js';
import { SEATS } from '../tools/judge/src/types.js';
import { paths } from '../tools/judge/src/util.js';

export interface BakeoffInfo {
  id: string;
  title: string;
  question: string;
  status: 'current' | 'legacy';
  leaderboard: string | null;
  docs: Record<string, string>;
  fixture: boolean;
}

const BLOB = 'https://github.com/AI-Data-Slate/arena/blob/main/bakeoffs';
const DEFAULT_QUESTION = 'Which of these two would you rather keep playing and show to a friend?';
const GATE_KEYS = ['build', 'size', 'loads', 'hook', 'offline', 'clean', 'attract', 'seeded'];

export async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export async function listDir(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).sort();
  } catch {
    return [];
  }
}

/** Codenames are directory names and URL parts: lowercase, no "Entry " prefix. */
export function codenameKey(raw: string): string {
  return raw
    .trim()
    .replace(/^entry\s+/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Accepts codename->slug or slug->codename maps; returns slug->codename key. */
export function slugToCodename(raw: Record<string, string>, slugs: string[]): Map<string, string> {
  const result = new Map<string, string>();
  const known = new Set(slugs);
  for (const [key, value] of Object.entries(raw)) {
    if (known.has(value)) result.set(value, codenameKey(key));
    else if (known.has(key)) result.set(key, codenameKey(value));
  }
  return result;
}

/** Gate results from a runner gates.json: { gates: { name: bool | { passed|pass: bool } } }. */
export function normalizeGates(raw: unknown): Record<string, boolean> | undefined {
  const source = (raw as { gates?: unknown } | null)?.gates;
  if (!source || typeof source !== 'object') return undefined;
  // The runner writes an array of { name, status, detail }; an object map is accepted too.
  const pairs: [string, unknown][] = Array.isArray(source)
    ? source
        .filter((g) => g && typeof (g as { name?: unknown }).name === 'string')
        .map((g) => [(g as { name: string }).name, g])
    : Object.entries(source);
  const gates: Record<string, boolean> = {};
  for (const [name, value] of pairs) {
    if (typeof value === 'boolean') gates[name] = value;
    else if (value && typeof value === 'object') {
      const v = value as { passed?: unknown; pass?: unknown; status?: unknown };
      const flag =
        v.passed ??
        v.pass ??
        (v.status === 'pass' ? true : v.status === 'fail' ? false : undefined);
      if (typeof flag === 'boolean') gates[name] = flag;
    }
  }
  return Object.keys(gates).length > 0 ? gates : undefined;
}

export function isDnf(manifest: DemoManifest): boolean {
  return manifest.gates?.build === false || manifest.gates?.loads === false;
}

async function bakeoffTitle(dir: string, id: string): Promise<string> {
  const brief = await readFile(path.join(dir, 'BRIEF.md'), 'utf8').catch(() => '');
  const heading = /^#\s+(.+?)\s+[—-]\s+/m.exec(brief)?.[1];
  if (heading) return heading;
  return id
    .split('-')
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(' ');
}

async function bakeoffQuestion(dir: string): Promise<string> {
  const brief = await readFile(path.join(dir, 'BRIEF.md'), 'utf8').catch(() => '');
  const match = /\*\*"(.+?)"\*\*/.exec(brief);
  return match?.[1] ?? DEFAULT_QUESTION;
}

export interface BakeoffBuild {
  bakeoffs: BakeoffInfo[];
  /** Fixture manifests to add to the index (empty when real data exists). */
  fixtureDemos: Array<{ dir: string; manifest: DemoManifest }>;
  codenames: Map<string, string>;
}

interface RealBoardProbe {
  boards?: { agent?: { entries?: unknown; overall?: unknown } };
}

/** A board counts as real when it has the site shape (entries) or the judge tool's (overall). */
export function isRealBoard(data: RealBoardProbe | null): boolean {
  return Array.isArray(data?.boards?.agent?.entries) || Array.isArray(data?.boards?.agent?.overall);
}

export interface RosterEntry {
  slug: string;
  model?: string;
  harness?: string;
  family?: string;
  role?: 'contestant' | 'anchor' | 'broken';
  status?: string;
}

export async function readRoster(dir: string): Promise<RosterEntry[]> {
  return (await readJson<RosterEntry[]>(path.join(dir, 'judging', 'entries.json'))) ?? [];
}

/** The v1 build that serves as the `legacy` anchor (PLAN.md, section on the roster). */
export const LEGACY_SOURCE = 'void-war-claude-code';

const ROLE_TITLE = {
  anchor: 'Void War Rebellion (v1 anchor)',
  broken: 'Blank page (broken fixture)',
} as const;

/**
 * Manifests for the roster entries that are not contestants: the `legacy` anchor and the broken
 * fixture. They are judged beside the entries, so they are shown beside them, labelled as what
 * they are.
 */
export async function anchorManifests(
  root: string,
  bakeoffId: string,
  legacy: DemoManifest | undefined,
): Promise<DemoManifest[]> {
  const out: DemoManifest[] = [];
  for (const entry of await readRoster(path.join(root, 'bakeoffs', bakeoffId))) {
    if (entry.role !== 'anchor' && entry.role !== 'broken') continue;
    out.push({
      title: ROLE_TITLE[entry.role],
      slug: entry.slug,
      id: entry.slug,
      family: bakeoffId,
      model: entry.role === 'anchor' ? (legacy?.model ?? '—') : '—',
      harness: entry.role === 'anchor' ? (legacy?.harness ?? '—') : '—',
      route: '—',
      date: legacy?.date ?? '2026-12-21',
      prompt_ref:
        entry.role === 'anchor' ? 'bakeoffs/void-war/PROMPT.md' : 'bakeoffs/fleet-command/BRIEF.md',
      receipts: {
        wall_minutes: 0,
        tokens_in: 0,
        tokens_out: 0,
        cost_usd: 0,
        transcript_ref: '',
        nudges: [],
      },
      scores: {},
      tags: [`bakeoff:${bakeoffId}`],
      bakeoff: bakeoffId,
      role: entry.role,
      tagline:
        entry.role === 'anchor'
          ? 'The v1 Void War build from the first bake-off, kept as the judging floor reference.'
          : 'A page that never paints. It exists to prove the judging puts a failed build last.',
      status: entry.role === 'broken' ? 'dnf' : 'ok',
      ...(entry.role === 'broken'
        ? { dnf_reason: 'The loads gate failed: still a blank page after 5000 ms.' }
        : {}),
    });
  }
  return out;
}

/** Resolve which data each bake-off uses. `root` is the repository root. */
export async function resolveBakeoffs(root: string): Promise<BakeoffBuild> {
  const bakeoffsDir = path.join(root, 'bakeoffs');
  const bakeoffs: BakeoffInfo[] = [];
  const fixtureDemos: BakeoffBuild['fixtureDemos'] = [];
  const codenames = new Map<string, string>();
  for (const id of await listDir(bakeoffsDir)) {
    const dir = path.join(bakeoffsDir, id);
    const hasBrief = (await listDir(dir)).includes('BRIEF.md');
    if (!hasBrief) {
      if ((await listDir(dir)).includes('PROMPT.md')) {
        const docs: Record<string, string> = {
          Prompt: `${BLOB}/${id}/PROMPT.md`,
          Rubric: `${BLOB}/${id}/RUBRIC.md`,
          Results: `${BLOB}/${id}/RESULTS.md`,
        };
        bakeoffs.push({
          id,
          title: 'Void War Rebellion',
          question: 'Which build follows the spec best?',
          status: 'legacy',
          leaderboard: null,
          docs,
          fixture: false,
        });
      }
      continue;
    }
    const realBoard = path.join(dir, 'judging', 'leaderboard.json');
    const fixtureDir = path.join(root, 'site', 'fixtures', id);
    // The judge tool's leaderboard.json is not yet the shape the site renders (boards.agent.entries,
    // trust). Until a site adapter exists, only a site-shaped board counts as real data; otherwise
    // the sample fixtures keep rendering and RESULTS.md carries the published result.
    const realData = await readJson<RealBoardProbe>(realBoard);
    const real = isRealBoard(realData);
    const source = real ? dir : fixtureDir;
    const board = await readJson(path.join(source, 'judging', 'leaderboard.json'));
    if (!real && board) {
      for (const slug of await listDir(path.join(fixtureDir, 'demos'))) {
        const manifest = await readJson<DemoManifest>(
          path.join(fixtureDir, 'demos', slug, 'demo.json'),
        );
        if (manifest) fixtureDemos.push({ dir: path.join(fixtureDir, 'demos', slug), manifest });
      }
    }
    const slugs = real ? [] : fixtureDemos.map((d) => d.manifest.slug);
    const raw = await readJson<Record<string, string>>(
      path.join(source, 'judging', 'codenames.json'),
    );
    if (raw) {
      const known = real
        ? [
            ...(await listDir(path.join(root, 'demos'))).filter((n) => n.startsWith('fleet-')),
            ...(await readRoster(dir)).map((r) => r.slug),
          ]
        : slugs;
      for (const [slug, name] of slugToCodename(raw, known)) codenames.set(slug, name);
    }
    bakeoffs.push({
      id,
      title: await bakeoffTitle(dir, id),
      question: await bakeoffQuestion(dir),
      status: 'current',
      leaderboard: board ? `bakeoffs/${id}/leaderboard.json` : null,
      docs: {
        Brief: `${BLOB}/${id}/BRIEF.md`,
        Harness: `${BLOB}/${id}/HARNESS.md`,
        Judging: `${BLOB}/${id}/JUDGING.md`,
        ...(realData ? { Results: `${BLOB}/${id}/RESULTS.md` } : {}),
      },
      fixture: !real,
    });
  }
  return { bakeoffs, fixtureDemos, codenames };
}

/** Copy evidence and judging output into dist/ and fill manifest evidence/gates from files. */
export async function publishEvidence(
  root: string,
  dist: string,
  build: BakeoffBuild,
  manifests: DemoManifest[],
): Promise<void> {
  for (const info of build.bakeoffs.filter((b) => b.status === 'current')) {
    const real = !info.fixture;
    const source = real
      ? path.join(root, 'bakeoffs', info.id)
      : path.join(root, 'site', 'fixtures', info.id);
    const out = path.join(dist, 'bakeoffs', info.id);
    await mkdir(out, { recursive: true });
    const board = path.join(source, 'judging', 'leaderboard.json');
    const rawBoard = real ? await readJson<RawBoard>(board) : null;
    if (info.leaderboard && rawBoard && Array.isArray(rawBoard.boards?.agent?.overall)) {
      // The judge tool's output is published verbatim next to the adapted board the site renders.
      await cp(board, path.join(out, 'judging.json'));
      const trust = await readJson<RawTrust>(path.join(source, 'judging', 'trust.json'));
      const adapted = adaptLeaderboard(
        info.id,
        rawBoard,
        trust,
        manifests.filter((m) => m.bakeoff === info.id),
        build.codenames,
        judgeTally(source),
      );
      await writeFile(path.join(out, 'leaderboard.json'), `${JSON.stringify(adapted, null, 2)}\n`);
    } else if (info.leaderboard) await cp(board, path.join(out, 'leaderboard.json'));
    await cp(path.join(source, 'evidence'), path.join(out, 'evidence'), {
      recursive: true,
      filter: (src) => !/\.(?:md|txt)$/.test(src),
    }).catch(() => undefined);
    for (const manifest of manifests.filter((m) => m.bakeoff === info.id)) {
      const codename = build.codenames.get(manifest.slug);
      manifest.bakeoff ??= info.id;
      if (!codename) continue;
      manifest.codename = codename;
      const rel = `bakeoffs/${info.id}/evidence/${codename}`;
      const files = await listDir(path.join(out, 'evidence', codename));
      const shots = (await listDir(path.join(out, 'evidence', codename, 'shots'))).filter((f) =>
        /\.(?:png|jpe?g|webp)$/.test(f),
      );
      const evidence = { ...manifest.evidence };
      if (!evidence.poster && files.includes('poster.png')) evidence.poster = `${rel}/poster.png`;
      if (!evidence.video && files.includes('attract.webm')) evidence.video = `${rel}/attract.webm`;
      if (!evidence.shots?.length && shots.length > 0)
        evidence.shots = shots.map((f) => `${rel}/shots/${f}`);
      if (!evidence.playtest && files.includes('playtest.json'))
        evidence.playtest = `${rel}/playtest.json`;
      if (!evidence.poster && manifest.role === 'anchor' && evidence.shots?.[0])
        evidence.poster = evidence.shots.find((s) => /mid-game/.test(s)) ?? evidence.shots[0];
      manifest.evidence = evidence;
      if (!manifest.gates) {
        const gates = normalizeGates(
          await readJson(path.join(out, 'evidence', codename, 'gates.json')),
        );
        if (gates)
          manifest.gates = Object.fromEntries(
            GATE_KEYS.filter((k) => k in gates).map((k) => [k, gates[k]]),
          );
      }
    }
  }
}

/** Only real contestants with a codename that built are put to a human vote; anchors and the broken fixture never are. */
export function isVotable(manifest: DemoManifest): manifest is DemoManifest & { codename: string } {
  return (
    !!manifest.codename &&
    manifest.status !== 'dnf' &&
    manifest.role !== 'anchor' &&
    manifest.role !== 'broken'
  );
}

/** Vote mode data: codenames and play paths only. Never model, harness or slug. */
export async function writeVoteIndex(
  dist: string,
  build: BakeoffBuild,
  manifests: DemoManifest[],
): Promise<void> {
  const current = build.bakeoffs.find((b) => b.status === 'current');
  if (!current) return;
  const entries: Array<{ codename: string; label: string; play: string; poster: string | null }> =
    [];
  for (const manifest of manifests) {
    if (!isVotable(manifest) || manifest.bakeoff !== current.id) continue;
    const label = manifest.codename.replace(/^./, (c) => c.toUpperCase());
    entries.push({
      codename: manifest.codename,
      label: `Entry ${label}`,
      play: `play/${manifest.codename}/`,
      poster: manifest.evidence?.poster ?? null,
    });
  }
  entries.sort((a, b) => a.codename.localeCompare(b.codename));
  const vote = { bakeoff: current.id, question: current.question, entries };
  await writeFile(path.join(dist, 'vote.json'), `${JSON.stringify(vote, null, 2)}\n`);
}

/** The judge tool's leaderboard.json (tools/judge, `rate`). Only the fields the site reads. */
export interface RawBoard {
  published?: boolean;
  headline?: string | null;
  floor?: RawFloor;
  boards?: Record<
    string,
    {
      comparisons?: number;
      overall?: Array<{
        codename: string;
        rank: number;
        rating: number;
        low: number;
        high: number;
      }>;
      axes?: Record<string, Array<{ codename: string; rating: number; low: number; high: number }>>;
      records?: Record<string, { wins: number; losses: number; ties: number }>;
      pairMatrix?: Record<string, Record<string, { wins: number; losses: number; ties: number }>>;
    }
  >;
}

export interface RawFloor {
  passed?: boolean;
  message?: string;
  /** Codenames that should hold the bottom of the board, and those that do instead. */
  floor?: string[];
  bottom?: string[];
}

export interface RawTrust {
  floor?: RawFloor;
  agreement?: { share?: number };
  familyAgreement?: Array<{ families: string[]; share: number }>;
  orderEffect?: { sideAShare?: number };
  selfPreference?: Array<{ family: string; own: number; others: number; gap?: number; n?: number }>;
  humanAgreement?: { share?: number } | number | null;
}

function gateTotals(manifest: DemoManifest | undefined): { passed: number; total: number } {
  const gates = Object.values(manifest?.gates ?? {});
  return { passed: gates.filter(Boolean).length, total: gates.length };
}

/**
 * Where a bake-off's comparisons came from, counted by the judge tool's own rules: rejected
 * verdict files do not count. Null when the judging inputs cannot be read.
 */
export function judgeTally(source: string): Tally | null {
  try {
    const p = paths(source);
    const codenames = loadCodenames(p);
    const entries = loadEntries(p).filter((e) => codenames[e.slug]);
    const agent = runIngest(p).comparisons.filter((c) => c.source === 'agent');
    const automatic = autoLosses(p).length;
    const pairs = (entries.length * (entries.length - 1)) / 2;
    return {
      judged: agent.length,
      automatic,
      missing: pairs * SEATS - agent.length - automatic,
      judges: new Set(agent.map((c) => c.judge)).size,
      dnf: entries.filter((e) => isDidNotFinish(p, e, codenames[e.slug] ?? '')).length,
    };
  } catch {
    return null;
  }
}

const ROLE_NAME = { anchor: 'the v1 anchor', broken: 'the broken fixture' } as const;

/** An entry as a reader knows it: its title, plus its role when it is not a contestant. */
function entryName(codename: string, byCodename: Map<string, DemoManifest>): string {
  const m = byCodename.get(codename);
  if (!m) return codename;
  if (!m.role) return m.title;
  return `${m.title.replace(/\s*\([^)]*\)$/, '')} (${ROLE_NAME[m.role]})`;
}

/** The judge tool's floor message names codenames; restate it with entry titles. */
function floorDetail(floor: RawFloor, byCodename: Map<string, DemoManifest>): string {
  if (floor.passed === true || !floor.floor?.length || !floor.bottom?.length)
    return floor.message ?? '';
  const names = (list: string[]): string => list.map((c) => entryName(c, byCodename)).join(' and ');
  const expected = floor.floor.filter((c) => !floor.bottom?.includes(c));
  const instead = floor.bottom.filter((c) => !floor.floor?.includes(c));
  if (!expected.length || !instead.length)
    return 'the expected entries are not at the bottom of the board';
  return `${names(expected)} should be at the bottom of the board; ${names(instead)} finished below it`;
}

function adaptTrust(
  trust: RawTrust | null,
  board: RawBoard,
  byCodename: Map<string, DemoManifest>,
): Trust {
  const floor = trust?.floor ?? board.floor ?? {};
  const human = trust?.humanAgreement;
  return {
    floor_check: { passed: floor.passed === true, detail: floorDetail(floor, byCodename) },
    judge_agreement: trust?.agreement?.share ?? 0,
    family_agreement: (trust?.familyAgreement ?? []).map((f) => ({
      pair: f.families.join(' / '),
      rate: f.share,
    })),
    order_effect: trust?.orderEffect?.sideAShare ?? 0.5,
    self_preference: (trust?.selfPreference ?? []).map((p) => ({
      family: p.family,
      own: p.own,
      others: p.others,
      ...(p.gap === undefined ? {} : { gap: p.gap }),
      ...(p.n === undefined ? {} : { n: p.n }),
    })),
    human_agreement:
      typeof human === 'number' ? human : typeof human?.share === 'number' ? human.share : null,
  };
}

/**
 * Turn the judge tool's output into the shape the site renders. When the floor check failed
 * (`published` is false) no rating, interval or rank leaves this function: the site gets plain
 * records, the pair matrix and the trust report.
 */
export function adaptLeaderboard(
  bakeoffId: string,
  raw: RawBoard,
  trust: RawTrust | null,
  manifests: DemoManifest[],
  codenames: Map<string, string>,
  counts: Tally | null = null,
): Leaderboard {
  const published = raw.published === true;
  const boardKey = published && raw.headline && raw.boards?.[raw.headline] ? raw.headline : 'agent';
  const source = raw.boards?.[boardKey] ?? raw.boards?.agent ?? {};
  const byCodename = new Map<string, DemoManifest>();
  for (const m of manifests) {
    const c = codenames.get(m.slug) ?? m.codename;
    if (c) byCodename.set(c, m);
  }
  const idOf = (codename: string): string => {
    const m = byCodename.get(codename);
    return m ? (m.id ?? m.slug) : codename;
  };
  const records = source.records ?? {};
  const ids = [...byCodename.keys()].map(idOf);
  const cells: Array<Array<Cell | null>> = [...byCodename.keys()].map((row) =>
    [...byCodename.keys()].map((col) => {
      const c = row === col ? undefined : source.pairMatrix?.[row]?.[col];
      return c ? { w: c.wins, l: c.losses, t: c.ties } : null;
    }),
  );
  const matrix = { ids, cells };
  const verdicts = source.comparisons ?? 0;
  const base = {
    bakeoff: bakeoffId,
    generated: new Date().toISOString().slice(0, 10),
    headline: 'agent' as const,
    trust: adaptTrust(trust, raw, byCodename),
  };
  const rows = [...byCodename.entries()].map(([codename, m]) => {
    const r = records[codename] ?? { wins: 0, losses: 0, ties: 0 };
    return {
      id: m.id ?? m.slug,
      codename,
      wins: r.wins,
      losses: r.losses,
      ties: r.ties,
      gates: gateTotals(m),
      ...(m.status === 'dnf' || m.gates?.loads === false || m.gates?.build === false
        ? { dnf: true }
        : {}),
    };
  });
  // Stated only when it accounts for exactly the comparisons on the board.
  const tally =
    counts &&
    counts.judged > 0 &&
    counts.missing >= 0 &&
    counts.judged + counts.automatic === verdicts
      ? counts
      : undefined;
  if (!published) {
    return {
      ...base,
      published: false,
      withheld:
        `No ranking is published for this run. The floor check failed (${base.trust.floor_check.detail || 'see the trust report'}), ` +
        'so the judging cannot be trusted to place the bottom of the board. The floor rule itself is being corrected for wave 2, and nothing here was re-fitted. ' +
        'This page shows each entry\u2019s record, the pair matrix and the trust report only.',
      records: rows,
      boards: { agent: { verdicts, ...(tally ? { tally } : {}), entries: [], matrix } },
    };
  }
  const entries = (source.overall ?? []).map((o) => {
    const row = rows.find((r) => r.codename === o.codename);
    const m = byCodename.get(o.codename);
    const axes = Object.fromEntries(
      AXES.map((axis: Axis) => [
        axis,
        source.axes?.[axis]?.find((a) => a.codename === o.codename)?.rating ?? o.rating,
      ]),
    ) as Record<Axis, number>;
    return {
      id: idOf(o.codename),
      codename: o.codename,
      rating: o.rating,
      lo: o.low,
      hi: o.high,
      wins: row?.wins ?? 0,
      losses: row?.losses ?? 0,
      ties: row?.ties ?? 0,
      axes,
      gates: gateTotals(m),
      ...(row?.dnf ? { dnf: true } : {}),
      ...(m?.role === 'anchor' ? { anchor: true } : {}),
    };
  });
  const agent: Board = { verdicts, ...(tally ? { tally } : {}), entries, matrix };
  return { ...base, published: true, boards: { agent } };
}
