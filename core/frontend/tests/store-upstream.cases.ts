import { expect, type Page } from '@playwright/test'

export async function checkUpstream(
  page: Page,
  theme: string,
  project: string,
  check: (page: Page) => Promise<void>,
  capture: (page: Page, name: string, theme: string, project: string) => Promise<void>,
) {
  const section = page.getByRole('region', { name: 'Upstream projects' })
  await expect(section.getByText('Not ready to install')).toBeVisible()
  await check(page)
  const summaries = section.locator('summary')
  await expect(summaries).toHaveCount(5)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Shared files and recovery' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(summaries.first()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(section.getByText(/Private service networking/)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(section.getByRole('link').first()).toBeFocused()
  await check(page)
  await capture(page, 'requirements', theme, project)

  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await page.evaluate(() => {
    document.documentElement.style.fontSize = ''
  })
  await page.setViewportSize(
    project === 'compact' ? { width: 195, height: 422 } : { width: 720, height: 450 },
  )
  for (const item of await section.locator('details').all()) {
    const summary = item.locator('summary')
    if ((await item.getAttribute('open')) === null) await summary.press('Space')
    await expect(item.getByRole('link')).toHaveCount(3)
    expect(await item.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await summary.press('Enter')
    await expect(summary).toBeFocused()
  }
  await capture(page, 'reflow', theme, project)
}
