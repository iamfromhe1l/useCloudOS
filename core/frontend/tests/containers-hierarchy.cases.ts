import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, container, preparePage } from './helpers'

async function capture(page: Page, path: string) {
  await assertShellGeometry(page)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
  if (process.env.USECLOUD_CONTAINERS_HIERARCHY_EVIDENCE) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: resolve(process.env.USECLOUD_CONTAINERS_HIERARCHY_EVIDENCE, path + '.png'),
      animations: 'disabled',
    })
  }
}

export function registerContainersHierarchyTests() {
  for (const theme of ['light', 'dark']) {
    test('containers navigation friendly hierarchy ' + theme, async ({ page }, info) => {
      await preparePage(page, theme)
      let empty = false
      await page.route(/\/api\/apps\/containers\/containers$/, (route) =>
        route.fulfill({ json: { containers: empty ? [] : [container] } }),
      )
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const req = route.request()
        const url = new URL(req.url())
        if (req.method() === 'GET' && url.origin === 'http://127.0.0.1:5173')
          return route.fallback()
        unexpected.push(req.method() + ' ' + url.origin + url.pathname)
        return route.abort()
      })
      const prefix = info.project.name + '-' + theme
      await page.goto('/apps/containers')
      const row = page.locator('[data-container-id="container-123"]')
      const stop = row.getByRole('button', { name: 'Stop example-container' })
      const more = row.getByRole('button', { name: 'More actions for example-container' })
      const details = row.getByRole('link', { name: 'View details for example-container' })
      await expect(stop).toBeVisible()
      await stop.focus()
      await page.keyboard.press('Tab')
      await expect(more).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(details).toBeFocused()
      await page.keyboard.press('Enter')
      const overview = page.getByRole('region', { name: 'Container overview' })
      await expect(overview).toBeVisible()
      await expect(
        page.getByRole('heading', { name: 'example-container', exact: true }),
      ).toHaveCount(1)
      await expect(overview.getByText('running', { exact: true })).toHaveCount(0)
      const activity = overview.getByRole('heading', { name: 'Activity' })
      const technical = overview.getByText('Technical details', { exact: true })
      await expect(activity).toBeVisible()
      await expect(technical).toBeVisible()
      expect(
        await activity.evaluate(
          (element, target) =>
            Boolean(element.compareDocumentPosition(target!) & Node.DOCUMENT_POSITION_FOLLOWING),
          await technical.elementHandle(),
        ),
      ).toBe(true)
      await expect(page.getByRole('button', { name: 'Stop example-container' })).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'More actions for example-container' }),
      ).toBeVisible()
      await capture(page, prefix + '-details')
      await technical.click()
      await expect(overview.getByText('example/image:1.0', { exact: true })).toHaveCount(1)
      await expect(overview.getByText('Container ID', { exact: true })).toBeVisible()
      await expect(overview.getByText('container-123', { exact: true })).toBeVisible()
      await technical.evaluate((element) => element.scrollIntoView({ block: 'start' }))
      await capture(page, prefix + '-technical')

      const overviewTab = page.getByRole('tab', { name: 'Overview' })
      await overviewTab.focus()
      await page.keyboard.press('ArrowRight')
      await expect(page.getByRole('tab', { name: 'Stats' })).toBeFocused()
      await expect(page.getByRole('region', { name: 'Container stats' })).toBeVisible()
      await page.keyboard.press('ArrowRight')
      await expect(page.getByRole('tab', { name: 'Ports' })).toBeFocused()
      await expect(page.getByText('8088', { exact: true })).toBeVisible()
      await page.keyboard.press('ArrowRight')
      await expect(page.getByRole('tab', { name: 'Logs' })).toBeFocused()
      await expect(page.getByText(/ready to accept connections|listening on port 80/)).toBeVisible()
      await page.keyboard.press('Home')
      await expect(overviewTab).toBeFocused()
      await expect(overview).toBeVisible()
      await page.keyboard.press('End')
      await expect(page.getByRole('tab', { name: 'Logs' })).toBeFocused()
      await page.keyboard.press('ArrowLeft')
      await expect(page.getByRole('tab', { name: 'Ports' })).toBeFocused()
      const tabList = page.getByRole('tablist', { name: 'Container details' })
      await tabList.evaluate((el) => el.setAttribute('dir', 'rtl'))
      await overviewTab.focus()
      await page.keyboard.press('ArrowRight')
      await expect(page.getByRole('tab', { name: 'Logs' })).toBeFocused()
      await page.keyboard.press('ArrowLeft')
      await expect(overviewTab).toBeFocused()
      await tabList.evaluate((el) => el.removeAttribute('dir'))
      const back = page.getByRole('link', { name: 'Back to containers' })
      await back.focus()
      await page.keyboard.press('Enter')
      await expect(row).toBeFocused()

      const search = page.getByRole('textbox', { name: 'Search containers by name or image' })
      await search.fill('no-such-container')
      await expect(page.getByRole('heading', { name: 'No matches', exact: true })).toBeVisible()
      const reset = page.getByRole('button', { name: 'Reset all', exact: true })
      await reset.focus()
      const resetBox = await reset.boundingBox()
      const dock = page.locator('[data-dock]')
      const dockBox = (await dock.count()) ? await dock.boundingBox() : null
      expect(resetBox).not.toBeNull()
      await expect(reset).toBeInViewport()
      if (dockBox) expect(resetBox!.y + resetBox!.height).toBeLessThanOrEqual(dockBox.y)
      await capture(page, prefix + '-no-matches')
      await page.keyboard.press('Enter')
      await expect(search).toBeFocused()
      await expect(row).toBeVisible()
      empty = true
      await page.getByRole('button', { name: 'Refresh containers' }).click()
      await expect(page.getByRole('heading', { name: 'No containers found' })).toBeVisible()
      await capture(page, prefix + '-empty')
      expect(unexpected).toEqual([])
    })
    test('containers navigation long detail values ' + theme, async ({ page }, info) => {
      await preparePage(page, theme)
      const long = {
        ...container,
        name: 'family-media-server-' + 'a'.repeat(80),
        image: 'example/long-image-reference-' + 'b'.repeat(100) + ':1.0',
        id: 'c'.repeat(64),
      }
      await page.route(/\/api\/apps\/containers\/containers$/, (route) =>
        route.fulfill({ json: { containers: [long] } }),
      )
      await page.route('**/api/apps/containers/containers/' + long.id, (route) =>
        route.fulfill({
          json: { ...long, started_at: container.created_at, restart_count: 0, ports: [] },
        }),
      )
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const req = route.request()
        const url = new URL(req.url())
        if (req.method() === 'GET' && url.origin === 'http://127.0.0.1:5173')
          return route.fallback()
        unexpected.push(req.method() + ' ' + url.origin + url.pathname)
        return route.abort()
      })
      await page.goto('/apps/containers')
      const link = page.getByRole('link', { name: 'View details for ' + long.name })
      await link.focus()
      await page.keyboard.press('Enter')
      const name = page.getByRole('heading', { name: long.name, exact: true })
      await expect(name).toBeVisible()
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      const stop = page.getByRole('button', { name: 'Stop ' + long.name })
      await stop.focus()
      await expect(stop).toBeFocused()
      await capture(page, info.project.name + '-' + theme + '-long-header')
      const technical = page
        .getByRole('region', { name: 'Container overview' })
        .getByText('Technical details', { exact: true })
      await technical.click()
      await technical.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      for (const value of [long.image, long.id]) {
        const field = page
          .getByRole('region', { name: 'Container overview' })
          .getByText(value, { exact: true })
        await expect(field).toBeVisible()
        expect(await field.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      }
      await capture(page, info.project.name + '-' + theme + '-long-technical')
      expect(unexpected).toEqual([])
    })
  }
}
