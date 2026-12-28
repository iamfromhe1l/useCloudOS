import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import projectBuild from './jellyfin-build.json' with { type: 'json' }
import snapshot from './jellyfin-response.json' with { type: 'json' }
import { openCandidate } from './store-candidate-fixture'

const path = '/api/v1/store/candidates/jellyfin'
export async function openJellyfin(page: Page, theme: string, role = 'admin') {
  return openCandidate(
    page,
    theme,
    role,
    'Jellyfin',
    'application/json; profile="jellyfin-build-v1"',
    { ...snapshot, projectBuild } as typeof snapshot & { projectBuild?: typeof projectBuild },
  )
}
export async function expectSetupGrid(dialog: ReturnType<Page['locator']>, columns: number) {
  const positions = await dialog
    .locator('dl[aria-label="Proposed setup"]')
    .locator(':scope > div')
    .evaluateAll((items) =>
      items.map((item) => [item.getBoundingClientRect().x, item.getBoundingClientRect().y]),
    )
  expect(positions).toHaveLength(4)
  expect(new Set(positions.map(([x]) => x)).size).toBe(columns)
  expect(new Set(positions.map(([, y]) => y)).size).toBe(4 / columns)
}

export function registerJellyfin() {
  for (const theme of ['dark', 'light']) {
    test('Jellyfin offline evidence ' + theme, async ({ page }, info) => {
      const { state, requests, unexpected, trigger, dialog } = await openJellyfin(page, theme)
      const capture = async (name: string) => {
        await page.evaluate(() => document.fonts.ready)
        if (name !== 'entry') {
          expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
          expect(
            (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
              ['critical', 'serious'].includes(v.impact ?? ''),
            ),
          ).toEqual([])
        }
        await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
      }
      await expect(trigger).toBeVisible()
      await page
        .getByRole('link', { name: 'Jellyfin Source on GitHub (new tab)' })
        .scrollIntoViewIfNeeded()
      await capture('entry')
      expect(requests).toEqual([])
      await trigger.press('Enter')
      await expect(dialog.getByText('Origin unproven')).toBeVisible()
      await expect(dialog.getByRole('heading', { name: 'Jellyfin · v12.4' })).toBeFocused()
      await expect(dialog.getByText(/Installation blocked/)).toBeVisible()
      await expect(
        dialog.getByRole('button', { name: /Install|Approve|Open|Review approval/ }),
      ).toHaveCount(0)
      await expect(dialog.getByText(/Playback untested/)).toBeVisible()
      await expectSetupGrid(dialog, 2)
      await expect(dialog.getByText('On hold · 16 blockers')).toBeVisible()
      await expect(dialog.getByText('No publisher, output digest or package.')).toBeVisible()
      const groups = dialog.getByRole('region', { name: 'Project build' }).getByRole('listitem')
      await expect(groups).toHaveText([
        /Base images\s*3/,
        /Build tools\s*6/,
        /Dependencies\s*6/,
        /Independent lock\s*1/,
      ])
      await capture('checked')
      const build = dialog.getByText('Build sources', { exact: true })
      await build.press('Enter')
      await expect(dialog.getByText(projectBuild.web)).toBeVisible()
      await build.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await capture('sources')
      await build.press('Enter')
      await dialog.getByText('Technical details', { exact: true }).press('Enter')
      await dialog.getByText(snapshot.snapshotRevision).scrollIntoViewIfNeeded()
      await expect(dialog.getByText(snapshot.metadata.manifestDigest)).toBeVisible()
      await capture('technical')
      await dialog.getByText('Technical details', { exact: true }).press('Enter')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      await dialog.evaluate((e) => (e.scrollTop = 0))
      await expectSetupGrid(dialog, info.project.name === 'compact' ? 1 : 2)
      await dialog
        .getByText('Project build', { exact: true })
        .evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await capture('root200')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = ''
      })
      state.status = 503
      await dialog.getByRole('button', { name: 'Check again' }).press('Enter')
      await expect(dialog.getByRole('alert')).toBeVisible()
      await expect(dialog.getByText('Metadata match only')).toHaveCount(0)
      await expect(dialog.getByText('Project build')).toHaveCount(0)
      await capture('error')
      await expect(dialog.getByRole('heading', { name: 'Jellyfin', exact: true })).toBeVisible()
      state.status = 200
      await dialog.getByRole('button', { name: 'Retry' }).press('Enter')
      await expect(dialog.getByText('Origin unproven')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      expect(requests).toEqual(Array(3).fill('GET ' + path + ' null'))
      expect(unexpected).toEqual([])
    })
  }
  test('Jellyfin legacy snapshot and rejected extension never imply a build', async ({ page }) => {
    const { state, trigger, dialog, requests } = await openJellyfin(page, 'dark')
    await trigger.click()
    await expect(dialog.getByText('On hold · 16 blockers')).toBeVisible()
    state.body = snapshot
    await dialog.getByRole('button', { name: 'Check again' }).click()
    await expect(dialog.getByText('Project build unknown')).toBeVisible()
    await expect(dialog.getByText('Origin unproven')).toBeVisible()
    await expect(dialog.getByText('Build sources')).toHaveCount(0)
    state.body = { ...snapshot, projectBuild: { ...projectBuild, status: 'ready' } }
    await dialog.getByRole('button', { name: 'Check again' }).click()
    await expect(dialog.getByRole('alert')).toBeVisible()
    await expect(dialog.getByText(/Official image|Project build|Metadata match only/)).toHaveCount(
      0,
    )
    expect(requests).toEqual(Array(3).fill('GET ' + path + ' null'))
  })
  test('Jellyfin refuses forged claims and access denial', async ({ page }) => {
    const { state, trigger, dialog } = await openJellyfin(page, 'light')
    state.body = { ...snapshot, provenance: 'trusted' }
    await trigger.click()
    await expect(dialog.getByRole('alert')).toContainText('unavailable')
    for (const status of [401, 403]) {
      state.status = status
      if (status === 401) await dialog.getByRole('button', { name: 'Retry' }).click()
      else await trigger.click()
      await expect(dialog.getByRole('alert')).toContainText('Administrator')
      await expect(dialog.getByRole('heading', { name: 'Jellyfin', exact: true })).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Retry' })).toHaveCount(0)
      await page.keyboard.press('Escape')
    }
  })
  test('Jellyfin member sees only editorial content', async ({ page }) => {
    const { requests, trigger } = await openJellyfin(page, 'light', 'user')
    await expect(page.getByText(/Media library access/)).toBeVisible()
    await expect(trigger).toHaveCount(0)
    expect(requests).toEqual([])
  })
  for (const mode of ['same', 'changed', 'role']) {
    test('Jellyfin clears evidence on session refresh ' + mode, async ({ page }) => {
      const { state, requests, trigger, dialog } = await openJellyfin(page, 'dark')
      await trigger.click()
      await expect(dialog.getByText('Origin unproven')).toBeVisible()
      let resume!: () => void
      if (mode !== 'same') {
        state.hold = new Promise<void>((r) => {
          resume = r
        })
        await dialog.getByRole('button', { name: 'Check again' }).click()
        await expect.poll(() => requests.length).toBe(2)
        await expect(dialog.getByRole('heading', { name: 'Jellyfin', exact: true })).toBeVisible()
        await expect(dialog.getByText('Origin unproven')).toHaveCount(0)
        await expect(dialog.getByText('Project build')).toHaveCount(0)
        if (mode === 'changed') state.id = 'other'
        else state.role = 'user'
      }
      const refreshed = page.waitForResponse('**/api/v1/session')
      await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await refreshed
      await expect(dialog).toHaveCount(0)
      if (mode !== 'same') {
        resume()
        await expect(page).toHaveURL(new URL('/', page.url()).href)
      } else await expect(trigger).toBeVisible()
      expect(requests).toHaveLength(mode === 'same' ? 1 : 2)
    })
  }
}
