/**
 * Full-page screenshots of the built site (dist/) for home, bake-off, entry and vote pages at
 * 1440x900 and 390x844, plus layout checks. Writes shots/site/ and, with --docs, docs/site-shots/.
 * Run `npm run build` first. Uses the sample data the build falls back to when no judging exists.
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { layoutReport } from '../e2e/helpers/layout.js';

const root = process.cwd();
const base = process.env.VITE_BASE ?? '/arena/';
const port = 4180;
const pages: Array<{ name: string; path: string; waitFor: string; media: boolean }> = [
  { name: 'home', path: '', waitFor: '[data-testid="entry-tile"]', media: true },
  {
    name: 'bakeoff',
    path: 'bakeoff/fleet-command/',
    waitFor: '[data-testid="trust-report"]',
    media: false,
  },
  {
    name: 'entry',
    path: 'entry/fleet-lantern/',
    waitFor: '[data-testid="game-frame"]',
    media: true,
  },
  { name: 'vote', path: 'vote/', waitFor: '[data-testid="vote-page"]', media: true },
];
const viewports = [
  { label: '1440x900', width: 1440, height: 900 },
  { label: '390x844', width: 390, height: 844 },
];

async function main(): Promise<void> {
  const out = path.join(root, 'shots', 'site');
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const server = await preview({
    configFile: false,
    root,
    base,
    build: { outDir: 'dist' },
    preview: { port, strictPort: true, host: '127.0.0.1' },
  });
  const browser = await chromium.launch();
  const problems: string[] = [];
  try {
    for (const vp of viewports) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();
      for (const spec of pages) {
        await page.goto(`http://127.0.0.1:${port}${base}${spec.path}`);
        await page.waitForSelector(spec.waitFor);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(1200);
        const report = await layoutReport(page);
        const tag = `${spec.name} @ ${vp.label}`;
        if (vp.width <= 400 && report.overflowX > 0)
          problems.push(`${tag}: overflows by ${report.overflowX}px`);
        if (report.minFontPx < 14)
          problems.push(`${tag}: ${report.minFontPx}px text (${report.minFontSample})`);
        if (report.emptyPanels > 0) problems.push(`${tag}: ${report.emptyPanels} empty panel(s)`);
        if (spec.media && !report.mediaIsLargest)
          problems.push(`${tag}: media is not the largest block`);
        console.log(
          `${tag}: media ${(report.mediaShare * 100).toFixed(0)}% of viewport, min font ${report.minFontPx}px`,
        );
        await page.screenshot({
          path: path.join(out, `${spec.name}-${vp.label}.png`),
          fullPage: true,
        });
      }
      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
  }
  if (process.argv.includes('--docs')) {
    const docs = path.join(root, 'docs', 'site-shots');
    await mkdir(docs, { recursive: true });
    await cp(out, docs, { recursive: true });
  }
  if (problems.length > 0) {
    for (const p of problems) console.error(`layout: ${p}`);
    process.exitCode = 1;
  }
}

await main();
