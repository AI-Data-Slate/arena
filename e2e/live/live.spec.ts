import { expect, test, type Page } from '@playwright/test';

const CONTESTANTS = ['void-war-hermes', 'void-war-claude-code', 'void-war-antigravity'] as const;

async function gotoReady(page: Page, path: string): Promise<void> {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(response, `GET ${path} returned no response`).not.toBeNull();
  expect(response!.status(), `GET ${path} status`).toBeLessThan(400);
}

/**
 * Smoke tests the deployed GitHub Pages site (not a local preview): gallery,
 * bake-off page and each Void War demo iframe. Override with ARENA_LIVE_URL.
 */
test('live manifest lists the example and all three contestants', async ({ request }) => {
  const response = await request.get('demos.json');
  expect(response.ok()).toBeTruthy();
  const demos = (await response.json()) as Array<{ slug: string; tags: string[] }>;
  const slugs = demos.map((d) => d.slug);
  expect(slugs).toContain('example');
  for (const slug of CONTESTANTS) expect(slugs).toContain(slug);
  expect(demos.filter((d) => d.tags.includes('bakeoff:void-war'))).toHaveLength(3);
});

test('live gallery renders cards and filters', async ({ page }) => {
  await gotoReady(page, './');
  await expect(page.getByTestId('gallery')).toBeVisible();
  await expect(page.getByTestId('demo-card').first()).toBeVisible();
  await expect(page.getByTestId('demo-card')).toHaveCount(4);
  await expect(page.getByTestId('gallery-count')).toContainText('4');
  await page.getByTestId('filter-family').selectOption('void-war');
  await expect(page.getByTestId('demo-card')).toHaveCount(3);
});

test('live bake-off page shows three contestants, scorecard and results link', async ({ page }) => {
  await gotoReady(page, 'bakeoff/void-war/');
  await expect(page.getByTestId('bakeoff-page')).toBeVisible();
  await expect(page.getByTestId('contestant')).toHaveCount(3);
  await expect(page.getByTestId('scores-table')).toBeVisible();
  await expect(page.getByTestId('results-link')).toHaveAttribute('href', /RESULTS\.md/);
  const frames = page.locator('[data-testid="contestant-frame"]');
  await expect(frames).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) {
    // Frames are lazy-loaded; bring each into view before checking its content.
    await frames.nth(i).scrollIntoViewIfNeeded();
    const frame = frames.nth(i).contentFrame();
    await expect(frame.locator('[data-testid="game-title"]')).toHaveText('Void War Rebellion');
  }
});

for (const slug of CONTESTANTS) {
  test(`live demo ${slug} loads its select screen`, async ({ page }) => {
    await gotoReady(page, `demos/${slug}/?seed=live-smoke&fast=1`);
    await expect(page.locator('[data-testid="game-title"]')).toHaveText('Void War Rebellion');
    await expect(page.locator('[data-testid="faction-select"]')).toBeVisible();
    await expect(page.locator('[data-testid="faction-imperial"]')).toBeVisible();
    await expect(page.locator('[data-testid="faction-traitor"]')).toBeVisible();
    await expect(page.locator('[data-testid="start-battle"]')).toBeDisabled();

    // A real interaction: pick a side and start the battle.
    await page.locator('[data-testid="faction-imperial"]').click();
    await expect(page.locator('[data-testid="start-battle"]')).toBeEnabled();
    await page.locator('[data-testid="start-battle"]').click();
    await expect(page.locator('[data-testid="dice-tray"]')).toBeVisible();
    await expect(page.locator('[data-testid="faction-select"]')).toHaveCount(0);
  });
}

test('live site has no console errors on the gallery or bake-off page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await gotoReady(page, './');
  await expect(page.getByTestId('gallery')).toBeVisible();
  await gotoReady(page, 'bakeoff/void-war/');
  await expect(page.getByTestId('contestant')).toHaveCount(3);
  expect(errors, `browser errors: ${errors.join('; ')}`).toEqual([]);
});

test('live shell links use the /arena/ subpath', async ({ page }) => {
  await gotoReady(page, './');
  const links = page.locator('a[href^="/arena/"]');
  await expect(links.first()).toBeVisible();
  expect(new URL((await links.first().getAttribute('href')) ?? '', page.url()).pathname).toContain(
    '/arena/',
  );
});
