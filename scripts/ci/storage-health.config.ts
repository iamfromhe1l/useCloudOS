import { fileURLToPath } from 'node:url'

import core from '../../core/frontend/playwright.config'

// The contract fulfills the built index/assets and forwards device requests
// over pipes. No Vite listener or live Core is needed.
export default {
  ...core,
  testDir: fileURLToPath(new URL('../../core/frontend/tests/', import.meta.url)),
  testMatch: ['storage-overview.spec.ts', 'power-contract.spec.ts'],
  webServer: undefined,
  retries: 0,
}
