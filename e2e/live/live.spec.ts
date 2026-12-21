import { expect, test, type Page } from '@playwright/test';

/**
 * Checks the deployed GitHub Pages site (not a local preview). Override with ARENA_LIVE_URL.
 * Everything is derived from the site's own published data (`demos.json`, `judging.json`,
 * `vote.json`), so the checks follow the entries rather than a hard-coded list.
 */
interface Demo {
  slug: string;
  title: string;
  model: string;
  harness: string;
  bakeoff?: string;
  role?: 'anchor' | 'broken';
  status?: 'ok' | 'dnf';
  codename?: string;
  evidence?: { video?: string; poster?: string };
}

const BAKEOFF = 'fleet-command';
const SITE_ORIGIN = new URL(process.env.ARENA_LIVE_URL ?? 'https://ai-data-slate.github.io/arena/')
  .origin;

async function gotoReady(page: Page, path: string): Promise<void> {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(response, `GET ${path} returned no response`).not.toBeNull();
  expect(response!.status(), `GET ${path} status`).toBeLessThan(400);
}

async function fleet(page: Page): Promise<Demo[]> {
  const response = await page.request.get('demos.json');
  expect(response.ok()).toBeTruthy();
  const demos = (await response.json()) as Demo[];
  return demos.filter((d) => d.bakeoff === BAKEOFF);
}

/** Collects console errors and every request that leaves the site's origin. */
function watch(page: Page): { errors: string[]; offOrigin: string[] } {
  const seen = { errors: [] as string[], offOrigin: [] as string[] };
  page.on('pageerror', (e) => seen.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Chrome's own intervention note when a sandboxed (opaque-origin) game frame has an
    // `autofocus` control; the site's sandbox causes it and the game is unaffected.
    if (/^Blocked autofocusing on a <\w+> element in a cross-origin subframe\.$/.test(m.text()))
      return;
    seen.errors.push(`console: ${m.text()}`);
  });
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (['data:', 'blob:', 'about:'].includes(url.protocol)) return;
    if (url.origin !== SITE_ORIGIN) seen.offOrigin.push(r.url());
  });
  return seen;
}

test('live site publishes every fleet entry, the anchor and the broken fixture, no samples', async ({
  request,
}) => {
  const demos = (await (await request.get('demos.json')).json()) as Demo[];
  const entries = demos.filter((d) => d.bakeoff === BAKEOFF);
  expect(entries.length).toBeGreaterThanOrEqual(7);
  const slugs = entries.map((d) => d.slug);
  for (const slug of ['fleet-astra', 'fleet-fable', 'fleet-neon', 'fleet-opus', 'fleet-qwen'])
    expect(slugs).toContain(slug);
  expect(entries.find((d) => d.role === 'anchor')?.slug).toBe('legacy');
  const broken = entries.find((d) => d.role === 'broken');
  expect(broken?.slug).toBe('fixture-broken');
  expect(broken?.status).toBe('dnf');
  // Invented sample entries must not appear beside real ones.
  expect(slugs.filter((s) => /^fleet-(crown|ember|gate|lantern|meridian)$/.test(s))).toEqual([]);
  for (const e of entries) expect(e.codename, e.slug).toBeTruthy();
});

test('live home shows a tile for every entry and the videos play', async ({ page }) => {
  await gotoReady(page, './');
  const entries = await fleet(page);
  await expect(page.getByTestId('hero')).toBeVisible();
  await expect(page.getByTestId('fixture-banner')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.getByTestId('entry-tile')).toHaveCount(entries.length);
  // The hero's attract clip plays on its own.
  const hero = page.getByTestId('hero-video');
  await expect
    .poll(() => hero.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0))
    .toBe(true);
  // Each tile with a clip plays it on hover.
  for (const entry of entries.filter((d) => d.evidence?.video)) {
    const tile = page.locator(`[data-testid="entry-tile"][data-slug="${entry.slug}"]`);
    await tile.scrollIntoViewIfNeeded();
    await tile.hover();
    await expect
      .poll(() => tile.locator('video').evaluate((v: HTMLVideoElement) => !v.paused), {
        message: `${entry.slug} poster video plays`,
      })
      .toBe(true);
  }
});

test('live entry pages load their game with no console errors and no off-origin request', async ({
  context,
  page,
}) => {
  await gotoReady(page, './');
  const entries = await fleet(page);
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries.filter((d) => d.status !== 'dnf')) {
    const entryPage = await context.newPage();
    const seen = watch(entryPage);
    await gotoReady(entryPage, `entry/${entry.slug}/`);
    await expect(entryPage.getByTestId('entry-title')).toBeVisible();
    await expect(entryPage.getByTestId('game-frame'), `${entry.slug} frame`).toBeVisible();
    await entryPage.waitForTimeout(4000);
    const inner = entryPage.frames().find((f) => f !== entryPage.mainFrame());
    expect(inner, `${entry.slug} game frame loaded`).toBeDefined();
    const painted = await inner!.evaluate(
      () => document.body.innerText.trim().length > 0 || document.querySelector('canvas') !== null,
    );
    expect(painted, `${entry.slug} painted something`).toBe(true);
    expect(seen.errors, `${entry.slug} errors`).toEqual([]);
    expect(seen.offOrigin, `${entry.slug} off-origin requests`).toEqual([]);
    await entryPage.close();
  }
  const dnf = entries.find((d) => d.status === 'dnf');
  expect(dnf).toBeDefined();
  await gotoReady(page, `entry/${dnf?.slug}/`);
  await expect(page.getByTestId('stage')).toContainText('Did not finish');
});

