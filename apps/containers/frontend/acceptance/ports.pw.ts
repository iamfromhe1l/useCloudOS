import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { ApplicationElement } from '@usecloud/app-sdk'

import { assertShellGeometry, preparePage } from '../../../../core/frontend/tests/helpers'
import { manifest } from './manifest-fixture'

const yaml = `services:
  gallery:
    image: example/gallery:1
    ports: ["8088:53/udp", "8088:9000", "9001:80"]`

for (const theme of ['light', 'dark'] as const) {
  test(
    'compares only recent opened details without sending the draft in ' + theme,
    async ({ page }, info) => {
      await preparePage(page, theme)
      await page.goto('/apps/containers')
      await page.getByRole('link', { name: 'View details for example-container' }).press('Enter')
      await page.getByRole('tab', { name: 'Ports' }).click()
      await expect(page.getByText('8088', { exact: true })).toBeVisible()
      await page.getByRole('link', { name: 'Back to containers' }).press('Enter')
      await expect(page.getByRole('region', { name: 'Container states' })).toBeVisible()
      const entry = page.getByRole('link', { name: 'Compose preview' })
      await expect(entry).toBeVisible()
      const requests: string[] = []
      page.on('request', (request) => {
        const url = new URL(request.url())
        if (url.pathname.startsWith('/api/apps/containers/') || request.method() !== 'GET')
          requests.push(request.method() + ' ' + url.pathname)
      })
      await entry.press('Enter')
      const source = page.getByRole('textbox', { name: 'Compose YAML' })
      await source.fill(yaml)
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: 'Choose file' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: 'Preview', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'Compose preview' })).toBeFocused()
      const panel = page.getByRole('region', { name: 'Published port comparison' })
      const rows = panel.getByRole('listitem')
      await expect(rows).toHaveText([
        /Possible conflict with example-container.*8088\/tcp.*gallery/,
        /No match in checked details.*8088\/udp.*gallery/,
        /No match in checked details.*9001\/tcp.*gallery/,
      ])
      await assertShellGeometry(page)
      await panel.scrollIntoViewIfNeeded()
      await expect(panel).toBeInViewport()
      const evidence = process.env.USECLOUD_PORT_EVIDENCE
      if (evidence)
        await page.screenshot({
          path: evidence + '/' + info.project.name + '-' + theme + '.png',
          animations: 'disabled',
        })
      // 390px at 200% browser zoom. No overflow alone misses one-letter columns.
      const viewport = page.viewportSize()
      if (viewport && info.project.name === 'compact') {
        await page.setViewportSize({ width: 195, height: 422 })
        await expect(panel).toBeVisible()
        await assertShellGeometry(page)
        const first = rows.first()
        for (const label of ['Possible', '8088/tcp']) {
          expect(
            await first.evaluate((row, text) => {
              const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
              while (walker.nextNode()) {
                const node = walker.currentNode
                const start = node.textContent?.indexOf(text) ?? -1
                if (start < 0) continue
                const range = document.createRange()
                range.setStart(node, start)
                range.setEnd(node, start + text.length)
                return range.getClientRects().length
              }
              return 0
            }, label),
          ).toBe(1)
        }
        await page.setViewportSize(viewport)
      }
      const enlarged = await page.addStyleTag({ content: 'html {font-size:200%}' })
      expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await enlarged.evaluate((node) => (node as HTMLElement).remove())
      const { violations } = await new AxeBuilder({ page })
        .include('[data-app-window]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(violations).toEqual([])
      if (theme === 'light') {
        await page.locator(manifest.frontend.element).evaluate((node) => {
          const app = node as ApplicationElement
          app.host = {
            ...app.host,
            permissions: app.host.permissions.filter((value) => value !== 'docker.read'),
          }
        })
        await expect(panel).toContainText('without container read access')
        await page.locator(manifest.frontend.element).evaluate((node) => {
          const app = node as ApplicationElement
          app.host = { ...app.host, permissions: [...app.host.permissions, 'docker.read'] }
        })
        await expect(panel).toContainText('Inventory unavailable.')
        await expect(rows).toHaveCount(0)
        if (evidence)
          await page.screenshot({ path: evidence + '/' + info.project.name + '-regrant.png' })
      } else {
        await page.clock.setFixedTime(new Date('2026-10-14T20:43:06Z'))
        await page.evaluate(() =>
          document.dispatchEvent(new Event('visibilitychange', { bubbles: true })),
        )
        await expect(panel).toContainText('out of date')
      }
      await expect(panel).not.toContainText('example-container')
      await source.fill('services: {web: {image: "example/web:2", ports: [80]}}')
      await expect(panel).toHaveCount(0)
      await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
      await expect(panel).toContainText('No fixed published ports')
      await page.getByRole('button', { name: 'Clear', exact: true }).press('Enter')
      await expect(panel).toHaveCount(0)
      expect(requests).toEqual([])
    },
  )
}

for (const theme of ['dark', 'light'] as const) {
  test('published ports focus stays inside the app in ' + theme, async ({ page }, info) => {
    const narrow = info.project.name === 'compact'
    await page.setViewportSize(narrow ? { width: 160, height: 360 } : { width: 768, height: 560 })
    await preparePage(page, theme)
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/apps/containers/containers/container-123', async (route) => {
      await pending
      await route.fallback()
    })
    await page.goto('/apps/containers')
    const focusInside = async (name: string) => {
      const button = page.getByRole('button', { name, exact: true })
      await expect(button).toBeFocused()
      await expect
        .poll(() =>
          button.evaluate((el) => {
            const r = el.getBoundingClientRect()
            const host = (el.getRootNode() as ShadowRoot).host.getBoundingClientRect()
            const dock = document.querySelector('[data-dock]')?.getBoundingClientRect()
            const bar = document.querySelector('[aria-label="System bar"]')?.getBoundingClientRect()
            return (
              r.top >= Math.max(host.top, bar?.bottom ?? 0) &&
              r.bottom <= Math.min(host.bottom, dock?.height ? dock.top : innerHeight) &&
              r.left >= host.left &&
              r.right <= host.right
            )
          }),
        )
        .toBe(true)
    }
    await page.getByRole('button', { name: 'Ports', exact: true }).press('Enter')
    const box = page.getByRole('checkbox', { name: /example-container/ })
    await page.keyboard.press('Tab')
    await expect(box).toBeFocused()
    await page.keyboard.press('Space')
    await page.keyboard.press('Shift+Tab')
    try {
      await focusInside('Review ports')
      await page.keyboard.press('Enter')
      await focusInside('Cancel review')
    } finally {
      release()
    }
    await focusInside('Change selection')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('textbox', { name: 'Find host or internal port' })).toBeFocused()
    await page.keyboard.press('Tab')
    await focusInside('Close')
    if (theme === 'light') {
      await page.locator(manifest.frontend.element).evaluate((node) => {
        const app = node as ApplicationElement
        app.host = {
          ...app.host,
          permissions: app.host.permissions.filter((value) => value !== 'docker.read'),
        }
      })
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Refresh containers' })).toBeFocused()
      return
    }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Ports', exact: true })).toBeFocused()
  })
}
