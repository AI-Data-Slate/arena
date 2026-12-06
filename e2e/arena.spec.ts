import { expect, test, type Page } from '@playwright/test';
import type { DemoManifest } from '../site/src/data.js';

async function exampleManifest(page: Page): Promise<DemoManifest> {
  const response = await page.request.get('demos.json');
  expect(response.ok()).toBeTruthy();
  const demos = (await response.json()) as DemoManifest[];
  const example = demos.find((d) => d.slug === 'example');
  expect(example).toBeDefined();
  return example as DemoManifest;
}

async function stubDemos(page: Page, demos: DemoManifest[]): Promise<void> {
  await page.route('**/demos.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(demos) }),
  );
}

test('gallery lists demos and filters by model, harness and family', async ({ page }) => {
  const example = await exampleManifest(page);
  const second: DemoManifest = {
    ...example,
    slug: 'another-demo',
    title: 'Another Demo',
    family: 'other-family',
    model: 'model-z',
    harness: 'CLI harness',
  };
  await stubDemos(page, [example, second]);

  await page.goto('./');
  await expect(page.getByTestId('gallery')).toBeVisible();
  await expect(page.getByTestId('demo-card')).toHaveCount(2);
  await expect(page.getByTestId('gallery-count')).toContainText('2');

  await page.getByTestId('filter-model').selectOption(example.model);
  await expect(page.getByTestId('demo-card')).toHaveCount(1);
  await expect(page.getByTestId('demo-card')).toContainText(example.title);

  await page.getByTestId('filter-model').selectOption('');
  await page.getByTestId('filter-harness').selectOption('CLI harness');
  await expect(page.getByTestId('demo-card')).toHaveCount(1);
  await expect(page.getByTestId('demo-card')).toContainText('Another Demo');

  await page.getByTestId('filter-harness').selectOption('');
  await page.getByTestId('filter-family').selectOption('other-family');
  await expect(page.getByTestId('demo-card')).toHaveCount(1);

  // Real click from a card opens the demo page.
  await page.getByTestId('filter-family').selectOption(example.family);
  await page.screenshot({ path: 'test-results/screenshots/gallery.png', fullPage: true });
  await page.getByTestId('demo-card').getByRole('link', { name: 'Open demo' }).click();
  await expect(page).toHaveURL(/\/demo\/example\/?$/);
  await expect(page.getByTestId('demo-page')).toBeVisible();
});

test('demo page shows the iframe, receipts and a working prompt link', async ({ page }) => {
  const example = await exampleManifest(page);
  await page.route('https://github.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>source prompt</h1>' }),
  );
  await page.goto('demo/example/');
  await expect(page.getByTestId('demo-page')).toBeVisible();
  await expect(page.getByTestId('demo-frame')).toHaveAttribute('src', /demos\/example\//);
  await expect(page.getByTestId('demo-frame')).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(page.getByTestId('demo-receipts')).toContainText('Hermes kanban coder worker');
  await expect(page.getByTestId('prompt-link')).toHaveAttribute(
    'href',
    'https://github.com/AI-Data-Slate/arena/blob/main/PLAN.md#what-this-is',
  );
  await expect(page.getByTestId('demo-title')).toHaveText(example.title);
  await page.screenshot({ path: 'test-results/screenshots/demo-page.png', fullPage: true });

  // Real click: the source link must navigate out of the SPA, not silently re-route.
  await page.getByTestId('prompt-link').click();
  await expect(page).toHaveURL(
    'https://github.com/AI-Data-Slate/arena/blob/main/PLAN.md#what-this-is',
  );
  await expect(page.getByRole('heading', { name: 'source prompt' })).toBeVisible();
});

test('bake-off page renders one, two or three contestants and an empty state', async ({ page }) => {
  const example = await exampleManifest(page);
  const contestant = (slug: string, title: string): DemoManifest => ({
    ...example,
    slug,
    title,
    tags: ['bakeoff:void-war'],
  });

  await stubDemos(page, []);
  await page.goto('bakeoff/void-war/');
  await expect(page.getByTestId('bakeoff-empty')).toBeVisible();

  await stubDemos(page, [contestant('example', 'Example One')]);
  await page.reload();
  await expect(page.getByTestId('contestant')).toHaveCount(1);
  await expect(page.getByTestId('contestant')).toContainText('Example One');

  await stubDemos(page, [
    contestant('example', 'Example One'),
    contestant('another', 'Example Two'),
    contestant('third', 'Example Three'),
  ]);
  await page.reload();
  await expect(page.getByTestId('contestant')).toHaveCount(3);
  await expect(page.getByTestId('scores-table')).toBeVisible();
  await expect(page.getByTestId('results-link')).toHaveAttribute('href', /RESULTS\.md/);
  await page.screenshot({ path: 'test-results/screenshots/bakeoff-three.png', fullPage: true });

  // Mobile layout keeps the contestants readable.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('contestant')).toHaveCount(3);
  await page.screenshot({ path: 'test-results/screenshots/bakeoff-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });

  // Click through to the single demo page from the compare view.
  await page.getByTestId('contestant').first().getByRole('link', { name: 'View details' }).click();
  await expect(page).toHaveURL(/\/demo\/example\/?$/);
});

test('bake-off prompt links point to the source prompt', async ({ page }) => {
  const example = await exampleManifest(page);
  await stubDemos(page, [
    { ...example, tags: ['bakeoff:void-war'], prompt_ref: 'bakeoffs/void-war/PROMPT.md' },
  ]);
  await page.goto('bakeoff/void-war/');
  await expect(page.getByTestId('contestant')).toHaveCount(1);
  await expect(page.getByTestId('contestant-frame')).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(page.getByTestId('prompt-link').first()).toHaveAttribute(
    'href',
    'https://github.com/AI-Data-Slate/arena/blob/main/bakeoffs/void-war/PROMPT.md',
  );
});

test('arena shell is keyboard accessible', async ({ page }) => {
  await page.goto('./');
  const skip = page.getByRole('link', { name: 'Skip to gallery' });
  await expect(skip).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('gallery')).toBeFocused();

  await page.getByTestId('filter-model').focus();
  await page.getByTestId('filter-model').selectOption({ index: 0 });
  await expect(page.getByTestId('filter-model')).toBeFocused();
  await page.getByTestId('filter-family').focus();
  await page.getByTestId('filter-family').selectOption({ index: 0 });
  await expect(page.getByTestId('filter-family')).toBeFocused();
});
