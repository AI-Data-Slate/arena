/**
 * Bake-off data for the showcase: evidence media, judging output, codenames, vote index.
 * Real data from bakeoffs/<id>/ wins; site/fixtures/<id>/ fills in only where it is absent.
 */
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DemoManifest } from '../site/src/data.js';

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
    const realData = await readJson<{ boards?: { agent?: { entries?: unknown } } }>(realBoard);
    const real = Array.isArray(realData?.boards?.agent?.entries);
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
        ? (await listDir(path.join(root, 'demos'))).filter((n) => n.startsWith('fleet-'))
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
    if (info.leaderboard) await cp(board, path.join(out, 'leaderboard.json'));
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
    if (manifest.bakeoff !== current.id || !manifest.codename || manifest.status === 'dnf')
      continue;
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
