import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/benchmarks',
  testMatch: 'frontend-preview.benchmark.ts',
  outputDir: 'test-results/performance',
  workers: 1,
  retries: 0,
  timeout: 1_200_000,
  reporter: 'list',
  webServer: {
    command: '../../node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
})
