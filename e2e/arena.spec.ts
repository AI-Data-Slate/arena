import { expect, test, type Page } from '@playwright/test';
import type { DemoManifest } from '../site/src/data.js';
import { layoutReport } from './helpers/layout.js';

async function manifests(page: Page): Promise<DemoManifest[]> {
  const response = await page.request.get('demos.json');
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as DemoManifest[];
}

async function fleet(page: Page): Promise<DemoManifest[]> {
  return (await manifests(page)).filter((d) => d.bakeoff === 'fleet-command');
}

/** Entries that are on the judged leaderboard (they carry a codename); real unjudged entries are not. */
async function ranked(page: Page): Promise<DemoManifest[]> {
  return (await fleet(page)).filter((d) => d.codename);
}

test('home renders hero and a tile per entry from the index, without iframes', async ({ page }) => {
  const entries = await fleet(page);
  expect(entries.length).toBeGreaterThanOrEqual(2);
  await page.goto('./');
  await expect(page.getByTestId('hero')).toBeVisible();
  await expect(page.getByTestId('hero-video')).toHaveCount(1);
  await expect(page.getByTestId('hero-play')).toBeVisible();
  await expect(page.getByTestId('hero-vote')).toHaveAttribute('href', /vote\/$/);
  await expect(page.getByTestId('entry-tile')).toHaveCount(entries.length);
  for (const entry of entries) {
    const tile = page.locator(`[data-testid="entry-tile"][data-slug="${entry.slug}"]`);
    await expect(tile).toContainText(entry.title);
    await expect(tile).toContainText(entry.model);
    await expect(tile).toContainText(entry.harness);
  }
  await expect(page.getByTestId('tile-rating').first()).toContainText('95%');
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.getByTestId('legacy-link').click();
  await expect(page.getByTestId('contestant')).toHaveCount(3);
  await expect(page.getByTestId('scores-table')).toBeVisible();
  await expect(page.getByTestId('results-link')).toHaveAttribute('href', /RESULTS\.md/);
});

test('reduced motion: no preview video plays', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await expect(page.getByTestId('hero')).toBeVisible();
  await page.waitForTimeout(500);
  const playing = await page.evaluate(
    () => Array.from(document.querySelectorAll('video')).filter((v) => !v.paused).length,
  );
  expect(playing).toBe(0);
});

test('hovering a tile plays its attract clip', async ({ page }) => {
  await page.goto('./');
  const tile = page.getByTestId('entry-tile').first();
  await tile.scrollIntoViewIfNeeded();
  await tile.hover();
  await expect
    .poll(() => tile.locator('video').evaluate((v: HTMLVideoElement) => !v.paused))
    .toBe(true);
});

test('leaderboard renders ratings, intervals, markers, toggle, matrix and trust report', async ({
  page,
}) => {
  await page.goto('bakeoff/fleet-command/');
  const rows = page.getByTestId('board-row');
  await expect(rows).toHaveCount((await ranked(page)).length);
  const first = rows.first();
  await expect(first).toContainText('1112');
  await expect(first).toContainText('1031–1197');
  await expect(first.locator('svg.interval')).toHaveAttribute(
    'aria-label',
    /95% interval 1031 to 1197/,
  );
  await expect(page.getByTestId('not-separated').first()).toContainText('Not separated from');
  await expect(page.getByTestId('pair-matrix')).toBeVisible();
  await expect(page.getByTestId('trust-report')).toContainText('Floor check');
  for (const doc of ['Brief', 'Harness', 'Judging'])
    await expect(page.getByRole('link', { name: doc })).toHaveAttribute(
      'href',
      /fleet-command\/\w+\.md$/,
    );
  await page.getByTestId('board-human').click();
  await expect(rows.first()).toContainText('1090');
  await expect(page.getByTestId('board-human')).toHaveAttribute('aria-pressed', 'true');
});

test('entry page: large frame, attract by default, switch to play, fullscreen button', async ({
  page,
}) => {
  const entry = (await ranked(page)).find((d) => d.status !== 'dnf');
  expect(entry).toBeDefined();
  await page.goto(`entry/${entry?.slug}/`);
  const frame = page.getByTestId('game-frame');
  await expect(frame).toHaveAttribute('src', /attract=1/);
  const box = await page.getByTestId('stage').boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(900);
  expect(Math.abs((box?.width ?? 1) / (box?.height ?? 1) - 16 / 9)).toBeLessThan(0.05);
  await expect(page.getByTestId('fullscreen')).toBeVisible();
  await expect(page.getByTestId('entry-gates')).toContainText('build');
  await expect(page.getByTestId('entry-receipts')).toContainText(entry?.model ?? '');
  await expect(page.getByTestId('shot-strip').locator('img')).not.toHaveCount(0);
  await page.getByTestId('mode-play').click();
  await expect(page.getByTestId('game-frame')).not.toHaveAttribute('src', /attract=1/);
  await expect(page.getByTestId('mode-play')).toHaveAttribute('aria-pressed', 'true');
});

