import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test('synthetic family enrollment and exclusion ' + theme, async ({ page, baseURL }, info) => {
    const unexpected: string[] = []
    await page.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === baseURL && request.method() === 'GET' && !url.pathname.startsWith('/api/'))
        return route.continue()
      unexpected.push(request.method() + ' ' + url.pathname)
      return route.abort()
    })
    await page.goto(
      '/iframe.html?id=settings-family-synthetic--preview&globals=theme:' +
        theme +
        ';a11y.manual:true&viewMode=story',
    )
    const region = page.getByRole('region', { name: 'Family settings' })
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      const { violations } = await new AxeBuilder({ page })
        .include('[aria-label="Family settings"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(violations).toEqual([])
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
      expect(unexpected).toEqual([])
    }
    const exclude = region.getByRole('button', { name: 'Exclude River Example' })
    const enroll = region.getByRole('button', { name: 'Enroll Sam Example' })
    await expect(exclude).toBeVisible()
    await expect(enroll).toBeVisible()
    await expect(region.getByText(/Enrollment does not share/)).toBeVisible()
    await expect(
      region.getByText(/same existing account is intended to make its own personal files/),
    ).toBeVisible()
    await expect(region.getByText(/new account does not inherit old personal files/)).toBeVisible()
    await capture('members')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('radio', { name: 'Ready' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(exclude).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(region.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await expect(region.getByText(/account and documents are not deleted/)).toBeVisible()
    await capture('exclude-confirmation')
    await page.keyboard.press('Enter')
    await expect(exclude).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await expect(region.getByRole('button', { name: 'Confirm exclusion' })).toBeFocused()
    await page.keyboard.press('Enter')
    const reenroll = region.getByRole('button', { name: 'Enroll River Example' })
    await expect(reenroll).toBeVisible()
    await expect(region.getByRole('heading', { name: 'Family', exact: true })).toBeFocused()
    await page.getByRole('radio', { name: 'Change error' }).click()
    await reenroll.click()
    await expect(
      region.getByText(
        /does not grant access to other people’s folders or restore previous grants/,
      ),
    ).toBeVisible()
    await capture('enroll-confirmation')
    await region.getByRole('button', { name: 'Confirm enrollment' }).click()
    await expect(region.getByRole('alert')).toContainText('Membership change not confirmed')
    await expect(reenroll).toBeVisible()
    await capture('change-error')
    await region.getByRole('button', { name: 'Refresh list' }).click()
    await reenroll.click()
    await region.getByRole('button', { name: 'Confirm enrollment' }).click()
    await expect(exclude).toBeVisible()
    await page.getByRole('radio', { name: 'Waiting' }).click()
    await expect(region.getByRole('status')).toContainText('Reading eligible accounts')
    await expect(exclude).toHaveCount(0)
    await page.getByRole('radio', { name: 'Unavailable' }).click()
    await expect(region.getByRole('alert')).toContainText('Family information unavailable')
    await expect(region.getByText('No eligible accounts listed')).toHaveCount(0)
    await capture('unavailable')
    await region.getByRole('button', { name: 'Retry' }).click()
    await expect(exclude).toBeVisible()
    await page.getByRole('radio', { name: 'Empty' }).click()
    await expect(region.getByText('No eligible accounts listed')).toBeVisible()
    await capture('empty')
  })
}
