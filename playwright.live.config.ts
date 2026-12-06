import { defineConfig, devices } from '@playwright/test';

/** Live Pages smoke: run against the deployed site, no local webServer. */
const liveURL = process.env.ARENA_LIVE_URL ?? 'https://ai-data-slate.github.io/arena/';

export default defineConfig({
  testDir: './e2e/live',
  retries: 1,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: liveURL,
    ...devices['Desktop Chrome'],
  },
});