test('a did-not-finish entry shows its state instead of a game', async ({ page }) => {
  const dnf = (await fleet(page)).find((d) => d.status === 'dnf');
  expect(dnf).toBeDefined();
  await page.goto(`entry/${dnf?.slug}/`);
  await expect(page.getByTestId('stage')).toContainText('Did not finish');
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('vote mode stores a vote and builds the ballot issue URL', async ({ page, context }) => {
  await page.goto('vote/');
  await expect(page.getByTestId('vote-page')).toBeVisible();
  await expect(page.getByTestId('submit-ballot')).toBeDisabled();
  await page.locator('label[for="overall-A"]').click();
  await page.locator('label[for="axis-fun-B"]').click();
  await page.getByTestId('save-vote').click();
  await expect(page.getByTestId('vote-count')).toContainText('1 vote saved');
  const stored = await page.evaluate(() => window.localStorage.getItem('arena.votes.v1'));
  const votes = JSON.parse(stored ?? '[]') as Array<{
    overall: string;
    axes: Record<string, string>;
  }>;
  expect(votes).toHaveLength(1);
  expect(votes[0]).toMatchObject({ overall: 'A' });
  expect(votes[0]?.axes.fun).toBe('B');

  let requested = '';
  await context.route('https://github.com/**', (route) => {
    requested = route.request().url();
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>issue</h1>' });
  });
  const popup = context.waitForEvent('page');
  await page.getByTestId('submit-ballot').click();
  await (await popup).waitForLoadState();
  const url = new URL(requested);
  expect(url.origin + url.pathname).toBe('https://github.com/AI-Data-Slate/arena/issues/new');
  expect(url.searchParams.get('labels')).toBe('ballot');
  expect(url.searchParams.get('body')).toContain('"schema":"arena-ballot/1"');
  await expect(page.getByTestId('vote-count')).toContainText('0 not yet submitted');
});

test('vote mode favours the pair with the fewest local votes', async ({ page }) => {
  await page.goto('vote/');
  const seen = new Set<string>();
  for (let i = 0; i < 6; i += 1) {
    await page.locator('label[for="overall-tie"]').click();
    await page.getByTestId('save-vote').click();
    const raw = await page.evaluate(() => window.localStorage.getItem('arena.votes.v1'));
    const last = (JSON.parse(raw ?? '[]') as Array<{ order: string[] }>).at(-1);
    seen.add([...(last?.order ?? [])].sort().join('__'));
  }
  // With 4 playable entries there are 6 pairs; six votes in a row must cover each pair once.
  expect(seen.size).toBe(6);
});

/** Secrets that must never reach vote mode; short strings are skipped as too ambiguous. */
function secretsOf(all: DemoManifest[]): string[] {
  const values = all.flatMap((d) => [d.model, d.harness, d.slug, d.title]);
  return [...new Set(values.filter((v) => v.length >= 4))];
}

/** Which secrets appear as whole words in the URL, title or full HTML of the current page. */
async function leaksOn(page: Page, secrets: string[]): Promise<string[]> {
  const haystacks = [
    page.url(),
    await page.title(),
    await page.evaluate(() => document.documentElement.outerHTML),
  ].map((s) => s.toLowerCase());
  return secrets.filter((secret) => {
    const pattern = new RegExp(
      `(?<![a-z0-9])${secret.toLowerCase().replace(/[^a-z0-9]/g, '.')}(?![a-z0-9])`,
    );
    return haystacks.some((hay) => pattern.test(hay));
  });
}

test('vote mode never exposes a model or harness string', async ({ page }) => {
  const all = await ranked(page);
  const secrets = secretsOf(all);
  expect(secrets.length).toBeGreaterThan(4);

  // Negative control: the same check must flag the entry page, which does show them.
  await page.goto(`entry/${all.find((d) => d.status !== 'dnf')?.slug}/`);
  await expect(page.getByTestId('entry-receipts')).toBeVisible();
  expect((await leaksOn(page, secrets)).length).toBeGreaterThan(0);

  await page.goto('vote/');
  await expect(page.getByTestId('vote-page')).toBeVisible();
  expect(await leaksOn(page, secrets)).toEqual([]);
  await page.getByTestId('play-A').click();
  const frame = page.locator('iframe').first();
  await expect(frame).toBeVisible();
  expect(await leaksOn(page, secrets)).toEqual([]);
  expect((await frame.getAttribute('src')) ?? '').toMatch(/\/play\/[a-z]+\//);
  expect(await frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
  await page.getByTestId('next-pair').click();
  expect(await leaksOn(page, secrets)).toEqual([]);

  // Positive control: injecting a real model name into the DOM is detected.
  await page.evaluate((m) => document.body.append(` ${m} `), all[0]?.model ?? '');
  expect((await leaksOn(page, secrets)).length).toBeGreaterThan(0);
});

test('entry game frame is sandboxed without same-origin access', async ({ page }) => {
  const entry = (await ranked(page)).find((d) => d.status !== 'dnf');
  await page.goto(`entry/${entry?.slug}/`);
  const sandbox = await page.getByTestId('game-frame').getAttribute('sandbox');
  expect(sandbox).toContain('allow-scripts');
  expect(sandbox).not.toContain('allow-same-origin');
});

for (const [name, route] of [
  ['home', './'],
  ['bake-off', 'bakeoff/fleet-command/'],
  ['entry', 'entry/fleet-lantern/'],
  ['vote', 'vote/'],
  ['legacy', 'bakeoff/void-war/'],
] as const) {
  test(`${name} page fits 390px and uses readable text`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route);
    await page.waitForSelector('main > *');
    await page.waitForLoadState('networkidle');
    const report = await layoutReport(page);
    expect(report.overflowX, 'horizontal overflow').toBeLessThanOrEqual(0);
    expect(report.minFontPx, report.minFontSample).toBeGreaterThanOrEqual(14);
    expect(report.emptyPanels).toBe(0);
  });
}

test('arena shell is keyboard accessible', async ({ page }) => {
  await page.goto('./');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
});
