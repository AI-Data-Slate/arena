import { defineConfig, devices } from '@playwright/test';

const base = process.env.VITE_BASE ?? '/arena/';
const port = 4173;
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  testIgnore: 'live/**',
  use: {
    baseURL: `${origin}${base}`,
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: `npx vite preview --outDir dist --base ${base} --port ${port} --strictPort --host 127.0.0.1`,
    url: `${origin}${base}`,
    reuseExistingServer: !process.env.CI,
  },
});
