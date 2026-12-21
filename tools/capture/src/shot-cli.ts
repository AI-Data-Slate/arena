import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { MOBILE, OriginGuard, entryUrl, launch, newContext, readState, sleep } from './browser.js';
import { runBuild, fileExists } from './build.js';
import { VIDEO_SIZE } from './capture.js';
import { serveStatic } from './server.js';

/** Contestant self-check: build the entry in the current directory, save four shots. */
async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      'early-seconds': { type: 'string', default: '10' },
      'late-seconds': { type: 'string', default: '60' },
      'skip-build': { type: 'boolean' },
    },
  });
  const early = Number(values['early-seconds']);
  const late = Number(values['late-seconds']);
  if (!Number.isFinite(early) || !Number.isFinite(late) || early < 0 || late < early)
    throw new Error('--early-seconds and --late-seconds must be numbers with late >= early');
  const earlyName = `attract-${early}s.png`;
  const lateName = `attract-${late}s.png`;
  const entryDir = process.cwd();
  if (!(await fileExists(path.join(entryDir, 'package.json')))) {
    throw new Error('run this from an entry directory (one with a package.json)');
  }
  if (!values['skip-build']) {
    console.error('[shot] npm run build...');
    const build = await runBuild(entryDir);
    if (!build.ok) throw new Error(build.detail);
  }
  const dist = path.join(entryDir, 'dist');
  if (!(await fileExists(path.join(dist, 'index.html'))))
    throw new Error('dist/index.html does not exist');
  const shots = path.join(entryDir, 'shots');
  await mkdir(shots, { recursive: true });

  const server = await serveStatic(dist);
  const guard = new OriginGuard(server.origin);
  const browser = await launch();
  try {
    const desktop = await newContext(browser, guard, VIDEO_SIZE);
    const mobile = await newContext(browser, guard, MOBILE);
    const attract = await desktop.newPage();
    const t0 = Date.now();
    await attract.goto(entryUrl(server.url, { attract: '1', seed: 'show' }), { waitUntil: 'load' });

    const title = await desktop.newPage();
    await title.goto(server.url, { waitUntil: 'load' });
    await sleep(1_000);
    await title.screenshot({ path: path.join(shots, 'title.png') });
    const phone = await mobile.newPage();
    await phone.goto(server.url, { waitUntil: 'load' });
    await sleep(1_000);
    await phone.screenshot({ path: path.join(shots, 'mobile.png') });

    await sleep(Math.max(0, t0 + early * 1000 - Date.now()));
    const state = await readState(attract);
    if (!state || state.screen === 'title')
      console.error(`[shot] warning: attract is still on the title screen at ${early} s`);
    await attract.screenshot({ path: path.join(shots, earlyName) });
    await sleep(Math.max(0, t0 + late * 1000 - Date.now()));
    await attract.screenshot({ path: path.join(shots, lateName) });
  } finally {
    await browser.close();
    await server.close();
  }
  console.log(`saved title.png, ${earlyName}, ${lateName} and mobile.png in ${shots}`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: Error) => {
    console.error(error.message);
    process.exit(1);
  },
);
