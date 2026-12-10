import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/benchmarks',
  testMatch: 'window-cycle.benchmark.ts',
  outputDir: 'test-results/window-cycle',
  workers: 1,
  retries: 0,
  timeout: 1_200_000,
  reporter: 'list',
})
