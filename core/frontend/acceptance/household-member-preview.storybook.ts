import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test('Read-only fictional family view ' + theme, async ({ page }, info) => {
    const unexpected: string[] = []
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (
        url.origin === 'http://127.0.0.1:6006' &&
        !url.pathname.startsWith('/api/') &&
        route.request().method() === 'GET'
      )
        return route.continue()
      unexpected.push(route.request().method() + ' ' + url.pathname)
      return route.abort()
    })
    await page.goto(
      '/iframe.html?id=prototype-family-member-preview--preview&globals=theme:' +
        theme +
        ';a11y.manual:true&viewMode=story',
    )
    const region = page.getByRole('region', { name: 'Family member preview' })
    const view = region.getByRole('group', { name: 'Illustrated family view' })
    const home = region.getByRole('radio', { name: 'Home example' })
    const files = region.getByRole('radio', { name: 'Shared files' })
    const empty = region.getByRole('radio', { name: 'Empty folder' })
    const capture = async (state: string) => {
      const { violations } = await new AxeBuilder({ page })
        .include('section[aria-label="Family member preview"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(violations).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      await expect(view).toBeInViewport({ ratio: 1 })
      await expect(region.getByRole('link')).toHaveCount(0)
      await expect(region.getByRole('button')).toHaveCount(0)
      await expect(region.getByRole('textbox')).toHaveCount(0)
      await expect(region.locator('input[type=file]')).toHaveCount(0)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
      expect(unexpected).toEqual([])
    }

    await expect(region.getByText(/Fictional illustrations only/)).toBeVisible()
    await expect(home).toBeChecked()
    await expect(view.getByRole('heading', { name: 'Home', exact: true })).toBeVisible()
    await expect(view.getByText(/not an app launcher/)).toBeVisible()
    await capture('home')

    await page.keyboard.press('Tab')
    await expect(home).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(files).toBeFocused()
    await page.keyboard.press('Space')
    await expect(files).toBeChecked()
    await expect(view.getByRole('list', { name: 'Fictional folder contents' })).toBeVisible()
    await expect(view.getByRole('listitem')).toHaveCount(3)
    await expect(view.getByText('Weekend shopping list.txt')).toBeVisible()
    await expect(region.getByRole('status')).toHaveText('Showing Shared files.')
    await capture('files')

    await page.keyboard.press('ArrowRight')
    await expect(empty).toBeFocused()
    await page.keyboard.press('Space')
    await expect(empty).toBeChecked()
    await expect(
      view.getByRole('heading', { name: 'No example files in this folder' }),
    ).toBeVisible()
    await expect(view.getByText(/does not tell us whether any real files exist/)).toBeVisible()
    await expect(view.getByRole('list')).toHaveCount(0)
    await expect(region.getByRole('status')).toHaveText('Showing Empty folder.')
    await capture('empty')

    await page.keyboard.press('ArrowLeft')
    await expect(files).toBeFocused()
    await page.keyboard.press('Space')
    await expect(view.getByRole('listitem')).toHaveCount(3)
    await page.keyboard.press('Home')
    await expect(home).toBeFocused()
    await page.keyboard.press('Space')
    await expect(home).toBeChecked()
    await expect(view.getByRole('heading', { name: 'Home', exact: true })).toBeVisible()
    expect(unexpected).toEqual([])
  })
}
