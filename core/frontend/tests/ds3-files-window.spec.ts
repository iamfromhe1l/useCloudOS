import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, test } from '@playwright/test'

import { assertBodySurface } from './body-surface-fixture'
import { filesFixture } from './files-fixture'
import { assertHostedAppHeight, assertShellGeometry } from './helpers'

const filename = 'House insurance.pdf'
const entries = [
  ['Family', 'directory', 0],
  ['Home & bills', 'directory', 0],
  ['Photos', 'directory', 0],
  [filename, 'file', 2_400_000],
  ['Kitchen photo.jpg', 'file', 3_800_000],
  ['School calendar.csv', 'file', 14200],
  ['Warranty notes.txt', 'file', 3200],
  ['Weekend plans.txt', 'file', 4096],
].map(([name, kind, size]) => ({
  name,
  path: 'Documents/' + name,
  kind,
  size,
  modifiedAt: '2026-12-09T09:12:00Z',
}))

async function expectUnoccluded(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 })
  expect(
    await target.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const x = (box.left + box.right) / 2
      const y = (box.top + box.bottom) / 2
      const root = el.getRootNode() as ShadowRoot
      const hit = root.elementFromPoint(x, y)
      return document.elementFromPoint(x, y) === root.host && !!hit && el.contains(hit)
    }),
  ).toBe(true)
}

