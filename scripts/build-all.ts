import { spawn } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DemoManifest } from '../site/src/data.js';
import {
  anchorManifests,
  isDnf,
  LEGACY_SOURCE,
  publishEvidence,
  readJson,
  resolveBakeoffs,
  writeVoteIndex,
} from './build-bakeoff.js';
import { ENTRIES, renderFixtureGame } from './fixtures-data.js';

const root = process.cwd();
const base = process.env.VITE_BASE ?? '/';
const dist = path.join(root, 'dist');

/** Bake-off ids become directory names, so they must be plain lowercase slugs. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Extract a valid bake-off id from a `bakeoff:` tag; null for other/invalid tags. */
export function bakeoffId(tag: string): string | null {
  if (!tag.startsWith('bakeoff:')) return null;
  const id = tag.slice('bakeoff:'.length);
  return SLUG_PATTERN.test(id) ? id : null;
}

/** Build a stub path and assert its resolved form cannot escape dist/. */
export function stubInDist(distDir: string, ...segments: string[]): string {
  const stub = path.join(distDir, ...segments);
  const relative = path.relative(distDir, stub);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`Refusing to write stub outside dist/: ${stub}`);
  }
  return stub;
}

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} exited ${code}`)),
    );
  });
}

async function dirs(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await readFile(file);
    return true;
  } catch {
    return false;
  }
}

/** Build a Fleet Command entry with its own `npm run build` and copy its dist/. */
async function buildFleetEntry(
  demoDir: string,
  target: string,
  base: string,
): Promise<string | null> {
  try {
    await run('npm', ['run', 'build'], demoDir, { ...process.env, VITE_BASE: base });
    const out = path.join(demoDir, 'dist');
    if (!(await exists(path.join(out, 'index.html')))) return 'dist/index.html missing';
    await cp(out, target, { recursive: true });
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

function withSlash(value: string): string {
  return value.endsWith('/') ? value : `${value}/`;
}

export async function buildAll(): Promise<void> {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  const siteOut = path.join(root, 'site');
  await run('npx', ['vite', 'build', '--outDir', dist], siteOut, {
    ...process.env,
    VITE_BASE: base,
  });

  const bakeoffData = await resolveBakeoffs(root);
  const demosRoot = path.join(root, 'demos');
  const index: DemoManifest[] = [];
  let finished = 0;
  for (const name of await dirs(demosRoot)) {
    const demoDir = path.join(demosRoot, name);
    if (!(await exists(path.join(demoDir, 'package.json')))) continue;
    const manifestPath = path.join(demoDir, 'demo.json');
    if (!(await exists(manifestPath))) continue;
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as DemoManifest;
    const target = path.join(dist, 'demos', manifest.slug);
    await mkdir(target, { recursive: true });
    const entryJson = await readJson<Partial<DemoManifest>>(path.join(demoDir, 'entry.json'));
    if (entryJson) {
      // Fleet Command entries are the contestant's own app: build it their way, tolerate failure.
      Object.assign(manifest, { tagline: entryJson.tagline, controls: entryJson.controls });
      manifest.id ??= entryJson.id;
      manifest.title = entryJson.title || manifest.title;
      manifest.bakeoff ??= manifest.tags.map(bakeoffId).find(Boolean) ?? 'fleet-command';
      const failure = await buildFleetEntry(demoDir, target, './');
      manifest.status = failure ? 'dnf' : 'ok';
      if (failure) {
        manifest.dnf_reason = failure;
        console.warn(`Entry ${manifest.slug} did not finish: ${failure}`);
      } else finished += 1;
    } else {
      await run('npx', ['vite', 'build', '--outDir', target], demoDir, {
        ...process.env,
        VITE_BASE: `${withSlash(base)}demos/${manifest.slug}/`,
      });
      finished += 1;
    }
    index.push(manifest);
  }

  // The roster's anchors (`legacy`, the broken fixture) are shown beside the entries. The v1 build
  // is rebuilt with a relative base so it can be copied to its codename path for vote mode.
  const realBakeoff = bakeoffData.bakeoffs.find((b) => b.status === 'current' && !b.fixture);
  if (realBakeoff) {
    const legacyDir = path.join(demosRoot, LEGACY_SOURCE);
    const legacy = index.find((m) => m.slug === LEGACY_SOURCE);
    for (const manifest of await anchorManifests(root, realBakeoff.id, legacy)) {
      if (manifest.role === 'anchor') {
        await run(
          'npx',
          ['vite', 'build', '--outDir', path.join(dist, 'demos', manifest.slug)],
          legacyDir,
          { ...process.env, VITE_BASE: './' },
        );
        finished += 1;
      }
      index.push(manifest);
    }
  }

  // Sample entries appear only when the real judging output is absent.
  for (const { dir, manifest } of bakeoffData.fixtureDemos) {
    const target = path.join(dist, 'demos', manifest.slug);
    const entry = await readJson<{ id: string; title: string; tagline: string; controls: string }>(
      path.join(dir, 'entry.json'),
    );
    manifest.tagline = entry?.tagline;
    manifest.controls = entry?.controls;
    if (manifest.gates?.build === false) {
      manifest.status = 'dnf';
      manifest.dnf_reason = 'Sample entry: the build failed.';
    } else {
      manifest.status = 'ok';
      await mkdir(target, { recursive: true });
      await writeFile(
        path.join(target, 'index.html'),
        await renderFixtureGame(
          ENTRIES.find((e) => `fleet-${e.id}` === manifest.slug) ?? ENTRIES[0],
        ),
      );
    }
    index.push(manifest);
  }

  for (const manifest of index) {
    const codename = bakeoffData.codenames.get(manifest.slug);
    if (codename) manifest.codename = codename;
  }
  await publishEvidence(root, dist, bakeoffData, index);
  for (const manifest of index) {
    if (manifest.bakeoff && manifest.status !== 'dnf' && isDnf(manifest)) manifest.status = 'dnf';
    // Vote mode plays each entry from a codename path so no slug (and no model) is in the URL.
    if (manifest.codename && manifest.status !== 'dnf') {
      await cp(
        path.join(dist, 'demos', manifest.slug),
        path.join(dist, 'play', manifest.codename),
        {
          recursive: true,
        },
      );
    }
  }
  await writeVoteIndex(dist, bakeoffData, index);

  await writeFile(path.join(dist, 'demos.json'), `${JSON.stringify(index, null, 2)}\n`);
  await writeFile(
    path.join(dist, 'arena.json'),
    `${JSON.stringify({ bakeoffs: bakeoffData.bakeoffs }, null, 2)}\n`,
  );

  // Static route stubs: Pages and vite preview serve these directory indexes directly,
  // so deep links work without a rewrite rule.
  const indexHtml = await readFile(path.join(dist, 'index.html'), 'utf8');
  const bakeoffIds = new Set<string>(['void-war', ...bakeoffData.bakeoffs.map((b) => b.id)]);
  for (const manifest of index) {
    for (const tag of manifest.tags) {
      const id = bakeoffId(tag);
      if (id) bakeoffIds.add(id);
    }
  }
  const stubs = [
    stubInDist(dist, 'demo', 'index.html'),
    stubInDist(dist, 'vote', 'index.html'),
    ...[...bakeoffIds].map((id) => {
      if (!SLUG_PATTERN.test(id)) throw new Error(`Invalid bake-off id: ${id}`);
      return stubInDist(dist, 'bakeoff', id, 'index.html');
    }),
    ...index.flatMap((manifest) => [
      stubInDist(dist, 'demo', manifest.slug, 'index.html'),
      stubInDist(dist, 'entry', manifest.slug, 'index.html'),
    ]),
  ];
  for (const stub of stubs) {
    await mkdir(path.dirname(stub), { recursive: true });
    await writeFile(stub, indexHtml);
  }
  const dnf = index.filter((m) => m.status === 'dnf').length;
  console.log(
    `Built site and ${finished} demo(s) into dist/ (base ${base}); ${dnf} did not finish; ` +
      `${bakeoffData.bakeoffs.some((b) => b.fixture) ? 'sample' : 'real'} bake-off data.`,
  );
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  await buildAll();
}
