import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

const current = {
  id: 'hidden-fixture',
  current: true,
  createdAt: '2026-10-14T06:00:00Z',
  lastSeenAt: '2026-10-14T20:42:00Z',
  expiresAt: '2026-10-15T06:00:00Z',
}
const other = {
  ...current,
  current: false,
  id: 'other-hidden-fixture',
  lastSeenAt: '2026-10-14T07:00:00Z',
  ip: '192.0.2.23',
  fingerprint: 'private-browser',
}
for (const theme of ['dark', 'light']) {
  test('Account session review in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    await preparePage(page, theme)
    let mode = 'full'
    const writes: string[] = []
    page.on('request', (r) => {
      if (r.method() !== 'GET')
        writes.push(r.method() + ' ' + new URL(r.url()).pathname + new URL(r.url()).search)
    })
    await page.route('**/api/v1/session', (r) =>
      r.fulfill({ json: { id: 'person', role: 'user', username: 'Test' } }),
    )
    await page.route('**/api/v1/sessions', (r) => {
      if (mode === 'failed')
        return r.fulfill({ status: 503, json: { error: { message: 'hidden-fixture' } } })
      if (mode === 'calendar')
        return r.fulfill({
          json: {
            sessions: [
              current,
              other,
              { ...other, createdAt: '2026-02-31T00:00:00Z' },
              { ...other, expiresAt: '2026-10-14T24:00:00Z' },
            ],
          },
        })
      const sessions =
        mode === 'revoked'
          ? [current]
          : mode === 'partial'
            ? [current, other, { current: false }]
            : mode === 'empty'
              ? []
              : [
                  other,
                  current,
                  { ...other, id: 'expired-hidden-fixture', expiresAt: '2026-10-14T18:00:00Z' },
                ]
      return r.fulfill({ json: { sessions } })
    })
    await page.route('**/api/v1/sessions?others=1', (r) => {
      expect(r.request().method()).toBe('DELETE')
      mode = 'revoked'
      return r.fulfill({ status: 204 })
    })
    await page.goto('/settings?section=users')
    const area = page.getByRole('region', { name: 'Account security' })
    const refresh = area.getByRole('button', { name: 'Refresh sessions' })
    const revoke = area.getByRole('button', { name: 'Sign out other sessions' })
    const dialog = page.getByRole('alertdialog')
    async function capture(name: string) {
      await page.evaluate(() => document.fonts.ready)
      if (name === 'confirm') await expect(dialog).toBeInViewport({ ratio: 1 })
      else await assertShellGeometry(page)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual(
        [],
      )
      expect(await page.locator('body').innerHTML()).not.toMatch(
        /hidden-fixture|192\.0\.2\.23|private-browser/,
      )
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
    }
    const rows = area.getByRole('listitem')
    await expect(rows).toHaveCount(3)
    await expect(rows.first()).toContainText('Current session')
    await expect(rows.first().getByText('Listed expiry')).toBeVisible()
    await expect(rows.nth(1)).toContainText('Past inactivity limit')
    await expect(rows.nth(2)).toContainText('Past listed expiry')
    await area.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await capture('sessions')
    await refresh.focus()
    await page.keyboard.press('Tab')
    await expect(revoke).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await capture('confirm')
    await page.keyboard.press('Escape')
    await expect(revoke).toBeFocused()
    mode = 'failed'
    await refresh.press('Enter')
    await expect(area.getByText('Session list unavailable.')).toBeVisible()
    await expect(rows).toHaveCount(0)
    await expect(revoke).toBeDisabled()
    await expect(refresh).toBeFocused()
    mode = 'partial'
    await refresh.press('Space')
    await expect(area.getByText(/list is incomplete/)).toBeVisible()
    await expect(revoke).toBeDisabled()
    mode = 'calendar'
    // Both partial responses show the same alert. Wait for the second read itself.
    const calendar = page.waitForResponse((response) => response.url().endsWith('/api/v1/sessions'))
    await refresh.press('Enter')
    await calendar
    await expect(refresh).toBeEnabled()
    await expect(area.getByText(/list is incomplete/)).toBeVisible()
    await expect(rows).toHaveCount(2)
    await expect(revoke).toBeDisabled()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(dialog).toHaveCount(0)
    mode = 'empty'
    await refresh.press('Enter')
    await expect(area.getByText(/browser is not identified/)).toBeVisible()
    await expect(revoke).toBeDisabled()
    mode = 'full'
    await refresh.press('Enter')
    await expect(revoke).toBeEnabled()
    await revoke.press('Enter')
    await expect(dialog).toBeVisible()
    expect(writes).toEqual([])
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: 'Confirm sign out' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(area.getByText(/server accepted/)).toBeVisible()
    await expect(rows).toHaveCount(1)
    await expect(revoke).toBeDisabled()
    expect(writes).toEqual(['DELETE /api/v1/sessions?others=1'])
  })
}

for (const actor of [
  { id: 'another', role: 'admin' },
  { id: 'development', role: 'user' },
]) {
  test(
    'Changed identity cancels open sign-out confirmation ' + actor.id,
    async ({ page, context }) => {
      await preparePage(page, 'dark')
      const deletes: string[] = []
      page.on('request', (r) => {
        if (r.method() === 'DELETE') deletes.push(r.url())
      })
      await page.route('**/api/v1/sessions', (r) =>
        r.fulfill({ json: { sessions: [current, other] } }),
      )
      await page.route('**/api/v1/publishers', (r) => r.fulfill({ json: { publishers: [] } }))
      await page.goto('/settings?section=users')
      const revoke = page.getByRole('button', { name: 'Sign out other sessions' })
      await expect(revoke).toBeEnabled()
      await revoke.press('Enter')
      await expect(page.getByRole('alertdialog')).toBeVisible()
      await context.setOffline(true)
      await expect(page.getByRole('dialog', { name: 'You’re offline' })).toBeVisible()
      await page.route('**/api/v1/session', (r) => r.fulfill({ json: actor }))
      await context.setOffline(false)
      await expect(page).toHaveURL(/\/$/)
      await expect(page.getByRole('alertdialog')).toHaveCount(0)
      expect(deletes).toEqual([])
    },
  )
}