for (const theme of ['light', 'dark'] as const) {
  test('DS3 Files actual window ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await filesFixture(page, theme)
    const unexpected: string[] = []
    await page.route('**/api/apps/files/entries?*', (route) => {
      if (route.request().method() !== 'GET') {
        unexpected.push(route.request().method())
        return route.abort()
      }
      const path = new URL(route.request().url()).searchParams.get('path') ?? ''
      const visible =
        path === 'Documents'
          ? entries
          : path === ''
            ? [
                {
                  name: 'Documents',
                  path: 'Documents',
                  kind: 'directory',
                  size: 0,
                  modifiedAt: '2026-12-09T09:12:00Z',
                },
              ]
            : []
      return route.fulfill({
        json: { entries: visible, total: visible.length, offset: 0, limit: 100 },
      })
    })
    await page.route('**/api/apps/files/root', (route) =>
      route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          totalBytes: 64 * 1024 ** 3,
          availableBytes: 30 * 1024 ** 3,
          maxUploadBytes: 1024 ** 2,
        },
      }),
    )
    await page.route('**/api/apps/files/content?*', (route) => {
      unexpected.push('Unexpected content request')
      return route.abort()
    })
    const capture = async (state: string, modal = false) => {
      await page.evaluate(() => document.fonts.ready)
      if (modal) {
        // The actual modal intentionally hides the shell from the accessibility tree.
        const dialog = page.getByRole('dialog', { name: 'Entry details' })
        await expect(dialog).toBeInViewport({ ratio: 1 })
        await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 })
        await expect(page.getByRole('banner', { name: 'System bar' })).toHaveCount(0)
      } else await assertShellGeometry(page)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(
        violations.filter(({ impact }) => impact === 'serious' || impact === 'critical'),
      ).toEqual([])
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
    }
    await page.goto('/apps/files')
    const list = page.getByRole('list', { name: 'Files and folders' })
    await list.getByRole('button', { name: 'Documents', exact: true }).click()
    const row = list.getByRole('button', { name: filename, exact: true })
    await expect(row).toBeVisible()
    await assertHostedAppHeight(page, 'files')
    await expect(row.locator('[data-file-tone]')).toHaveAttribute('data-file-tone', 'secondary')
    const content = page.getByRole('region', { name: 'Files content' })
    await assertBodySurface(content)
    const layout = await content.evaluate((element) => {
      const grid = element.closest('[data-sidebars]')!
      const css = getComputedStyle(grid)
      return {
        gap: css.columnGap,
        inset: css.paddingLeft,
        bodyPadding: getComputedStyle(element).paddingLeft,
      }
    })
    const expanded = info.project.name === 'desktop'
    expect(layout).toEqual(
      expanded
        ? { gap: '16px', inset: '12px', bodyPadding: '16px' }
        : { gap: '12px', inset: '8px', bodyPadding: '12px' },
    )
    console.log('Files layout', JSON.stringify({ theme, project: info.project.name, ...layout }))
    await row.click()
    await capture('selected-list')
    const action = list.getByRole('button', { name: 'Actions for ' + filename })
    await action.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
    const detail =
      info.project.name === 'desktop'
        ? page.getByRole('complementary', { name: 'Entry details' })
        : page.getByRole('dialog', { name: 'Entry details' })
    const close = detail.getByRole('button', { name: 'Close' })
    await expect(close).toBeFocused()
    await expect(detail.getByText(filename, { exact: true })).toBeVisible()
    await expect(detail.getByText('Documents/' + filename, { exact: true })).toBeVisible()
    if (info.project.name === 'desktop') {
      await expect(page.getByRole('dialog', { name: 'Entry details' })).toHaveCount(0)
      const rail = page.getByRole('region', { name: 'Storage navigation' })
      await expect(rail).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      const meter = rail.getByRole('meter', { name: 'Available shared storage' })
      await expect(meter).toBeInViewport()
      await expect(rail.getByText('47% available', { exact: true })).toBeVisible()
      await expect(meter).toHaveAttribute('aria-valuenow', String(30 * 1024 ** 3))
      await expect(meter).toHaveAttribute('aria-valuemax', String(64 * 1024 ** 3))
      const fill = meter.locator('.uc-progress-fill')
      const ratio = await meter.evaluate(
        (el) =>
          el.querySelector('.uc-progress-fill')!.getBoundingClientRect().width / el.clientWidth,
      )
      expect(ratio).toBeCloseTo(30 / 64, 2)
      console.log('Files available meter', JSON.stringify({ theme, ratio, expected: 30 / 64 }))
      await page.emulateMedia({ forcedColors: 'active' })
      const forced = await fill.evaluate((el) => {
        const probe = document.createElement('span')
        probe.style.forcedColorAdjust = 'none'
        probe.style.backgroundColor = 'Highlight'
        el.parentElement!.append(probe)
        try {
          return {
            actual: getComputedStyle(el).backgroundColor,
            expected: getComputedStyle(probe).backgroundColor,
          }
        } finally {
          probe.remove()
        }
      })
      expect(forced.actual).toBe(forced.expected)
      await page.screenshot({
        path: info.outputPath('available-meter-forced.png'),
        animations: 'disabled',
      })
      await page.emulateMedia({ forcedColors: 'none' })
      const railBox = await rail.boundingBox()
      const meterBox = await meter.boundingBox()
      expect(meterBox!.y).toBeGreaterThan(railBox!.y + railBox!.height * 0.65)
      const listBox = await list.boundingBox()
      const panelBox = await detail.boundingBox()
      const metadata = page.getByRole('region', { name: 'File metadata' })
      const metadataRegion = await metadata.boundingBox()
      const metrics = await metadata.evaluate((element) => {
        const css = getComputedStyle(element)
        const pane = element.querySelector('[data-entry-details]')!
        const child = getComputedStyle(pane)
        return {
          padding: parseFloat(css.paddingTop) + parseFloat(css.paddingBottom),
          paddingInline: parseFloat(css.paddingLeft),
          childPadding: parseFloat(child.paddingTop),
          childBorder: parseFloat(child.borderTopWidth),
          childBackground: child.backgroundColor,
          background: css.backgroundColor,
          radius: css.borderTopLeftRadius,
        }
      })
      expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(panelBox!.x)
      expect(panelBox!.height).toBeGreaterThanOrEqual(metadataRegion!.height - metrics.padding - 1)
      const footer = await content.locator('..').locator('footer').boundingBox()
      expect(metadataRegion!.y + metadataRegion!.height).toBeGreaterThanOrEqual(
        footer!.y + footer!.height,
      )
      expect(metrics.paddingInline).toBe(16)
      const columns = await metadata.evaluate((el) =>
        getComputedStyle(el.closest('[data-sidebars]')!)
          .gridTemplateColumns.split(' ')
          .map(parseFloat),
      )
      const columnTotal = columns.reduce((sum, value) => sum + value, 0)
      expect(columns[0]! / columnTotal).toBeCloseTo(0.18, 2)
      expect(columns[2]! / columnTotal).toBeCloseTo(0.24, 2)
      console.log('Files profile', JSON.stringify({ columns }))
      expect(metrics.childPadding).toBe(0)
      expect(metrics.childBorder).toBe(0)
      expect(metrics.childBackground).toBe('rgba(0, 0, 0, 0)')
      expect(metrics.background).not.toBe('rgba(0, 0, 0, 0)')
      expect(metrics.radius).toBe('20px')
      console.log(
        'Files supporting pane',
        JSON.stringify({
          width: metadataRegion!.width,
          height: metadataRegion!.height,
          contentHeight: panelBox!.height,
          ...metrics,
        }),
      )
    }
    if (info.project.name === 'compact') {
      await expectUnoccluded(detail.getByRole('heading', { name: 'Entry details' }))
      await expectUnoccluded(close)
    }
    await capture('entry-details', info.project.name === 'compact')
    await page.keyboard.press('Escape')
    await expect(action).toBeFocused()
    await assertShellGeometry(page)
    if (info.project.name === 'compact') {
      await page.addStyleTag({ content: 'html {font-size:200% !important}' })
      await action.scrollIntoViewIfNeeded()
      await expect(action).toBeInViewport({ ratio: 1 })
      await action.focus()
      await page.keyboard.press('Enter')
      const menuDetails = page.getByRole('menuitem', { name: 'Details', exact: true })
      await menuDetails.scrollIntoViewIfNeeded()
      await expect(menuDetails).toBeInViewport({ ratio: 0.99 })
      await menuDetails.focus()
      await page.keyboard.press('Enter')
      await expectUnoccluded(detail.getByRole('heading', { name: 'Entry details' }))
      await expectUnoccluded(close)
      await capture('entry-details-200', true)
      await close.click()
      await expect(detail).toHaveCount(0)
    }
    expect(unexpected).toEqual([])
  })
}
