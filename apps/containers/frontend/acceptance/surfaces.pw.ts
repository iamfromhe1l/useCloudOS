import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertBodySurface } from '../../../../core/frontend/tests/body-surface-fixture'
import { container, preparePage } from '../../../../core/frontend/tests/helpers'
import { assertOpaqueLegacySurface } from '../../../../core/frontend/tests/legacy-glass-fixture'
import { checkDensity, checkFilters, checkWidths } from './inventory'
import * as lifecycle from './lifecycle'
import { manifest } from './manifest-fixture'

for (const theme of ['light', 'dark']) {
  test('container workspace in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const services = [
      container,
      ...['family-media', 'file-index', 'photo-worker', 'cache', 'archive'].map((name, index) => ({
        ...container,
        id: name,
        name,
        image: name + ':1.0',
        state: index % 2 ? 'exited' : 'running',
        status: index % 2 ? 'Exited' : 'Up 2 hours',
      })),
    ]
    await page.route('**/api/apps/containers/containers', (route) =>
      route.fulfill({ json: { containers: services } }),
    )
    await page.route('**/api/apps/containers/containers/family-media', (route) =>
      route.fulfill({
        json: { ...services[1], started_at: container.created_at, restart_count: 1, ports: [] },
      }),
    )
    await page.route('**/api/apps/containers/containers/family-media/stats', (route) =>
      route.fulfill({
        json: {
          cpu_percent: 91.25,
          memory: {
            used_bytes: 987654321098765,
            limit_bytes: 999999999999999,
            usage_percent: 98.8,
          },
          network: { rx_bytes: 987654321098765, tx_bytes: 987654321098765 },
          block_io: { read_bytes: 987654321098765, write_bytes: 987654321098765 },
        },
      }),
    )
    const capture = lifecycle.createCapture(page, info.project.name, theme)
    await page.goto('/apps/containers')
    await expect(page.getByRole('region', { name: 'Container states' })).toContainText('4 Running')
    await checkDensity(page, info.project.name === 'compact')
    await capture('inventory')
    await page.getByRole('link', { name: 'View details for example-container' }).click()
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    await page.getByText('Technical details', { exact: true }).click()
    await expect(page.getByText('container-123', { exact: true })).toBeVisible()
    const inventory = page.getByRole('navigation', { name: 'Container inventory' })
    await assertBodySurface(page.getByRole('region', { name: 'Container content' }))
    if (info.project.name === 'desktop') {
      await checkFilters(page, inventory)
      const sidebarSearch = inventory.getByRole('textbox', {
        name: 'Search containers by name or image',
      })
      await sidebarSearch.fill('family')
      await expect(inventory.getByRole('link')).toHaveCount(1)
      await expect(
        page.getByRole('heading', { name: 'example-container', exact: true }),
      ).toBeVisible()
      await inventory.getByRole('button', { name: 'Reset all' }).click()
      await expect(sidebarSearch).toBeFocused()
      const sidebarRegion = page.getByRole('region', { name: 'Container navigation' })
      const controls = page.getByRole('region', { name: 'Container destinations' })
      await expect(controls).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(controls.getByText('6 containers', { exact: true })).toBeInViewport()
      await expect(sidebarRegion).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(page.getByRole('progressbar', { name: 'CPU' })).toHaveAttribute(
        'aria-valuenow',
        '3.2',
      )
      await assertOpaqueLegacySurface(page.locator(manifest.frontend.element), [
        '.uc-metric-compact',
      ])
      const geometry = await controls.evaluate((rail) => {
        const grid = rail.closest('[data-profile]')!
        const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').map(parseFloat)
        const total = columns.reduce((sum, column) => sum + column, 0)
        return { columns, proportions: columns.map((column) => column / total) }
      })
      expect(geometry.columns).toHaveLength(3)
      expect(geometry.proportions[0]).toBeCloseTo(0.15, 2)
      expect(geometry.proportions[1]).toBeCloseTo(0.38, 2)
      expect(geometry.proportions[2]).toBeCloseTo(0.47, 2)
      console.log('Containers split', JSON.stringify(geometry))
      expect(await controls.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      expect(await sidebarRegion.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      expect(await inventory.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      await expect(inventory.getByRole('link')).toHaveCount(6)
      await expect(page.getByRole('region', { name: 'Container stats' })).toBeVisible()
    } else await expect(inventory).toHaveCount(0)
    expect(
      (
        await new AxeBuilder({ page }).include(manifest.frontend.element).analyze()
      ).violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
    ).toEqual([])
    await capture('details')
    await lifecycle.cancelStop(page, capture)
    if (info.project.name === 'desktop') {
      const neighbor = inventory.getByRole('link', { name: /family-media/ })
      for (let i = 0; i < 30 && !(await neighbor.evaluate((el) => el.matches(':focus'))); i++) {
        await page.keyboard.press('Tab')
      }
      await expect(neighbor).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(neighbor).toBeFocused()
      const workspace = page.locator('[data-split]').locator('..')
      const controls = page.getByRole('region', { name: 'Container destinations' })
      await checkWidths(workspace, controls, neighbor)
      // Constrain the actual workspace; host gutters vary with scrollbars and shell breakpoints.
      await workspace.evaluate((el) => {
        ;(el as HTMLElement).style.maxWidth = '877px'
      })
      await expect(inventory).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Back to containers' })).toBeFocused()
      await workspace.evaluate((el) => {
        ;(el as HTMLElement).style.maxWidth = '883px'
      })
      await expect(inventory).toBeVisible()
      const navigationRegion = page.getByRole('region', { name: 'Container navigation' })
      await navigationRegion.focus()
      await expect(navigationRegion).toBeFocused()
      await workspace.evaluate((el) => {
        ;(el as HTMLElement).style.maxWidth = '877px'
      })
      await expect(navigationRegion).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Back to containers' })).toBeFocused()
      await workspace.evaluate((el) => {
        ;(el as HTMLElement).style.maxWidth = '883px'
      })
      await expect(inventory).toBeVisible()
      await controls.focus()
      await expect(controls).toBeFocused()
      await workspace.evaluate((el) => {
        ;(el as HTMLElement).style.maxWidth = '877px'
      })
      await expect(controls).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Back to containers' })).toBeFocused()
      await workspace.evaluate((el) => {
        ;(el as HTMLElement).style.maxWidth = '883px'
      })
      await expect(inventory).toBeVisible()
      await page.getByRole('tab', { name: 'Stats' }).click()
      await page.addStyleTag({ content: 'html {font-size:200%}' })
      await expect(inventory).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Stop/ })).toBeVisible()
      const stats = page.getByRole('region', { name: 'Container stats' })
      await expect(stats).toBeVisible()
      expect(await stats.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      await stats.getByText('CPU', { exact: true }).scrollIntoViewIfNeeded()
      await capture('stats-reflow-normal')
      await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
      await stats.getByText('CPU', { exact: true }).scrollIntoViewIfNeeded()
      await capture('stats-reflow-forced')
      await page.emulateMedia({ forcedColors: 'none' })
      await page.addStyleTag({ content: 'html {font-size:100%}' })
      await workspace.evaluate((el) => {
        ;(el as HTMLElement).style.removeProperty('max-width')
      })
      await expect(page).toHaveURL(/family-media$/)
      await page.goBack()
      await expect(inventory.locator('a[aria-current=page]')).toContainText('example-container')
      await page.goForward()
      await expect(inventory.locator('a[aria-current=page]')).toContainText('family-media')
      await page.goBack()
      await expect(
        page.getByRole('heading', { name: 'example-container', exact: true }),
      ).toBeVisible()
    }
    await page.getByRole('tab', { name: 'Overview' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: 'Stats' })).toBeFocused()
    await expect(page.getByRole('region', { name: 'Container stats' })).toBeVisible()
    await capture('stats')
    await lifecycle.checkStatsRecovery(page, capture)
    await page.getByRole('tab', { name: 'Stats' }).press('End')
    await expect(page.getByRole('region', { name: 'Container logs' })).toBeVisible()
    await lifecycle.checkLogRecovery(page, capture)
    await lifecycle.confirmStop(page, capture)
    await page.getByRole('link', { name: 'Back to containers' }).click()
    await expect(page.getByRole('region', { name: 'Container states' })).toBeVisible()
    await expect(page.getByText('Last request accepted: stop.')).toBeVisible()
    const search = page.getByRole('textbox', { name: 'Search containers by name or image' })
    await search.fill('missing')
    await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible()
    await capture('no-matches')
    await page.getByRole('button', { name: 'Reset all' }).click()
    await expect(search).toBeFocused()
    await expect(page.getByRole('heading', { name: 'example-container' })).toBeVisible()
  })
}

