import { expect, test } from '@playwright/test'

import { openSnapshot } from './nested-fixture'
for (const theme of ['dark', 'light'] as const)
  test(theme, async ({ page }, info) => {
    const { calls } = await openSnapshot(page, theme, false)
    await expect(page.getByRole('button', { name: /Restore as a copy/ })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('before.png'), animations: 'disabled' })
    expect(calls).toEqual([])
  })

test('without Web Crypto keep downloads available without offering a nested write', async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    Object.defineProperty(globalThis.crypto, 'subtle', { value: undefined }),
  )
  const { calls, check } = await openSnapshot(page, 'dark')
  await expect(page.getByText(/This browser can’t verify copies/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Restore as a copy/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Download Receipt.pdf' })).toHaveAttribute(
    'href',
    /file=Scans%2FReceipt.pdf/,
  )
  await check.press('Space')
  await expect(page.getByRole('link', { name: 'Download selected files' })).toHaveAttribute(
    'href',
    /file=\.&pick=Scans%2FReceipt.pdf/,
  )
  await page
    .getByText(/This browser can’t verify copies/)
    .evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await page.screenshot({ path: info.outputPath('no-crypto.png') })
  expect(calls).toEqual([])
})
