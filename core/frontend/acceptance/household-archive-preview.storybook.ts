import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test('Fictional household archive categories ' + theme, async ({ page }, info) => {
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
      '/iframe.html?id=prototype-household-archive-preview--preview&globals=theme:' +
        theme +
        ';a11y.manual:true&viewMode=story',
    )
    const region = page.getByRole('region', { name: 'Household archive preview' })
    const inbox = region.getByRole('radio', { name: 'With items' })
    const empty = region.getByRole('radio', { name: 'Empty inbox' })
    const photo = region.getByRole('button', { name: 'Weekend picnic.jpg · Photo' })
    const receipt = region.getByRole('button', { name: 'Grocery receipt.pdf · Receipt' })
    const documentItem = region.getByRole('button', { name: 'School notice.txt · Document' })
    const category = region.getByRole('group', { name: 'Category preview' })
    const memories = region.getByRole('radio', { name: 'Memories' })
    const purchases = region.getByRole('radio', { name: 'Purchases' })
    const documents = region.getByRole('radio', { name: 'Documents' })
    const capture = async (state: string, count: number) => {
      const { violations } = await new AxeBuilder({ page })
        .include('section[aria-label="Household archive preview"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(violations).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      await expect(region.getByRole('button')).toHaveCount(count)
      await expect(region.getByRole('link')).toHaveCount(0)
      await expect(region.getByRole('textbox')).toHaveCount(0)
      await expect(region.locator('input[type=file]')).toHaveCount(0)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
      expect(unexpected).toEqual([])
    }
    const assertInboxUnchanged = async () => {
      await expect(region.getByRole('listitem')).toHaveCount(3)
      await expect(region.getByText(/All three items stay in the example inbox/)).toBeVisible()
    }
    await expect(region.getByText(/Fictional examples only/)).toBeVisible()
    await expect(inbox).toBeChecked()
    await expect(region.getByRole('listitem')).toHaveCount(3)
    await expect(category.getByText(/Choose an example item first/)).toBeVisible()
    await capture('inbox', 3)

    await page.keyboard.press('Tab')
    await expect(inbox).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(photo).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(photo).toHaveAttribute('aria-pressed', 'true')
    await expect(memories).not.toBeChecked()
    await page.keyboard.press('Tab')
    await expect(receipt).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(documentItem).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(memories).toBeFocused()
    await page.keyboard.press('Space')
    await expect(memories).toBeChecked()
    await expect(category.getByRole('heading', { name: 'Possible place: Memories' })).toBeVisible()
    await assertInboxUnchanged()
    await expect(region.getByRole('status')).toContainText(
      'Possible place for Weekend picnic.jpg: Memories',
    )
    await category.scrollIntoViewIfNeeded()
    await capture('photo', 3)

    await page.keyboard.press('Shift+Tab')
    await expect(documentItem).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(receipt).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(receipt).toHaveAttribute('aria-pressed', 'true')
    await expect(memories).not.toBeChecked()
    await expect(category.getByRole('heading', { name: 'Possible place: Memories' })).toHaveCount(0)
    await page.keyboard.press('Tab')
    await expect(documentItem).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(memories).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(purchases).toBeFocused()
    await page.keyboard.press('Space')
    await expect(purchases).toBeChecked()
    await expect(category.getByRole('heading', { name: 'Possible place: Purchases' })).toBeVisible()
    await assertInboxUnchanged()
    await category.scrollIntoViewIfNeeded()
    await capture('receipt', 3)

    await page.keyboard.press('Shift+Tab')
    await expect(documentItem).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(documentItem).toHaveAttribute('aria-pressed', 'true')
    await expect(purchases).not.toBeChecked()
    await page.keyboard.press('Tab')
    await expect(memories).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(purchases).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(documents).toBeFocused()
    await page.keyboard.press('Space')
    await expect(documents).toBeChecked()
    await expect(category.getByRole('heading', { name: 'Possible place: Documents' })).toBeVisible()
    await assertInboxUnchanged()
    await category.scrollIntoViewIfNeeded()
    await capture('document', 3)

    for (const target of [documentItem, receipt, photo, inbox]) {
      await page.keyboard.press('Shift+Tab')
      await expect(target).toBeFocused()
    }
    await page.keyboard.press('ArrowRight')
    await expect(empty).toBeFocused()
    await page.keyboard.press('Space')
    await expect(empty).toBeChecked()
    await expect(region.getByText('No example items waiting')).toBeVisible()
    await expect(
      region.getByText(/does not tell us whether there are any real files waiting/),
    ).toBeVisible()
    await expect(region.getByRole('list')).toHaveCount(0)
    await capture('empty', 0)
    await page.keyboard.press('ArrowLeft')
    await expect(inbox).toBeFocused()
    await page.keyboard.press('Space')
    await expect(region.getByRole('listitem')).toHaveCount(3)
    await expect(category.getByText(/Choose an example item first/)).toBeVisible()
    await expect(documents).toHaveCount(0)
    expect(unexpected).toEqual([])
  })
}
