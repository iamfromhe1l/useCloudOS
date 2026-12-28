import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import snapshot from './paperless-response.json' with { type: 'json' }
import { openCandidate } from './store-candidate-fixture'

const name = 'Paperless-ngx'
const request = 'GET /api/v1/store/candidates/paperless null'
export function openPaperless(page: Page, theme: string, role = 'admin') {
  return openCandidate(page, theme, role, name, 'application/json', structuredClone(snapshot))
}
export function registerPaperless() {
  for (const theme of ['dark', 'light']) {
    test('Paperless offline review ' + theme, async ({ page }, info) => {
      const { dialog, trigger, requests, unexpected, state } = await openPaperless(page, theme)
      async function capture(file: string) {
        await page.evaluate(() => document.fonts.ready)
        if (file !== 'entry') {
          expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
          expect(
            (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
              ['serious', 'critical'].includes(v.impact ?? ''),
            ),
          ).toEqual([])
        }
        await page.screenshot({ path: info.outputPath(file + '.png'), animations: 'disabled' })
      }
      await expect(trigger).toBeVisible()
      await page
        .getByRole('link', { name: name + ' Source on GitHub (new tab)' })
        .scrollIntoViewIfNeeded()
      await capture('entry')
      expect(requests).toEqual([])
      await trigger.press('Enter')
      await expect(dialog.getByRole('heading', { name: name + ' · v3.6.3' })).toBeFocused()
      for (const text of [
        /Installation blocked/,
        /Origin unproven/,
        /Signature not verified/,
        /PostgreSQL image index unsupported/,
        /Unverified · Language pack unknown/,
        /disposable copies only/,
        /complete export and a restore on the same version/,
        /Backup status unknown/,
      ])
        await expect(dialog.getByText(text)).toBeVisible()
      await expect(
        dialog.getByRole('button', { name: /install|launch|approve|import/i }),
      ).toHaveCount(0)
      await capture('checked')
      const details = dialog.getByText('Technical details', { exact: true })
      await details.press('Enter')
      for (const service of [
        snapshot.metadata.webserver,
        snapshot.metadata.db,
        snapshot.metadata.broker,
      ]) {
        const summary = dialog.locator('summary').filter({ hasText: service.tag })
        await summary.press('Enter')
        await expect(dialog.getByText(service.manifestDigest)).toBeVisible()
        if (service.linkedDigest) await expect(dialog.getByText(service.linkedDigest)).toBeVisible()
        await summary.press('Enter')
      }
      await details.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await capture('technical')
      await details.press('Enter')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      await dialog.getByText('Russian OCR').evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await capture('root200')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = ''
      })
      state.status = 503
      await dialog.getByRole('button', { name: 'Check again' }).press('Enter')
      await expect(dialog.getByRole('alert')).toContainText('unavailable')
      await expect(dialog.getByText('Russian OCR')).toHaveCount(0)
      await capture('error')
      state.status = 200
      await dialog.getByRole('button', { name: 'Retry' }).press('Enter')
      await expect(dialog.getByText('Russian OCR')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      expect(requests).toEqual(Array(3).fill(request))
      expect(unexpected).toEqual([])
    })
  }
  test('Paperless rejects an altered review and clears the previous result', async ({ page }) => {
    const { trigger, dialog, state, requests } = await openPaperless(page, 'light')
    await trigger.click()
    await expect(dialog.getByText('Russian OCR')).toBeVisible()
    state.body.proposed.familyMount = true
    await dialog.getByRole('button', { name: 'Check again' }).click()
    await expect(dialog.getByRole('alert')).toContainText('unavailable')
    await expect(dialog.getByText('Metadata match only')).toHaveCount(0)
    expect(requests).toEqual([request, request])
  })
  for (const status of [401, 403])
    test('Paperless clears evidence on ' + status, async ({ page }) => {
      const { trigger, dialog, state } = await openPaperless(page, 'dark')
      await trigger.click()
      await expect(dialog.getByText('Russian OCR')).toBeVisible()
      state.status = status
      await dialog.getByRole('button', { name: 'Check again' }).click()
      await expect(dialog.getByRole('alert')).toContainText('Administrator')
      await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible()
      await expect(dialog.getByText('Russian OCR')).toHaveCount(0)
      await expect(dialog.getByRole('button', { name: 'Retry' })).toHaveCount(0)
    })
  test('Paperless members only see release notes', async ({ page }) => {
    const { trigger, requests } = await openPaperless(page, 'light', 'user')
    await expect(page.getByText(/Keep originals separate/)).toBeVisible()
    await expect(trigger).toHaveCount(0)
    expect(requests).toEqual([])
  })
  for (const mode of ['same', 'role', 'changed'])
    test('Paperless invalidates pending review on session refresh ' + mode, async ({ page }) => {
      const { trigger, dialog, state, requests } = await openPaperless(page, 'dark')
      await trigger.click()
      await expect(dialog.getByText('Russian OCR')).toBeVisible()
      let release!: () => void
      state.hold = new Promise<void>((resolve) => {
        release = resolve
      })
      await dialog.getByRole('button', { name: 'Check again' }).click()
      await expect.poll(() => requests.length).toBe(2)
      await expect(dialog.getByText('Russian OCR')).toHaveCount(0)
      if (mode === 'changed') state.id = 'other'
      if (mode === 'role') state.role = 'user'
      const refetch = page.waitForResponse('**/api/v1/session')
      await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await refetch
      await expect(dialog).toHaveCount(0)
      release()
      if (mode === 'same') await expect(trigger).toBeVisible()
      else await expect(page).toHaveURL(new URL('/', page.url()).href)
      expect(requests).toEqual([request, request])
    })
}
