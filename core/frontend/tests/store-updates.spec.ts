import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'
import { registerUpdateReview } from './store-update-review.cases'

registerUpdateReview()

function gate() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

for (const theme of ['light', 'dark'] as const) {
  test('Store update and history evidence in ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    test.setTimeout(120_000)
    await preparePage(page, theme)
    const old = parse(
      await readFile(
        new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
        'utf8',
      ),
    )
    old.metadata.version = '1.0.0'
    const next = {
      ...old,
      metadata: { ...old.metadata, version: '2.0.0' },
      permissions: [...old.permissions, 'notifications.send'],
    }
    let applied = false
    let recoveryNeeded = false
    let attempt: string | null = null
    let recorded = false
    let digest = 'fixture-candidate'
    let outcome = ''
    let historyMode = 'empty'
    const updateGate = gate()
    const historyGate = gate()
    let submissions = 0
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          systemApplications: [],
          applications: [
            {
              manifest: applied ? next : old,
              digest: applied ? digest : 'old',
              updateSnapshot: applied ? 'next-snapshot' : 'reviewed-snapshot',
              lastError: recoveryNeeded
                ? 'Application update rollback requires administrator recovery'
                : undefined,
              grants: old.permissions,
              status: 'running',
              trust: 'verified',
            },
          ],
        },
      }),
    )
    await page.route('**/api/v1/catalog', (route) =>
      route.fulfill({
        json: { source: 'local', applications: [{ manifest: next, digest, trust: 'verified' }] },
      }),
    )
    await page.route('**/update-history', async (route) => {
      if (historyMode === 'loading') await historyGate.promise
      if (historyMode === 'error') return route.fulfill({ status: 503 })
      const result =
        historyMode === 'data' ? 'success' : historyMode === 'recovery' ? 'recovery_required' : null
      return route.fulfill({
        json: { entries: result ? [{ occurredAt: '2026-04-12T10:00:00Z', result }] : [] },
      })
    })
    await page.route('**/update-attempt/*', (route) => {
      expect(new URL(route.request().url()).pathname.endsWith('/' + attempt)).toBe(true)
      return route.fulfill({ json: { result: recorded ? 'success' : 'unknown' } })
    })
    await page.route('**/api/v1/catalog/containers/update?*', async (route) => {
      submissions++
      const url = new URL(route.request().url())
      expect(url.searchParams.get('confirm')).toBe('1')
      expect(url.searchParams.get('expectedSnapshot')).toBe('reviewed-snapshot')
      attempt = url.searchParams.get('attempt')
      expect(attempt).toMatch(/^[0-9a-f-]{36}$/)
      expect(url.searchParams.get('digest')).toBe(digest)
      if (outcome)
        return route.fulfill({
          status: outcome === 'STALE' ? 404 : outcome === 'UNKNOWN' ? 503 : 409,
          json: { error: { code: outcome, message: 'Synthetic refusal' } },
        })
      await updateGate.promise
      applied = true
      return route.fulfill({ status: 204 })
    })
    async function screenshot(state: string) {
      if (process.env.USECLOUD_UPDATES_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_UPDATES_EVIDENCE,
            state + '-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
      }
    }
    await page.goto('/store')
    const update = page.getByRole('button', { name: 'Update', exact: true })
    const dialog = page.getByRole('dialog', { name: 'Update Containers' })
    const confirm = dialog.getByRole('button', { name: 'Confirm and grant requested permissions' })
    await expect(update).toBeVisible()
    await screenshot('discovery')
    await update.focus()
    await update.press('Enter')
    await expect(confirm).toBeEnabled()
    await expect(dialog.getByText(/Installed version 1.0.0.*Target version 2.0.0/)).toBeVisible()
    await expect(dialog.getByText(/NEW access/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 })
    await screenshot('consent')
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(update).toBeFocused()
    await update.press('Enter')
    await expect(confirm).toBeEnabled()
    const axe = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      axe.violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
    ).toEqual([])

    digest = 'changed-candidate'
    await confirm.click()
    await expect(dialog.getByText('Review this package before confirming again.')).toBeVisible()
    expect(submissions).toBe(0)
    await screenshot('changed-package')
    await confirm.click()
    await expect(dialog.getByText('Updating application…', { exact: true })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Check update outcome' })).toBeInViewport({
      ratio: 1,
    })
    await screenshot('pending')
    updateGate.resolve()
    await expect(dialog.getByText('Update complete. Installed version 2.0.0.')).toBeVisible()
    await screenshot('success')
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(page.getByRole('link', { name: 'Open', exact: true })).toBeFocused()

    applied = false
    for (const [state, code, message] of [
      ['snapshot-changed', 'UPDATE_SNAPSHOT_CHANGED', 'The installed application changed.'],
      ['rejected', 'UPDATE_REJECTED', 'The update was not applied.'],
      ['rolled-back', 'UPDATE_ROLLED_BACK', 'The previous version is running again.'],
      ['stale', 'STALE', 'This update candidate is no longer available.'],
      ['recovery-required', 'UPDATE_RECOVERY_REQUIRED', 'The update requires manual recovery.'],
      ['unknown', 'UNKNOWN', 'The update outcome could not be confirmed.'],
    ]) {
      outcome = code
      await page.evaluate(() => sessionStorage.clear())
      await page.reload()
      await update.click()
      await confirm.click()
      await expect(dialog.getByText(message, { exact: false })).toBeVisible()
      if (['unknown', 'recovery-required'].includes(state)) {
        await expect(dialog.getByRole('button', { name: 'Review current package' })).toHaveCount(0)
      }
      await screenshot(state)
      if (state === 'unknown') {
        const check = dialog.getByRole('button', { name: 'Check update outcome', exact: true })
        await expect(check).toBeInViewport({ ratio: 1 })
        await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 })
        const before = submissions
        const read = page.waitForResponse('**/update-attempt/*')
        await check.click()
        expect((await (await read).json()).result).toBe('unknown')
        await expect(check).toBeEnabled()
        await expect(confirm).toHaveCount(0)
        applied = recorded = true
        await check.click()
        await expect(dialog.getByText('Update complete. Installed version 2.0.0.')).toBeVisible()
        expect(submissions).toBe(before)
        applied = false
      }
      await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    }

    await page.evaluate(() => sessionStorage.clear())
    historyMode = 'recovery'
    const attemptCount = submissions
    await page.reload()
    await update.click()
    await expect(confirm).toBeEnabled()
    await dialog.press('Escape')
    recoveryNeeded = true
    await page.reload()
    await update.click()
    await expect(
      dialog.getByText('The update requires manual recovery.', { exact: false }),
    ).toBeVisible()
    await expect(confirm).toHaveCount(0)
    expect(submissions).toBe(attemptCount)
    await dialog.press('Escape')

    recoveryNeeded = false
    for (const [state, label] of [
      ['loading', 'Loading update history'],
      ['empty', 'No recorded updates.'],
      ['error', 'Update history is unavailable.'],
      ['data', 'Updated'],
    ]) {
      historyMode = state
      await page.reload()
      await page.locator('[data-catalog-app="containers"] [data-catalog-details]').click()
      const status =
        state === 'loading'
          ? page.getByRole('status', { name: label })
          : page.getByText(label, { exact: true })
      await expect(status).toBeVisible()
      await status.scrollIntoViewIfNeeded()
      await screenshot('history-' + state)
      if (state === 'loading') historyGate.resolve()
    }
  })
}
