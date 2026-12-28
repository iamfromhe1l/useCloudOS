import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type TestInfo } from '@playwright/test'

import { assertShellGeometry } from './helpers'

export async function captureRecovery(page: Page, info: TestInfo, state: string) {
  await page.evaluate(() => document.fonts.ready)
  await assertShellGeometry(page)
  if (state === 'checking' || state === 'denied') {
    await expect(page.locator('[data-app-retry]')).toBeInViewport()
    await expect(
      page
        .locator('[data-app-window] [role="status"]')
        .filter({ hasText: /Checking access|Could not confirm/ }),
    ).toBeInViewport({ ratio: 1 })
  }
  const axe = await new AxeBuilder({ page })
    .include('[data-app-window]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
    [],
  )
  await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
}
