import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test('Household helper local cards ' + theme, async ({ page }, info) => {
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
      '/iframe.html?id=prototype-household-helper--preview&globals=theme:' +
        theme +
        ';a11y.manual:true&viewMode=story',
    )
    const region = page.getByRole('region', { name: 'Household helper preview' })
    const input = region.getByRole('textbox', { name: 'Search example cards' })
    const status = region.getByRole('status')
    const capture = async (state: string) => {
      expect(
        (
          await new AxeBuilder({ page })
            .include('section[aria-label="Household helper preview"]')
            .analyze()
        ).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')),
      ).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      if (process.env.USECLOUD_HELPER_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_HELPER_EVIDENCE,
            info.project.name + '-' + theme + '-' + state + '.png',
          ),
          animations: 'disabled',
          fullPage: true,
        })
      }
    }
    await expect(region.getByText(/Synthetic demo only/)).toBeVisible()
    await expect(region.getByRole('button', { name: 'How much free space?' })).toHaveAttribute(
      'lang',
      'en',
    )
    await expect(region.getByRole('button', { name: 'Когда последний бэкап?' })).toHaveAttribute(
      'lang',
      'ru',
    )
    await expect(region.getByRole('button', { name: 'Статус приложений' })).toHaveAttribute(
      'lang',
      'ru',
    )
    await expect(status).toHaveText('Choose an example or enter a search.')
    await capture('initial')
    await input.fill('Сколько места на диске?')
    await input.press('Enter')
    await expect(region.getByRole('group', { name: 'Data space' })).toContainText('30 GB available')
    await expect(input).toBeFocused()
    await capture('storage')
    const backup = region.getByRole('button', { name: 'Когда последний бэкап?' })
    await backup.focus()
    await page.keyboard.press('Enter')
    await expect(region.getByRole('group', { name: 'Last Backup' })).toContainText(
      'A restore has not been tested.',
    )
    await expect(backup).toBeFocused()
    await capture('backup')
    await region.getByRole('button', { name: 'Статус приложений' }).click()
    await expect(region.getByRole('group', { name: 'Application status' })).toContainText(
      'Backup status is unknown',
    )
    await capture('apps')
    await input.fill('free space and app status')
    await expect(status).toHaveText('Choose an example or enter a search.')
    await expect(region.getByRole('group')).toHaveCount(0)
    await input.press('Enter')
    await expect(status).toHaveText('2 matching example cards')
    await expect(region.getByRole('group')).toHaveCount(2)
    await capture('multiple')
    await input.fill('unrelated question')
    await input.press('Enter')
    await expect(status).toContainText('No matching example card')
    await expect(region.getByRole('group')).toHaveCount(0)
    await capture('no-match')
    await region.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(input).toHaveValue('')
    await expect(status).toHaveText('Choose an example or enter a search.')
    expect(unexpected).toEqual([])
  })
}
