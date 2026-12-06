import { defineConfig } from 'vitest/config';

// Demo-local test config: the repository root config only collects tests/**.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
