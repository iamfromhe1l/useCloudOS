import { expect, type Locator, test } from '@playwright/test'

/** Double root text at the original viewport, then restore the keyboard path. */
export async function checkUploadReflow(dialog: Locator, name: string) {
  const page = dialog.page()
  const region = dialog.getByRole('region')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  try {
    await expect(region).toBeVisible()
    for (const box of [dialog, region]) {
      expect(await box.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await expect(dialog).toBeInViewport({ ratio: 1 })
    await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: test.info().outputPath('root-200.png'), animations: 'disabled' })
  } finally {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = ''
    })
  }
}
