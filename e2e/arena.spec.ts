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

/** Entries that were judged (they carry a codename), anchors and the broken fixture included. */
async function ranked(page: Page): Promise<DemoManifest[]> {
  return (await fleet(page)).filter((d) => d.codename);
}

/** Judged contestants: not the legacy anchor, not the broken fixture. */
async function contestants(page: Page): Promise<DemoManifest[]> {
  return (await ranked(page)).filter((d) => !d.role);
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
    // Anchors and the broken fixture have no model or harness; the tile says what they are.
    if (entry.role) continue;
    await expect(tile).toContainText(entry.model);
    await expect(tile).toContainText(entry.harness);
  }
  // The floor check failed, so tiles show a record and no rating or interval.
  await expect(page.getByTestId('tile-record').first()).toContainText('no ranking');
  await expect(page.getByTestId('tile-rating').filter({ hasText: '95%' })).toHaveCount(0);
  await expect(page.getByTestId('fixture-banner')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.getByTestId('legacy-link').click();
  await expect(page.getByTestId('contestant')).toHaveCount(3);
  await expect(page.getByTestId('scores-table')).toBeVisible();
  await expect(page.getByTestId('results-link')).toHaveAttribute('href', /RESULTS\.md/);
});

test('home hero shows a random contestant, never an anchor or the fixture', async ({ page }) => {
  const all = await fleet(page);
  const pool = (await contestants(page)).filter((d) => d.status !== 'dnf');
  const seen = new Set<string>();
  // Sweep the random source across its whole range, one page load per slot.
  await page.addInitScript(() => {
    Math.random = () => Number(window.name || 0);
  });
  await page.goto('./');
  for (let i = 0; i < pool.length; i += 1) {
    await page.evaluate((v) => (window.name = v), String((i + 0.5) / pool.length));
    await page.reload();
    const caption = page.getByTestId('hero-caption');
    await expect(caption).toContainText('Now showing: ');
    const href = (await page.getByTestId('hero-play').getAttribute('href')) ?? '';
    const slug = /entry\/([^/]+)\//.exec(href)?.[1] ?? '';
    const entry = all.find((d) => d.slug === slug);
    expect(entry?.role, slug).toBeUndefined();
    await expect(caption).toContainText(entry?.title ?? '?');
    seen.add(slug);
  }
  expect([...seen].sort()).toEqual(pool.map((d) => d.slug).sort());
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
  const tile = page.locator('[data-testid="entry-tile"][data-slug="fleet-astra"]');
  await tile.scrollIntoViewIfNeeded();
  await tile.hover();
  await expect
    .poll(() => tile.locator('video').evaluate((v: HTMLVideoElement) => !v.paused))
    .toBe(true);
});

