import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { openCandidate } from './store-candidate-fixture'
import snapshot from './syncthing-review-v2.json' with { type: 'json' }

const path = '/api/v1/store/candidates/syncthing'
export async function openSyncthing(page: Page, theme: string, role = 'admin') {
  return openCandidate(
    page,
    theme,
    role,
    'Syncthing',
    'application/json; profile="syncthing-review-v2"',
    { ...snapshot },
  )
}
export function registerSyncthing() {
  for (const theme of ['dark', 'light']) {
    test('Syncthing offline evidence ' + theme, async ({ page }, info) => {
      const { state, requests, unexpected, trigger, dialog } = await openSyncthing(page, theme)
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
        .getByRole('link', { name: 'Syncthing Source on GitHub (new tab)' })
        .scrollIntoViewIfNeeded()
      await capture('entry')
      expect(requests).toEqual([])
      await trigger.press('Enter')
      await expect(dialog.getByText('Origin unproven')).toBeVisible()
      await expect(dialog.getByRole('heading', { name: 'Syncthing · v2.2.0' })).toBeFocused()

      await expect(dialog.getByText(/Installation blocked/)).toBeVisible()
      for (const text of [
        'Historical SLSA extract',
        'Claims partially match · Materials incomplete',
        'Publisher signature not verified',
        'Peer traffic blocked',
        'Origin unproven',
      ])
        await expect(dialog.getByText(text, { exact: true })).toBeVisible()
      await expect(
        dialog.getByRole('button', { name: /install|launch|approve|pair/i }),
      ).toHaveCount(0)
      await expect(dialog.getByText(/Remote deletions/)).toBeVisible()
      await expect(dialog.getByText(/Blocked · Synthetic plan only/)).toHaveCount(2)
      await capture('checked')
      const details = dialog.getByText('Technical details', { exact: true })
      await details.press('Enter')
      await expect(dialog.getByText(snapshot.review.extractDigest)).toBeVisible()
      await details.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await expect(dialog.getByText(snapshot.metadata.attestationManifestDigest)).toBeVisible()
      await capture('technical')
      await details.press('Enter')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })

      await dialog
        .getByText('Storage layout', { exact: true })
        .evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await capture('root200')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = ''
      })
      state.status = 503
      await dialog.getByRole('button', { name: 'Check again' }).press('Enter')
      await expect(dialog.getByRole('alert')).toBeVisible()
      await expect(dialog.getByText('Metadata match only')).toHaveCount(0)
      await expect(dialog.getByText('Sync is not a backup')).toHaveCount(0)
      await expect(dialog.getByText('Historical SLSA extract')).toHaveCount(0)
      await capture('error')
      await expect(dialog.getByRole('heading', { name: 'Syncthing', exact: true })).toBeVisible()
      state.status = 200
      await dialog.getByRole('button', { name: 'Retry' }).press('Enter')
      await expect(dialog.getByText('Origin unproven')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      expect(requests).toEqual(Array(3).fill('GET ' + path + ' null'))
      expect(unexpected).toEqual([])
    })
  }
  test('Syncthing refuses forged claims and access denial', async ({ page }) => {
    const { state, trigger, dialog } = await openSyncthing(page, 'light')
    state.body = { ...snapshot, provenance: 'trusted' }
    await trigger.click()
    await expect(dialog.getByRole('alert')).toContainText('unavailable')
    for (const status of [401, 403]) {
      state.status = status
      if (status === 401) await dialog.getByRole('button', { name: 'Retry' }).click()
      else await trigger.click()
      await expect(dialog.getByRole('alert')).toContainText('Administrator')
      await expect(dialog.getByRole('heading', { name: 'Syncthing', exact: true })).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Retry' })).toHaveCount(0)
      await page.keyboard.press('Escape')
    }
  })
  test('Syncthing member sees only editorial content', async ({ page }) => {
    const { requests, trigger } = await openSyncthing(page, 'light', 'user')
    await expect(page.getByText(/Device keys/)).toBeVisible()
    await expect(trigger).toHaveCount(0)
    expect(requests).toEqual([])
  })
  for (const mode of ['same', 'changed', 'role']) {
    test('Syncthing clears evidence on session refresh ' + mode, async ({ page }) => {
      const { state, requests, trigger, dialog } = await openSyncthing(page, 'dark')
      await trigger.click()
      await expect(dialog.getByText('Origin unproven')).toBeVisible()
      let resume!: () => void
      if (mode !== 'same') {
        state.hold = new Promise<void>((r) => {
          resume = r
        })
        await dialog.getByRole('button', { name: 'Check again' }).click()
        await expect.poll(() => requests.length).toBe(2)
        await expect(dialog.getByRole('heading', { name: 'Syncthing', exact: true })).toBeVisible()
        await expect(dialog.getByText('Origin unproven')).toHaveCount(0)
        await expect(dialog.getByText('Sync is not a backup')).toHaveCount(0)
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
