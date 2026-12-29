// Attach before navigation. The shared pipe supplies every real router response.
// Intercept only delivery timing, never substitute candidate data.
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { memosMetadata, checkMemos, memosPath } from './memos-oracle.mjs'

export function memosBrowser(page) {
  const steps = [200, 200, 503, 200, 403, 401]
  const seen = []
  const pending = Promise.withResolvers()
  const resume = Promise.withResolvers()
  const delivered = Promise.withResolvers()
  let allowed = 0
  const summary = page.locator('summary').filter({ has: page.getByText('Memos', { exact: true }) })
  const trigger = summary.locator('..').getByRole('button', { name: 'Check evidence', exact: true })
  const dialog = page.getByRole('dialog')
  const button = (name) => dialog.getByRole('button', { name, exact: true })
  const details = dialog.getByText('Technical details', { exact: true })
  const unsafe = dialog.getByRole('button', { name: /install|launch|start|approve|trust|update/i })

  async function dispatch(route, response) {
    const request = route.request()
    assert.equal(new URL(request.url()).pathname, memosPath)
    assert.ok(seen.length < allowed, 'unexpected or repeated Memos request')
    checkMemos(request, response, steps[seen.length])
    seen.push(response.status)
    if (seen.length === 1) {
      pending.resolve()
      await resume.promise
    }
    await route.fulfill({
      status: response.status,
      body: response.body,
      contentType: response.type,
    })
    if (seen.length === 1) delivered.resolve()
  }

  async function activate(control) {
    await expect(control).toBeVisible()
    assert.equal(seen.length, allowed)
    allowed++
    await control.press('Enter')
  }
  async function confirmed() {
    await expect(dialog).toHaveAccessibleName('Memos · ' + memosMetadata.release)
    for (const label of [
      'Offline snapshot · Installation blocked',
      'Metadata match only',
      'Origin unproven',
      'Signature not verified. No package, publisher or approval.',
      'Startup permissions are unverified.',
      'Runtime, network and backup unknown. Recovery untested.',
    ]) {
      await expect(dialog.getByText(label, { exact: true })).toBeVisible()
    }
    await expect(unsafe).toHaveCount(0)
    await expect(dialog.getByRole('listitem').filter({ hasText: '/var/opt/memos' })).toHaveText(
      'Private storage at /var/opt/memos is unsupported.',
    )
    await expect(dialog.locator('p').filter({ hasText: 'Proposed setup' })).toHaveText(
      'Proposed setup · Private SQLite data and a separate Memos login. No Shared or Family mounts.',
    )
    await details.click()
    await expect(
      dialog.getByText(
        'One proposed service on port 5230. LAN and outbound access off by default.',
        { exact: true },
      ),
    ).toBeVisible()
    await expect(
      dialog.getByText('SLSA descriptor linked. Statement unread.', { exact: true }),
    ).toBeVisible()
    await expect(dialog.getByRole('link')).toHaveAttribute(
      'href',
      memosMetadata.source + '/tree/' + memosMetadata.revision,
    )
    for (const pin of [
      memosMetadata.platform,
      memosMetadata.publishedAt,
      memosMetadata.repository + ':' + memosMetadata.tag,
      memosMetadata.indexDigest,
      memosMetadata.manifestDigest,
      memosMetadata.linkedDigest,
      memosMetadata.revision,
    ]) {
      await expect(dialog.getByText(pin, { exact: true })).toBeVisible()
    }
  }
  async function denied() {
    await expect(dialog.getByRole('alert')).toHaveText('Administrator access required.')
    await expect(dialog).toHaveAccessibleName('Memos')
    await expect(details).toHaveCount(0)
    await expect(unsafe).toHaveCount(0)
    await expect(button('Retry')).toHaveCount(0)
    await expect(button('Check again')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
  async function admin() {
    await summary.press('Enter')
    await expect(trigger).toBeVisible()
    assert.deepEqual(seen, [])
    await activate(trigger)
    try {
      await expect(dialog.getByRole('status')).toBeVisible()
      await pending.promise
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    } finally {
      resume.resolve()
    }
    await delivered.promise
    await expect(trigger).toBeFocused()
    await expect(dialog).toHaveCount(0)
    await activate(trigger)
    await confirmed()
    await activate(button('Check again'))
    await expect(dialog.getByRole('alert')).toHaveText('Evidence unavailable. Nothing confirmed.')
    await expect(dialog).toHaveAccessibleName('Memos')
    await expect(details).toHaveCount(0)
    await expect(unsafe).toHaveCount(0)
    await activate(button('Retry'))
    await confirmed()
    await activate(button('Check again'))
    await denied()
    await activate(trigger)
    await denied()
    assert.deepEqual(seen, steps)
    await summary.press('Enter')
  }
  async function member() {
    await summary.press('Enter')
    await expect(summary.locator('..')).toHaveAttribute('open', '')
    await expect(trigger).toHaveCount(0)
    await summary.press('Enter')
    assert.deepEqual(seen, steps)
  }
  return { dispatch, admin, member }
}
