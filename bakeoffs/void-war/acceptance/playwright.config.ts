import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Black-box acceptance suite for Void War Rebellion (see ../CONTRACT.md).
//
//   DEMO_SLUG        demo slug to test, e.g. void-war-hermes (required)
//   ACCEPTANCE_ROOT  static directory to serve (default: <repo>/dist, from `npm run build`)
//   VITE_BASE        base path the build was made with (default: /arena/)
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const slug = process.env.DEMO_SLUG;
if (!slug) throw new Error('Set DEMO_SLUG, e.g. DEMO_SLUG=void-war-hermes npm run acceptance');
const root = path.resolve(repoRoot, process.env.ACCEPTANCE_ROOT ?? 'dist');
const base = process.env.VITE_BASE ?? '/arena/';
const port = Number(process.env.ACCEPTANCE_PORT ?? 4175);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: here,
  outputDir: path.join(repoRoot, 'test-results', 'acceptance', slug),
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: path.join(repoRoot, 'test-results', `acceptance-${slug}.json`) }],
  ],
  use: {
    baseURL: `${origin}${base}demos/${slug}/`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', testMatch: /game\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'mobile',
      testMatch: /mobile\.spec\.ts$/,
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: `npx vite preview --outDir "${root}" --base ${base} --port ${port} --strictPort --host 127.0.0.1`,
    cwd: here,
    url: `${origin}${base}demos/${slug}/`,
    reuseExistingServer: !process.env.CI,
  },
});
