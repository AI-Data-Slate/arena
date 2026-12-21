import { expect, test } from '@playwright/test';

test('arena shell loads under the /arena/ subpath', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('arena-shell')).toBeVisible();
  await expect(page.getByTestId('nav-gallery')).toBeVisible();
  await expect(page.getByTestId('hero')).toBeVisible();
});

test('example demo loads under the /arena/ subpath', async ({ page }) => {
  await page.goto('demos/example/');
  await expect(page.getByTestId('demo-root')).toBeVisible();
  await expect(page.getByTestId('demo-message')).toHaveText('The example demo is online.');
});

test('demos index is published', async ({ request }) => {
  const response = await request.get('demos.json');
  expect(response.ok()).toBeTruthy();
  const manifests = (await response.json()) as Array<{ slug: string }>;
  expect(manifests.map((m) => m.slug)).toContain('example');
});
