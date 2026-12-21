/**
 * Regenerates the sample Fleet Command data in site/fixtures/fleet-command/.
 * Run with `npm run fixtures`. Needs Playwright's Chromium; uses no network.
 * The sample "games" are procedural and invented for this repo.
 */
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import {
  buildLeaderboard,
  demoJson,
  ENTRIES,
  FIXTURE_DIR,
  GATE_NAMES,
  playtestJson,
  renderFixtureGame,
  type FixtureEntry,
} from './fixtures-data.js';

const root = process.cwd();
const fixtureRoot = path.join(root, FIXTURE_DIR);

async function writeJson(file: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

async function captureMedia(entry: FixtureEntry, dir: string): Promise<void> {
  const browser = await chromium.launch();
  const html = await renderFixtureGame(entry);
  const gameFile = path.join(dir, '.game.html');
  await writeFile(gameFile, html);
  const url = (query: string): string => `file://${gameFile}${query}`;
  const tmpVideos = path.join(dir, '.video');
  try {
    const context = await browser.newContext({
      viewport: { width: 960, height: 540 },
      recordVideo: { dir: tmpVideos, size: { width: 960, height: 540 } },
    });
    const page = await context.newPage();
    await page.goto(url('?attract=1&seed=show'));
    await page.waitForTimeout(3200);
    await page.screenshot({ path: path.join(dir, 'shots', 'attract-3s.png') });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(dir, 'poster.png') });
    const video = page.video();
    await context.close();
    if (video) await rename(await video.path(), path.join(dir, 'attract.webm'));

    const title = await browser.newPage({ viewport: { width: 960, height: 540 } });
    await title.goto(url(''));
    await title.screenshot({ path: path.join(dir, 'shots', 'title.png') });
    await title.close();
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto(url('?attract=1&seed=show'));
    await mobile.waitForTimeout(1500);
    await mobile.screenshot({ path: path.join(dir, 'shots', 'mobile.png') });
  } finally {
    await browser.close();
    await rm(tmpVideos, { recursive: true, force: true });
    await rm(gameFile, { force: true });
  }
}

async function main(): Promise<void> {
  await rm(path.join(fixtureRoot, 'demos'), { recursive: true, force: true });
  await rm(path.join(fixtureRoot, 'evidence'), { recursive: true, force: true });
  for (const entry of ENTRIES) {
    const slug = `fleet-${entry.id}`;
    const demoDir = path.join(fixtureRoot, 'demos', slug);
    await writeJson(path.join(demoDir, 'entry.json'), {
      id: entry.id,
      title: entry.title,
      tagline: entry.tagline,
      controls: entry.controls,
    });
    await writeJson(path.join(demoDir, 'demo.json'), demoJson(entry));

    const evidence = path.join(fixtureRoot, 'evidence', entry.codename);
    await mkdir(path.join(evidence, 'shots'), { recursive: true });
    await writeJson(path.join(evidence, 'gates.json'), {
      codename: entry.codename,
      gates: Object.fromEntries(
        GATE_NAMES.map((g) => [g, { passed: !entry.failedGates.includes(g) }]),
      ),
    });
    if (entry.dnf) continue;
    await writeJson(path.join(evidence, 'playtest.json'), playtestJson(entry));
    await captureMedia(entry, evidence);
  }
  await writeJson(
    path.join(fixtureRoot, 'judging', 'codenames.json'),
    Object.fromEntries(ENTRIES.map((e) => [e.codename, `fleet-${e.id}`])),
  );
  await writeJson(path.join(fixtureRoot, 'judging', 'leaderboard.json'), buildLeaderboard());
  console.log(`Wrote fixtures for ${ENTRIES.length} entries to ${FIXTURE_DIR}.`);
}

const invoked = process.argv[1] ? import.meta.url.endsWith(path.basename(process.argv[1])) : false;
if (invoked) await main();
