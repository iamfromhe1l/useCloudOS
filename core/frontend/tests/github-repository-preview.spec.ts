import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test('Offline GitHub repository preview in ' + theme, async ({ page }, info) => {
    test.skip(
      !process.env.USECLOUD_RECIPE_STORYBOOK || !['desktop', 'compact'].includes(info.project.name),
    )
    const unexpected: string[] = []
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin === 'http://127.0.0.1:6006' && !url.pathname.startsWith('/api/'))
        return route.continue()
      unexpected.push(url.origin + url.pathname)
      return route.abort()
    })
    await page.goto(
      '/iframe.html?id=catalog-github-repository-preview--offline&globals=theme:' +
        theme +
        ';a11y.manual:true&viewMode=story',
    )
    const region = page.getByRole('region', { name: 'GitHub repository preview' })
    const input = region.getByRole('textbox', { name: 'Repository link' })
    const preview = region.getByRole('button', { name: 'Preview' })
    async function check(state: string) {
      const { violations } = await new AxeBuilder({ page })
        .include('section[aria-label="GitHub repository preview"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
      ).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      expect(unexpected).toEqual([])
      await expect(region.getByRole('link')).toHaveCount(0)
      if (process.env.USECLOUD_GITHUB_PREVIEW_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_GITHUB_PREVIEW_EVIDENCE,
            state + '-' + info.project.name + '-' + theme + '.png',
          ),
          fullPage: true,
          animations: 'disabled',
        })
      }
    }
    await expect(region.getByText('No repository preview')).toBeVisible()
    await expect(preview).toBeDisabled()
    await check('empty')
    await input.fill('https://github.com/Example-Owner/Example-Library/')
    await input.press('Enter')
    await expect(region.getByRole('heading', { name: 'Example Library' })).toBeVisible()
    await expect(region.getByText('github.com/example-owner/example-library')).toBeVisible()
    await expect(region.getByText('example-library · 1.2.0')).toBeVisible()
    await expect(region.getByText('reader', { exact: true })).toBeVisible()
    await expect(region.getByText('catalog', { exact: true })).toBeVisible()
    await check('ready')
    await input.fill('example-owner/example-notes')
    await expect(region.getByRole('heading', { name: 'Example Library' })).toHaveCount(0)
    await preview.click()
    await expect(region.getByRole('heading', { name: 'Example Notes' })).toBeVisible()
    await expect(region.getByText('Description not supplied')).toBeVisible()
    await expect(region.getByText('None declared')).toBeVisible()
    await expect(region.getByText('Not supplied', { exact: true })).toHaveCount(2)
    await check('partial')
    await input.fill('example-owner/another-project')
    await input.press('Enter')
    await expect(region.getByText('Local metadata unavailable')).toBeVisible()
    await check('unavailable')
    const longRepository = 'a'.repeat(39) + '/' + 'b'.repeat(100)
    await input.fill(longRepository)
    await input.press('Enter')
    const longMessage = region.getByText(
      'No supplied metadata matches ' +
        longRepository +
        '. This does not establish whether the repository exists.',
    )
    await expect(longMessage).toBeVisible()
    expect(
      await longMessage.evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBe(true)
    await check('unavailable-long')
    await input.fill('example-owner')
    await input.press('Enter')
    await expect(region.getByRole('alert')).toContainText('Invalid repository reference')
    await check('invalid')
    await region.getByRole('button', { name: 'Clear' }).click()
    await expect(input).toHaveValue('')
    await expect(input).toBeFocused()
    await expect(region.getByText('No repository preview')).toBeVisible()
    await expect(preview).toBeDisabled()
    expect(unexpected).toEqual([])
  })
}
