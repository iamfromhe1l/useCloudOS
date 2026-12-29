import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import snapshot from './memos-response.json' with { type: 'json' }
import { openCandidate } from './store-candidate-fixture'

function openMemos(page: Page, theme: string, role = 'admin') {
  return openCandidate(page, theme, role, 'Memos', 'application/json', structuredClone(snapshot))
}
const request = 'GET /api/v1/store/candidates/memos null'
export function registerMemos() {
  for (const theme of ['dark', 'light'])
    test('Memos evidence ' + theme, async ({ page }) => {
      const { trigger, dialog, requests, unexpected, state } = await openMemos(page, theme)
      await expect(trigger).toBeVisible()
      expect(requests).toEqual([])
      await expect(page.getByRole('link', { name: /Memos Release/ })).toHaveAttribute(
        'href',
        'https://github.com/usememos/memos/releases/tag/26.11.3',
      )
      await trigger.press('Enter')
      await expect(dialog.getByRole('heading', { name: 'Memos · 26.11.3' })).toBeFocused()
      for (const text of [
        /Installation blocked/,
        /Origin unproven/,
        /Signature not verified/,
        /is unsupported/,
        /Startup permission/,
        /separate Memos login/,
        /backup unknown/,
      ])
        await expect(dialog.getByText(text)).toBeVisible()
      await expect(
        dialog.getByRole('button', { name: /install|approve|launch|import/i }),
      ).toHaveCount(0)
      await dialog.getByText('Technical details').press('Enter')
      await expect(dialog.getByText(snapshot.metadata.manifestDigest)).toBeVisible()
      await expect(dialog.getByRole('link')).toHaveAttribute(
        'href',
        snapshot.metadata.source + '/tree/' + snapshot.metadata.revision,
      )
      expect(
        (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
          ['critical', 'serious'].includes(v.impact ?? ''),
        ),
      ).toEqual([])
      await page.setViewportSize({ width: 320, height: 844 })
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      state.status = 503
      await dialog.getByRole('button', { name: 'Check again' }).press('Enter')
      await expect(dialog.getByRole('alert')).toContainText('unavailable')
      await expect(dialog.getByText('Origin unproven')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      expect(requests).toEqual([request, request])
      expect(unexpected).toEqual([])
    })
  for (const status of [401, 403, 200])
    test('Memos clears prior evidence on denial or mismatch ' + status, async ({ page }) => {
      const { trigger, dialog, state, requests } = await openMemos(page, 'light')
      await trigger.click()
      await expect(dialog.getByText('Origin unproven')).toBeVisible()
      state.status = status
      if (status === 200) state.body.proposed.sharedMount = true
      await dialog.getByRole('button', { name: 'Check again' }).click()
      await expect(dialog.getByRole('alert')).toContainText(
        status === 200 ? 'unavailable' : 'Administrator',
      )
      await expect(dialog.getByRole('heading', { name: 'Memos', exact: true })).toBeVisible()
      await expect(dialog.getByText('Origin unproven')).toHaveCount(0)
      expect(requests).toEqual([request, request])
    })
  test('Memos editorial only for members', async ({ page }) => {
    const { trigger, requests } = await openMemos(page, 'dark', 'user')
    await expect(page.getByText(/Proposed private SQLite/)).toBeVisible()
    await expect(trigger).toHaveCount(0)
    expect(requests).toEqual([])
  })
  for (const mode of ['Escape', 'session'])
    test('Memos cancels a pending check on ' + mode, async ({ page }) => {
      const { trigger, dialog, state, requests } = await openMemos(page, 'dark')
      let finish!: () => void
      state.hold = new Promise<void>((resolve) => {
        finish = resolve
      })
      await trigger.press('Enter')
      await expect.poll(() => requests.length).toBe(1)
      if (mode === 'Escape') await page.keyboard.press('Escape')
      else {
        const refresh = page.waitForResponse('**/api/v1/session')
        await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
        await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
        await refresh
      }
      await expect(dialog).toHaveCount(0)
      finish()
      await expect(trigger).toBeVisible()
      await expect(dialog).toHaveCount(0)
      expect(requests).toEqual([request])
    })
}
