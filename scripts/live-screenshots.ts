/**
 * Screenshots of the deployed (or any) arena site: home, bake-off page, one entry page and vote
 * mode, each at 1440x900 and 390x844. Usage:
 *   ARENA_LIVE_URL=https://ai-data-slate.github.io/arena/ npm run shots:live -- <out dir>
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const baseUrl = (process.env.ARENA_LIVE_URL ?? 'https://ai-data-slate.github.io/arena/').replace(
  /\/?$/,
  '/',
);
const out = path.resolve(process.argv[2] ?? 'live-shots');
const entry = process.env.ARENA_SHOT_ENTRY ?? 'fleet-astra';

const PAGES: Array<[string, string, string]> = [
  ['home', './', '[data-testid="hero"]'],
  ['bakeoff', 'bakeoff/fleet-command/', '[data-testid="trust-report"]'],
  ['entry', `entry/${entry}/`, '[data-testid="game-frame"]'],
  ['vote', 'vote/', '[data-testid="vote-page"]'],
];
const SIZES: Array<[string, number, number]> = [
  ['1440x900', 1440, 900],
  ['390x844', 390, 844],
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
for (const [sizeName, width, height] of SIZES) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  for (const [name, route, ready] of PAGES) {
    await page.goto(new URL(route, baseUrl).href, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(ready, { timeout: 30_000 });
    // Let posters, frames and the first seconds of any attract video paint.
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(2500);
    const file = path.join(out, `${name}-${sizeName}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  }
  await context.close();
}
await browser.close();