test('bake-off page publishes no ranking: records, pair matrix and trust report only', async ({
  page,
}) => {
  const raw = (await (await page.request.get('bakeoffs/fleet-command/judging.json')).json()) as {
    published: boolean;
    boards: {
      agent: { records: Record<string, { wins: number; losses: number; ties: number }> };
    };
  };
  expect(raw.published).toBe(false);
  await page.goto('bakeoff/fleet-command/');
  await expect(page.getByTestId('no-ranking')).toContainText('No ranking is published');
  await expect(page.getByTestId('no-ranking')).toContainText('(the v1 anchor)');
  const codenames = new RegExp(
    `\\b(${(await ranked(page)).map((d) => d.codename).join('|')})\\b`,
    'i',
  );
  await expect(page.getByTestId('no-ranking')).not.toContainText(codenames);
  await expect(page.getByTestId('trust-report')).not.toContainText(codenames);
  await expect(page.getByTestId('board-note')).toContainText(
    '44 judged verdicts from three agent judges, 18 automatic losses for the entry that did not finish, 1 verdict missing.',
  );
  const rows = page.getByTestId('record-row');
  await expect(rows).toHaveCount((await fleet(page)).length);
  for (const entry of await ranked(page)) {
    const r = raw.boards.agent.records[entry.codename ?? ''];
    expect(r, entry.slug).toBeDefined();
    await expect(
      page.locator(`[data-testid="record-row"][data-slug="${entry.slug}"]`).getByTestId('record'),
    ).toHaveText(`${r?.wins}–${r?.losses}–${r?.ties}`);
  }
  // No rating, interval, rank or toggle may leak into a board that is not a ranking.
  await expect(page.locator('svg.interval')).toHaveCount(0);
  await expect(page.getByTestId('not-separated')).toHaveCount(0);
  await expect(page.getByTestId('board-row')).toHaveCount(0);
  await expect(page.getByTestId('pair-matrix')).toBeVisible();
  await expect(page.getByTestId('trust-report')).toContainText('Floor check');
  await expect(page.getByTestId('trust-report')).toContainText('Failed');
  for (const doc of ['Brief', 'Harness', 'Judging', 'Results'])
    await expect(page.getByRole('link', { name: doc })).toHaveAttribute(
      'href',
      /fleet-command\/\w+\.md$/,
    );
  // Names fit on one line at 1440px.
  await page.setViewportSize({ width: 1440, height: 900 });
  // Every records column is visible: the table does not scroll sideways.
  const records = await page.getByTestId('records-table').evaluate((table) => ({
    content: table.parentElement?.scrollWidth ?? Infinity,
    host: table.parentElement?.clientWidth ?? 0,
  }));
  expect(records.content, 'records table is clipped at 1440px').toBeLessThanOrEqual(records.host);
  const wrapped = await page.evaluate(
    () =>
      Array.from(
        document.querySelectorAll(
          '[data-testid="record-row"] .row-link, [data-testid="record-row"] [data-label="Model"], [data-testid="record-row"] [data-label="Harness"]',
        ),
      ).filter((cell) => {
        // Count distinct text line boxes; cell height includes padding and thumbnails.
        const range = document.createRange();
        range.selectNodeContents(cell);
        const tops = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top / 4)));
        return tops.size > 1;
      }).length,
  );
  expect(wrapped).toBe(0);
  // The pair matrix fits the page at 1440px: no sideways scroll, column headings and row names
  // stay within the container.
  const matrix = await page.evaluate(() => {
    const scroll = document.querySelector('[data-testid="pair-matrix"] .table-scroll');
    const table = document.querySelector('[data-testid="pair-matrix"] table.matrix');
    return {
      scrollWidth: scroll?.scrollWidth ?? -1,
      clientWidth: scroll?.clientWidth ?? -2,
      tableWidth: table?.getBoundingClientRect().width ?? -1,
    };
  });
  expect(matrix.scrollWidth, 'matrix scrolls sideways at 1440px').toBeLessThanOrEqual(
    matrix.clientWidth,
  );
  expect(matrix.tableWidth).toBeLessThanOrEqual(matrix.clientWidth);
});

test('entry page: large frame, attract by default, switch to play, fullscreen button', async ({
  page,
}) => {
  const entry = (await contestants(page)).find((d) => d.status !== 'dnf');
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
  await expect(page.getByTestId('vote-page')).toContainText(
    'Names are hidden on this page, but results are published, so votes are informed preference, not blind judging.',
  );
  await expect(page.getByTestId('vote-page')).not.toContainText('anonymous');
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
  // Six votes in a row must each be a different pair while unseen pairs remain.
  expect(seen.size).toBe(6);
});

/** Secrets that must never reach vote mode; short strings are skipped as too ambiguous. */
function secretsOf(all: DemoManifest[]): string[] {
  // The anchors' slugs are plain site chrome ("legacy" is a nav link) and carry no model name.
  const values = all.flatMap((d) => (d.role ? [d.title] : [d.model, d.harness, d.slug, d.title]));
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

  // Anchors and the broken fixture are never offered for a human vote.
  const voteJson = (await (await page.request.get('vote.json')).json()) as {
    entries: Array<{ codename: string }>;
  };
  for (const d of all.filter((e) => e.role && e.codename)) {
    expect(voteJson.entries.map((e) => e.codename)).not.toContain(d.codename);
  }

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
  const entry = (await contestants(page)).find((d) => d.status !== 'dnf');
  await page.goto(`entry/${entry?.slug}/`);
  const sandbox = await page.getByTestId('game-frame').getAttribute('sandbox');
  expect(sandbox).toContain('allow-scripts');
  expect(sandbox).not.toContain('allow-same-origin');
});

for (const [name, route] of [
  ['home', './'],
  ['bake-off', 'bakeoff/fleet-command/'],
  ['entry', 'entry/fleet-astra/'],
  ['vote', 'vote/'],
  ['legacy', 'bakeoff/void-war/'],
] as const) {
  test(`${name} page fits 390px and uses readable text`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route);
    await page.waitForSelector('main > *');
    // Streaming attract clips keep a 206 range response open, so networkidle can hang on home.
    await page.evaluate(async () => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await document.fonts.ready;
      const pending = Array.from(document.querySelectorAll('img')).filter(
        (img) =>
          !img.complete &&
          (img.loading !== 'lazy' || img.getBoundingClientRect().top < window.innerHeight),
      );
      await Promise.all(
        pending.map(
          (img) =>
            new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            }),
        ),
      );
    });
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
