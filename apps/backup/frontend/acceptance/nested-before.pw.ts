import { expect, test } from '@playwright/test'

import { openSnapshot } from './nested-fixture'
for (const theme of ['dark', 'light'] as const)
  test(theme, async ({ page }, info) => {
    const { calls } = await openSnapshot(page, theme, false)
    await expect(page.getByRole('button', { name: /Restore as a copy/ })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('before.png'), animations: 'disabled' })
    expect(calls).toEqual([])
  })
