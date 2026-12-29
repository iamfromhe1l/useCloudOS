import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertBodySurface } from '../../../../core/frontend/tests/body-surface-fixture'
import { assertHostedAppHeight, preparePage } from '../../../../core/frontend/tests/helpers'
import { assertOpaqueLegacySurface } from '../../../../core/frontend/tests/legacy-glass-fixture'

// Actual Backup entry rendered through Core, all data deliberately synthetic.
const manifest = parse(
  await readFile(new URL('../../manifest/manifest.yaml', import.meta.url), 'utf8'),
)
const plan = {
  id: 'family',
  name: 'Family documents',
  source: 'Documents/Family.pdf',
  sourceKind: 'file',
}
const snapshot = 'fixture-confirmed-copy'
const time = '2026-12-11T09:12:00Z'
const previous = '2026-12-10T09:12:00Z'
const scheduledFailure = 'Scheduled attempt fixture failed.'
const jobs = [
  { kind: 'backup', status: 'succeeded', snapshot, time },
  {
    kind: 'backup',
    status: 'failed',
    scheduled: true,
    time: '2026-12-10T15:00:00Z',
    error: scheduledFailure,
  },
  { kind: 'backup', status: 'succeeded', snapshot: 'fixture-older-copy', time: previous },
]
for (const theme of ['dark', 'light']) {
  test('refined overview and safe navigation in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const unexpected: string[] = []
    let stale = false
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          systemApplications: [],
          applications: [
            {
              manifest,
              status: 'running',
              trust: 'unsigned',
              grants: manifest.permissions,
              installedAt: time,
              updatedAt: time,
              digest: 'fixture',
            },
          ],
        },
      }),
    )
    await page.route('**/app-assets/backup/0.16.0/frontend/**', (route) => {
      const name = new URL(route.request().url()).pathname.split('/').pop()!
      return route.fulfill({ path: new URL('../dist/' + name, import.meta.url).pathname })
    })
    await page.route('**/api/apps/backup/**', (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() !== 'GET' || !url.pathname.endsWith('/state')) {
        unexpected.push(route.request().method() + ' ' + url.pathname)
        return route.abort()
      }
      if (url.searchParams.has('plans'))
        return route.fulfill({ json: { plans: [plan], mediaConfigured: true } })
      if (stale) return route.fulfill({ status: 503, body: 'Unavailable' })
      return route.fulfill({
        json: {
          ...plan,
          destination: 'media',
          jobs,
          schedule: { cadence: 'weekly', next: time },
          latestOperation: { kind: 'backup', status: 'succeeded' },
          trials: [],
        },
      })
    })
    await page.goto('/apps/backup')
    await expect(page.getByRole('heading', { name: 'Restore point available' })).toBeVisible()
    await assertHostedAppHeight(page, 'backup')
    await expect(page.getByLabel('Backup plan')).toHaveValue('family')
    const backup = page.getByRole('button', { name: 'Back up now', exact: true })
    await expect(backup).toBeEnabled()
    await expect(backup).toBeInViewport({ ratio: 1 })
    await expect(page.getByText('Last confirmed backup', { exact: true })).toBeVisible()
    await expect(page.getByText('Tested restore', { exact: true })).toBeVisible()
    await expect(page.getByText('Not verified yet', { exact: true })).toBeVisible()
    await expect(page.locator(`time[datetime="2026-12-11T09:12:00.000Z"]`)).toHaveCount(1)
    const recent = page.getByRole('region', { name: 'Recent activity' })
    const olderCopy = recent.locator(`time[datetime="2026-12-10T09:12:00.000Z"]`)
    await expect(olderCopy).toBeVisible()
    if (info.project.name === 'desktop') {
      await expect(recent).toBeInViewport({ ratio: 1 })
      await expect(olderCopy).toBeInViewport({ ratio: 1 })
    }
    await expect(page.getByText(scheduledFailure)).toHaveCount(0)
    const violations = (
      await new AxeBuilder({ page })
        .include(manifest.frontend.element)
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations
    expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''))).toEqual([])
    expect(
      await page.locator(manifest.frontend.element).evaluate((host) => {
        const nav = host.shadowRoot!.querySelector('nav[aria-label="Backup sections"]')!
        return nav.scrollWidth <= nav.clientWidth + 1
      }),
    ).toBe(true)
    const rail = page.getByRole('region', { name: 'Backup navigation' })
    await assertBodySurface(page.getByRole('region', { name: 'Backup content' }))
    await expect(rail).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    if (info.project.name === 'desktop') {
      // A filled SelectField paints its label, not the nested native input.
      const host = page.locator(manifest.frontend.element)
      await assertOpaqueLegacySurface(host, ['label:has(> select[data-field="filled"])'])
      const hero = host.locator('[data-shape=hero]')
      const colors = await hero.evaluate((element) => {
        const probe = document.createElement('span')
        probe.style.backgroundColor = 'var(--uc-secondary-container)'
        probe.style.color = 'var(--uc-on-secondary-container)'
        element.append(probe)
        try {
          const { backgroundColor, color } = getComputedStyle(probe)
          return { backgroundColor, color }
        } finally {
          probe.remove()
        }
      })
      expect(colors.backgroundColor).toMatch(/^rgb\(/)
      expect(colors.color).not.toBe(colors.backgroundColor)
      await expect(hero).toHaveCSS('background-color', colors.backgroundColor)
      await expect(hero).toHaveCSS('color', colors.color)
      await expect(hero).toHaveCSS('backdrop-filter', 'none')
      const context = rail.getByLabel('Plan context')
      await expect(context).toContainText(plan.source)
      const railBox = await rail.boundingBox()
      const contextBox = await context.boundingBox()
      expect(contextBox!.y).toBeGreaterThan(railBox!.y + railBox!.height * 0.65)
    }
    const overviewFits = async () => {
      const overview = rail.getByRole('button', { name: 'Overview', exact: true })
      expect(
        await overview.evaluate((element) => {
          const text = Array.from(element.childNodes).find((n) => n.nodeType === Node.TEXT_NODE)!
          const range = document.createRange()
          range.selectNodeContents(text)
          const fragments = Array.from(range.getClientRects()).filter((r) => r.width > 0)
          return fragments.length === 1 && fragments[0]!.width <= element.clientWidth
        }),
      ).toBe(true)
    }
    await overviewFits()
    await page.evaluate(() => document.fonts.ready)
    const dir = process.env.BACKUP_BROWSER_EVIDENCE
    if (dir) await page.screenshot({ path: join(dir, `${info.project.name}-${theme}-refined.png`) })
    const nav = page.getByRole('navigation', { name: 'Backup sections' })
    await page.getByRole('button', { name: 'Review restore' }).click()
    await expect(nav.getByRole('button', { name: 'Restore', exact: true })).toBeFocused()
    await expect(page.getByRole('heading', { name: 'Restore points' })).toBeVisible()
    await expect(page.getByLabel('Backup date')).toHaveValue(snapshot)
    // Navigate to the existing safe trial control, never invoke recovery.
    await expect(page.getByRole('button', { name: 'Run trial restore' })).toBeVisible()
    await nav.getByRole('button', { name: 'Overview', exact: true }).click()
    await page.getByRole('button', { name: 'View activity' }).click()
    await expect(nav.getByRole('button', { name: 'Activity', exact: true })).toBeFocused()
    await expect(page.getByText(scheduledFailure)).toBeVisible()
    await nav.getByRole('button', { name: 'Overview', exact: true }).click()
    if (theme === 'dark') {
      // Actual keyboard navigation, not programmatic focus. The selected
      // border and external keyboard focus ring are independent in forced colors.
      const overview = nav.getByRole('button', { name: 'Overview' })
      const activity = nav.getByRole('button', { name: 'Activity' })
      await expect(overview).toHaveAttribute('aria-pressed', 'true')
      await expect(overview).toBeFocused()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(activity).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(activity).toHaveAttribute('aria-pressed', 'true')
      await expect(overview).toHaveAttribute('aria-pressed', 'false')
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Enter')
      await expect(overview).toHaveAttribute('aria-pressed', 'true')

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      // Check the actual app's scroll container and navigation at enlarged text.
      await expect
        .poll(() =>
          page.locator(manifest.frontend.element).evaluate((host) => {
            const scroller = host.shadowRoot!.querySelector<HTMLElement>('[class*="workspace"]')!
            return scroller.scrollWidth - scroller.clientWidth
          }),
        )
        .toBeLessThanOrEqual(1)
      await expect(nav).toBeVisible()
      await overviewFits()
      await expect(backup).toBeEnabled()
      await backup.scrollIntoViewIfNeeded()
      await expect(backup).toBeInViewport()
      if (dir) await page.screenshot({ path: join(dir, `${info.project.name}-dark-200.png`) })
      await page.emulateMedia({ forcedColors: 'active' })
      await overview.scrollIntoViewIfNeeded()
      await page.keyboard.press('Tab')
      await expect(overview).not.toBeFocused()
      const unfocused = await overview.evaluate((el) => {
        const style = getComputedStyle(el)
        return { border: style.borderTopStyle, outline: style.outlineStyle }
      })
      expect(unfocused.border).toBe('double')
      expect(unfocused.outline).toBe('none')
      await page.keyboard.press('Shift+Tab')
      await expect(overview).toBeFocused()
      const selected = await overview.evaluate((el) => {
        const style = getComputedStyle(el)
        return {
          border: style.borderTopStyle,
          outline: style.outlineStyle,
          offset: style.outlineOffset,
        }
      })
      expect(selected.border).toBe('double')
      expect(selected.outline).toBe('solid')
      expect(parseFloat(selected.offset)).toBeGreaterThan(0)
      if (dir) await page.screenshot({ path: join(dir, `${info.project.name}-forced-200.png`) })
      await page.emulateMedia({ forcedColors: 'none' })
      await page.evaluate(() => {
        document.documentElement.style.fontSize = ''
      })
    }
    stale = true
    const overview = page.getByRole('region', { name: 'Restore point available', exact: true })
    const schedule = page
      .getByRole('region', { name: 'First protection steps' })
      .getByRole('listitem')
      .filter({ hasText: 'Regular backups (optional)' })
    await expect(overview.getByText('Last known', { exact: true })).toBeVisible()
    await expect(schedule.getByText('Last known', { exact: true })).toBeVisible()
    if (info.project.name === 'desktop')
      await expect(rail.getByLabel('Plan context')).toContainText('Last known plan source')
    await expect(backup).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Review restore' })).toHaveCount(0)
    expect(unexpected).toEqual([])
  })
}