test('live bake-off page matches judging.json and publishes no ranking', async ({ page }) => {
  const raw = (await (await page.request.get(`bakeoffs/${BAKEOFF}/judging.json`)).json()) as {
    published: boolean;
    boards: {
      agent: {
        comparisons: number;
        records: Record<string, { wins: number; losses: number; ties: number }>;
      };
    };
  };
  const site = (await (await page.request.get(`bakeoffs/${BAKEOFF}/leaderboard.json`)).json()) as {
    published?: boolean;
    boards: { agent: { entries: unknown[]; verdicts: number } };
  };
  // The page must follow the data: a failed floor check publishes records only.
  expect(site.published).toBe(raw.published);
  expect(site.boards.agent.verdicts).toBe(raw.boards.agent.comparisons);
  if (!raw.published) expect(site.boards.agent.entries).toEqual([]);
  const entries = await fleet(page);
  await gotoReady(page, `bakeoff/${BAKEOFF}/`);
  if (!raw.published) {
    await expect(page.getByTestId('no-ranking')).toContainText('No ranking is published');
    await expect(page.getByTestId('board-row')).toHaveCount(0);
    await expect(page.locator('svg.interval')).toHaveCount(0);
  }
  await expect(page.getByTestId('record-row')).toHaveCount(entries.length);
  for (const entry of entries) {
    const r = raw.boards.agent.records[entry.codename ?? ''];
    expect(r, entry.slug).toBeDefined();
    await expect(
      page.locator(`[data-testid="record-row"][data-slug="${entry.slug}"]`).getByTestId('record'),
    ).toHaveText(`${r?.wins}–${r?.losses}–${r?.ties}`);
  }
  await expect(page.getByTestId('pair-matrix')).toBeVisible();
  await expect(page.getByTestId('trust-report')).toContainText('Floor check');
});

test('live vote mode shows two codenamed entries and no model or harness string', async ({
  page,
}) => {
  const entries = await fleet(page);
  const vote = (await (await page.request.get('vote.json')).json()) as {
    entries: Array<{ codename: string }>;
  };
  const dnf = entries.find((d) => d.status === 'dnf');
  expect(vote.entries.map((e) => e.codename)).not.toContain(dnf?.codename);
  // The legacy anchor and the broken fixture are never put to a human vote.
  for (const d of entries.filter((e) => e.role && e.codename)) {
    expect(vote.entries.map((e) => e.codename)).not.toContain(d.codename);
  }
  const secrets = [
    ...new Set(
      entries
        .flatMap((d) => (d.role ? [d.title] : [d.model, d.harness, d.slug, d.title]))
        .filter((s) => s.length >= 4),
    ),
  ];
  await gotoReady(page, 'vote/');
  await expect(page.getByTestId('vote-page')).toBeVisible();
  await expect(page.getByTestId('vote-stage-A')).toBeVisible();
  await expect(page.getByTestId('vote-stage-B')).toBeVisible();
  await expect(page.locator('.vote-label')).toHaveCount(2);
  const html = (await page.evaluate(() => document.documentElement.outerHTML)).toLowerCase();
  const hay = [html, page.url().toLowerCase(), (await page.title()).toLowerCase()];
  const leaked = secrets.filter((s) => {
    const pattern = new RegExp(
      `(?<![a-z0-9])${s.toLowerCase().replace(/[^a-z0-9]/g, '.')}(?![a-z0-9])`,
    );
    return hay.some((h) => pattern.test(h));
  });
  expect(leaked, 'model, harness, title or slug in vote mode').toEqual([]);
  await page.getByTestId('play-A').click();
  const frame = page.locator('iframe').first();
  await expect(frame).toBeVisible();
  expect(await frame.getAttribute('src')).toMatch(/\/play\/[a-z]+\/\?seed=vote$/);
});

test('live vote mode builds the prefilled ballot issue URL', async ({ page, context }) => {
  await gotoReady(page, 'vote/');
  await expect(page.getByTestId('submit-ballot')).toBeDisabled();
  await page.locator('label[for="overall-A"]').click();
  await page.getByTestId('save-vote').click();
  await expect(page.getByTestId('vote-count')).toContainText('1 vote saved');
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
  const body = url.searchParams.get('body') ?? '';
  expect(body).toContain('"schema":"arena-ballot/1"');
  expect(body).toContain(`"bakeoff":"${BAKEOFF}"`);
});

test('live legacy v1 bake-off page still shows three contestants', async ({ page }) => {
  await gotoReady(page, 'bakeoff/void-war/');
  await expect(page.getByTestId('contestant')).toHaveCount(3);
  await expect(page.getByTestId('results-link')).toHaveAttribute('href', /RESULTS\.md/);
});

test('live shell links use the /arena/ subpath', async ({ page }) => {
  await gotoReady(page, './');
  await expect(page.locator('a[href^="/arena/"]').first()).toBeVisible();
});
