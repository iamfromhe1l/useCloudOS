import { readFile, writeFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

async function assertRingClearance(meter: Locator, enlarged = false) {
  await expect(meter.locator('span')).toHaveCSS('font-size', enlarged ? '40px' : '20px')
  await meter.page().evaluate(() => document.fonts.ready)
  const bounds = await meter.evaluate((element) => {
    const label = element.querySelector('span')!
    const ring = element.querySelector('circle')!
    const range = document.createRange()
    range.selectNodeContents(label)
    const text = range.getBoundingClientRect()
    const matrix = ring.getScreenCTM()!
    const center = new DOMPoint(ring.cx.baseVal.value, ring.cy.baseVal.value).matrixTransform(
      matrix,
    )
    const innerRadius =
      (ring.r.baseVal.value - parseFloat(getComputedStyle(ring).strokeWidth) / 2) *
      Math.hypot(matrix.a, matrix.b)
    const distance = Math.max(
      ...[text.left, text.right].flatMap((x) =>
        [text.top, text.bottom].map((y) => Math.hypot(x - center.x, y - center.y)),
      ),
    )
    return {
      text: label.textContent,
      textWidth: text.width,
      textHeight: text.height,
      innerDiameter: innerRadius * 2,
      clearance: innerRadius - distance,
    }
  })
  expect(bounds.clearance, JSON.stringify(bounds)).toBeGreaterThan(1)
  return bounds
}

for (const theme of ['dark', 'light']) {
  test('populated Home with optional applications in ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    const applications = await Promise.all(
      ['files', 'backup', 'containers'].map(async (id) => {
        const manifest = parse(
          await readFile(
            new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
            'utf8',
          ),
        )
        return {
          manifest,
          status: 'running',
          trust: 'unsigned',
          grants: manifest.permissions,
          installedAt: '2026-10-14T00:00:00Z',
          updatedAt: '2026-10-14T00:00:00Z',
          digest: 'fixture-' + id,
        }
      }),
    )
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          applications,
          systemApplications: [
            {
              id: 'home',
              name: 'Home',
              route: '/',
              icon: 'home',
              colorRole: 'primary',
              desktop: false,
              dock: true,
            },
            {
              id: 'settings',
              name: 'Settings',
              route: '/settings',
              icon: 'settings',
              colorRole: 'secondary',
              desktop: true,
              dock: true,
            },
            {
              id: 'store',
              name: 'Store',
              route: '/store',
              icon: 'apps',
              colorRole: 'tertiary',
              desktop: true,
              dock: true,
            },
          ],
        },
      }),
    )
    await page.goto('/')
    const launchers = page.getByRole('navigation', { name: 'Desktop applications' })
    for (const name of ['Files', 'Backup', 'Containers', 'Store', 'Settings']) {
      await expect(launchers.getByRole('link', { name })).toBeVisible()
    }
    await assertShellGeometry(page)
    const violations = (await new AxeBuilder({ page }).analyze()).violations
    expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
    await page.screenshot({ path: info.outputPath('populated-home.png'), animations: 'disabled' })
    await expect(page.getByRole('meter', { name: 'Available data storage' })).toHaveAttribute(
      'aria-valuenow',
      '94',
    )
    await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
    await expect(page.getByText('Server responding', { exact: true })).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(page.locator(':focus-visible')).toBeVisible()
    if (info.project.name === 'compact') {
      const meter = page.getByRole('meter')
      const normal = await assertRingClearance(meter)
      await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
      await expect(page.getByRole('meter')).toBeVisible()
      await expect(page.getByRole('link', { name: 'Browse files' })).toBeVisible()
      const enlarged = await assertRingClearance(meter, true)
      const group = page.getByRole('group', { name: 'Quick actions' })
      await expect(group).toHaveCSS('border-top-width', '1px')
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      )
      expect(overflow).toBe(false)
      expect(
        (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
          ['serious', 'critical'].includes(v.impact ?? ''),
        ),
      ).toEqual([])
      await page.route('**/api/v1/storage/filesystems', (route) =>
        route.fulfill({
          json: {
            filesystems: [
              {
                mount_point: '/data',
                filesystem: 'ext4',
                total_bytes: 32 * 1024 ** 3,
                used_bytes: 0,
                available_bytes: 32 * 1024 ** 3,
                usage_percent: 0,
              },
            ],
          },
        }),
      )
      await page.reload()
      await expect(meter).toHaveAttribute('aria-valuenow', '100')
      const fullNormal = await assertRingClearance(meter)
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
      const fullEnlarged = await assertRingClearance(meter, true)
      await meter.scrollIntoViewIfNeeded()
      await page.screenshot({
        path: info.outputPath('meter-100-enlarged.png'),
        animations: 'disabled',
      })
      await writeFile(
        info.outputPath('ring-clearance.json'),
        JSON.stringify(
          {
            normal,
            enlarged,
            fullNormal,
            fullEnlarged,
          },
          null,
          2,
        ),
      )
    }
  })
}
