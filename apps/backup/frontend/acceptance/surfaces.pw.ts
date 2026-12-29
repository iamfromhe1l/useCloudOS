import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from '../../../../core/frontend/tests/helpers'

const manifest = parse(
  await readFile(new URL('../../manifest/manifest.yaml', import.meta.url), 'utf8'),
)
const plan = { id: 'family', name: 'Family documents', source: 'Documents/Family.pdf' }
const snapshot = 'fixture-snapshot'
const time = '2026-11-01T09:00:00Z'

for (const theme of ['dark', 'light']) {
  test('backup plan surfaces in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    let empty = true
    let copied = false
    let stale = false
    let unknown = false
    let tested = false
    const evidence = { folder: false, bytes: 3, files: 1, directories: 0, contentVerified: false }
    let result: typeof evidence | undefined = undefined
    const writes: string[] = []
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
        writes.push(url.pathname)
        return route.abort()
      }
      if (url.searchParams.has('plans'))
        return route.fulfill({ json: { plans: empty ? [] : [plan], mediaConfigured: true } })
      if (stale) return route.fulfill({ status: 503, body: 'Unavailable' })
      return route.fulfill({
        json: {
          ...plan,
          destination: 'media',
          latestOperation: unknown ? { kind: 'backup', status: 'unknown' } : undefined,
          scheduleError: unknown ? 'Schedule availability unconfirmed' : undefined,
          jobs: copied ? [{ kind: 'backup', status: 'succeeded', snapshot, time }] : [],
          trials: tested ? [{ status: 'succeeded', snapshot, time, result }] : [],
          schedule: { cadence: 'weekly', next: time, paused: true },
        },
      })
    })
    const shot = async (state: string) => {
      await page.evaluate(() => document.fonts.ready)
      const dir = process.env.BACKUP_BROWSER_EVIDENCE
      if (dir)
        await page.screenshot({
          path: join(dir, info.project.name + '-' + theme + '-' + state + '.png'),
        })
      expect(
        await page.locator('usecloud-backup-v0-16-0').evaluate((host) => {
          const scroller = host.shadowRoot!.querySelector('nav[aria-label="Backup sections"]')
          return !scroller || scroller.scrollWidth <= scroller.clientWidth + 1
        }),
      ).toBe(true)
    }
    await page.goto('/apps/backup')
    await expect(page.getByRole('heading', { name: 'Set up Backup' })).toBeVisible()
    await shot('setup')
    empty = false
    await page.reload()
    await expect(page.getByText('No backup yet', { exact: true })).toBeVisible()
    if (info.project.name === 'compact') {
      const sections = page.getByRole('navigation', { name: 'Backup sections' }).getByRole('button')
      await expect(sections).toHaveCount(4)
      const bounds = await sections.evaluateAll((buttons) =>
        buttons.map((button) => {
          const { top, height } = button.getBoundingClientRect()
          return { top, height }
        }),
      )
      expect(new Set(bounds.map(({ top }) => top)).size).toBe(1)
      expect(bounds.every(({ height }) => height >= 48)).toBe(true)
      await expect(page.getByRole('button', { name: 'Back up now', exact: true })).toBeInViewport({
        ratio: 1,
      })
    }
    await shot('first')
    unknown = true
    await expect(page.getByText('Schedule availability unconfirmed')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'First backup unconfirmed' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Back up now' })).toBeDisabled()
    stale = true
    await expect(page.getByText('No backup yet (last known)', { exact: true })).toBeVisible()
    stale = false
    unknown = false
    copied = true
    await expect(page.getByText('Not verified yet', { exact: true })).toBeVisible()
    await shot('confirmed')
    tested = true
    await expect(page.getByText('Result not confirmed', { exact: true })).toBeVisible()
    await expect(page.getByText('Trial passed', { exact: true })).toHaveCount(0)
    result = evidence
    await expect(page.getByText('Trial passed', { exact: true })).toBeVisible()
    await expect(page.getByText(/not a guarantee of a full or future restore/)).toBeVisible()
    const violations = (await new AxeBuilder({ page }).include('usecloud-backup-v0-16-0').analyze())
      .violations
    expect(violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''))).toEqual([])
    stale = true
    await expect(page.getByText('Trial passed (last known)')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Back up now' })).toBeDisabled()
    await shot('stale')
    stale = false
    await expect(page.getByText('Trial passed', { exact: true })).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Backup sections' })
    for (const [section, heading] of [
      ['Restore', 'Restore points'],
      ['Activity', 'Activity'],
      ['Settings', 'Plan settings'],
    ]) {
      await nav.getByRole('button', { name: section, exact: true }).click()
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
      if (section === 'Restore') {
        await page.getByLabel('Backup date').selectOption(snapshot)
        await expect(
          page.getByText('Readability and file size only. SHA-256 not checked.'),
        ).toBeVisible()
      }
      await shot(section.toLowerCase())
    }
    const readiness = page.getByRole('button', { name: 'Restore readiness', exact: true })
    await readiness.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Restore readiness' })).toBeVisible()
    await expect(readiness).toBeFocused()
    await shot('readiness')
    await page.keyboard.press('Enter')
    await expect(nav.getByRole('button', { name: 'Overview', exact: true })).toBeVisible()
    await expect(readiness).toBeFocused()
    expect(writes).toEqual([])
  })
}
