import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test('fictional recovery illustration · ' + theme, async ({ page, baseURL }, info) => {
    const unexpected: string[] = []
    await page.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (
        url.origin === baseURL &&
        request.method() === 'GET' &&
        !url.pathname.startsWith('/api/')
      ) {
        return route.continue()
      }
      unexpected.push(request.method() + ' ' + url.pathname)
      return route.abort()
    })
    await page.goto(
      '/iframe.html?id=prototype-household-recovery-illustration--preview&globals=theme:' +
        theme +
        ';a11y.manual:true&viewMode=story',
    )
    const region = page.getByRole('region', { name: 'Household recovery illustration' })
    const outcome = region.getByRole('region', { name: 'Illustrated outcome' })
    const copy = region.getByRole('button', { name: 'Show separate copy example' })
    const replace = region.getByRole('button', { name: 'Show replacement example' })
    const capture = async (state: string) => {
      expect(
        (
          await new AxeBuilder({ page })
            .include('section[aria-label="Household recovery illustration"]')
            .analyze()
        ).violations,
      ).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: info.outputPath(state + '.png'),
        animations: 'disabled',
        fullPage: true,
      })
      expect(unexpected).toEqual([])
    }
    await expect(region.getByText(/does not access files/)).toBeVisible()
    await expect(copy).toHaveAttribute('aria-pressed', 'true')
    await expect(replace).toHaveAttribute('aria-pressed', 'false')
    await expect(outcome.getByRole('heading', { name: 'Keep both versions' })).toBeVisible()
    await expect(outcome.getByRole('listitem')).toHaveCount(2)
    await expect(outcome.getByText('Holiday plans (earlier copy).txt')).toBeVisible()
    await capture('copy')
    await page.keyboard.press('Tab')
    await expect(copy).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(replace).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(replace).toBeFocused()
    await expect(replace).toHaveAttribute('aria-pressed', 'true')
    await expect(copy).toHaveAttribute('aria-pressed', 'false')
    await expect(
      outcome.getByRole('heading', { name: 'Potentially replace the original' }),
    ).toBeVisible()
    await expect(outcome.getByText(/Changes made after 10 October might be lost/)).toBeVisible()
    await expect(
      outcome.getByText(/Risk: the current version may no longer be available/),
    ).toBeVisible()
    await expect(
      outcome.getByText(/actual recovery availability and outcomes are unknown/),
    ).toBeVisible()
    await capture('replacement')
    await page.keyboard.press('Shift+Tab')
    await expect(copy).toBeFocused()
    await page.keyboard.press('Space')
    await expect(copy).toBeFocused()
    await expect(copy).toHaveAttribute('aria-pressed', 'true')
    await expect(replace).toHaveAttribute('aria-pressed', 'false')
    await expect(outcome.getByRole('heading', { name: 'Keep both versions' })).toBeVisible()
    await expect(outcome.getByRole('listitem')).toHaveCount(2)
    await expect(outcome.getByText('Holiday plans (earlier copy).txt')).toBeVisible()
    await expect(region.getByRole('button')).toHaveCount(2)
    expect(unexpected).toEqual([])
  })
}
