import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DemoManifest } from './validate-demos.js';

const root = process.cwd();
const base = process.env.VITE_BASE ?? '/';
const dist = path.join(root, 'dist');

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

export async function buildAll(): Promise<void> {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  const siteOut = path.join(root, 'site');
  await run('npx', ['vite', 'build', '--outDir', dist], siteOut, {
    ...process.env,
    VITE_BASE: base,
  });

  const demosRoot = path.join(root, 'demos');
  const index: DemoManifest[] = [];
  for (const name of await dirs(demosRoot)) {
    const demoDir = path.join(demosRoot, name);
    if (!(await exists(path.join(demoDir, 'package.json')))) continue;
    const manifestPath = path.join(demoDir, 'demo.json');
    if (!(await exists(manifestPath))) continue;
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as DemoManifest;
    const target = path.join(dist, 'demos', manifest.slug);
    await mkdir(target, { recursive: true });
    await run('npx', ['vite', 'build', '--outDir', target], demoDir, {
      ...process.env,
      VITE_BASE: `${base.endsWith('/') ? base : `${base}/`}demos/${manifest.slug}/`,
    });
    index.push(manifest);
  }

  await writeFile(path.join(dist, 'demos.json'), `${JSON.stringify(index, null, 2)}\n`);

  // Static route stubs: Pages and vite preview serve these directory indexes directly,
  // so deep links work without a rewrite rule.
  const indexHtml = await readFile(path.join(dist, 'index.html'), 'utf8');
  const bakeoffIds = new Set<string>(['void-war']);
  for (const manifest of index) {
    for (const tag of manifest.tags) {
      if (tag.startsWith('bakeoff:')) bakeoffIds.add(tag.slice('bakeoff:'.length));
    }
  }
  const stubs = [
    path.join(dist, 'demo', 'index.html'),
    ...[...bakeoffIds].map((id) => path.join(dist, 'bakeoff', id, 'index.html')),
    ...index.map((manifest) => path.join(dist, 'demo', manifest.slug, 'index.html')),
  ];
  for (const stub of stubs) {
    await mkdir(path.dirname(stub), { recursive: true });
    await writeFile(stub, indexHtml);
  }
  console.log(`Built site and ${index.length} demo(s) into dist/ (base ${base}).`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  await buildAll();
}