for (const theme of ['light', 'dark']) {
  test('container summary reflows at compact text sizes in ' + theme, async ({ page }, info) => {
    test.skip(info.project.name !== 'compact')
    await preparePage(page, theme)
    await page.goto('/apps/containers')
    const summary = page.getByRole('region', { name: 'Container states' })
    await expect(summary).toBeVisible()
    for (const scale of ['100%', '200%']) {
      await page.addStyleTag({ content: 'html { font-size: ' + scale + ' }' })
      if (scale === '200%') {
        await expect
          .poll(() =>
            summary
              .locator(':scope > div')
              .evaluateAll(
                (cards) => new Set(cards.map((card) => card.getBoundingClientRect().top)).size,
              ),
          )
          .toBe(3)
      }
      await expect(summary).toContainText('1 Running')
      await expect(summary).toContainText('0 Stopped')
      await expect(summary).toContainText('0 Other')
      const rows = await summary.locator(':scope > div').evaluateAll((cards) =>
        cards.map((card) => {
          const label = card.lastChild!
          const range = document.createRange()
          range.selectNodeContents(label)
          const boxes = Array.from(range.getClientRects()).filter((box) => box.width > 0)
          const rect = card.getBoundingClientRect()
          return {
            lineCount: boxes.length,
            withinCard: boxes.every(
              (box) => box.left >= rect.left - 1 && box.right <= rect.right + 1,
            ),
            top: rect.top,
          }
        }),
      )
      expect(rows).toHaveLength(3)
      expect(rows.every((row) => row.lineCount === 1 && row.withinCard)).toBe(true)
      if (scale === '200%') {
        expect(new Set(rows.map((row) => row.top)).size).toBe(3)
        for (const card of await summary.locator(':scope > div').all()) {
          await card.scrollIntoViewIfNeeded()
          await expect(card).toBeInViewport({ ratio: 0.99 })
        }
      }
      await page.screenshot({
        path: info.outputPath('summary-' + scale.replace('%', '') + '.png'),
        animations: 'disabled',
      })
    }
  })
}
