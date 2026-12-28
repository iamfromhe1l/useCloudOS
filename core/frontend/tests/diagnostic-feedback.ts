import { expect, type Locator } from '@playwright/test'

export async function expectCopyFeedback(copy: Locator, status: Locator) {
  await expect(status).toBeVisible()
  await expect(status).toBeInViewport({ ratio: 1 })
  await expect(copy).toBeFocused()
  await expect(copy).toBeInViewport({ ratio: 0.95 })
}
