import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

export function comparison(page) {
  const received = []
  const held = Promise.withResolvers()
  const finished = []
  const checks = []
  const late = Promise.withResolvers()
  let delivered = false
  async function content(route, response) {
    const index = checks.push(response.status)
    if (index === 2) await late.promise
    await route.fulfill(response)
    if (index === 2) delivered = true
  }
  async function respond(route, response) {
    const index = received.length
    received.push(response.status)
    if (index === 2 || index === 3) await held.promise
    await route.fulfill(response)
    finished.push(index)
  }
  async function run(button) {
    const transfers = []
    const onDownload = () => transfers.push('download')
    const onRequest = (request) => {
      const url = new URL(request.url())
      if (!url.pathname.startsWith('/api/')) return
      if (request.method() !== 'GET' || request.postDataBuffer() !== null)
        transfers.push('write or body')
      if (
        url.pathname === '/api/apps/backup/restore' &&
        (url.searchParams.get('browse') !== '1' ||
          ['copy', 'file', 'pick', 'trial'].some((key) => url.searchParams.has(key)))
      )
        transfers.push('restore or download')
    }
    page.on('request', onRequest)
    page.on('download', onDownload)
    const region = page.getByRole('region', { name: 'Snapshot contents' })
    const trigger = button('Compare with Shared')
    const click = async (name) => button(name).press('Enter')
    const detail = (name) => region.getByText(name, { exact: true })
    await click('Compare')
    await expect(trigger).toBeVisible()
    assert.deepEqual(received, [])
    await trigger.press('Enter')
    await expect(button('Compare again')).toBeFocused()
    for (const label of [
      '4 → 4 bytes',
      '3 → 3 bytes',
      '1 → 6 bytes',
      'Missing',
      'Unknown',
      'Type changed',
      'Size changed',
      'Contents were not compared.',
    ])
      await expect(detail(label)).toBeVisible()
    await expect(detail('Same size')).toHaveCount(2)
    const check = 'Check contents: Receipt.pdf'
    await expect(button(check)).toBeVisible()
    assert.deepEqual(checks, [])
    await click(check)
    await expect(detail('Contents differ')).toBeVisible()
    assert.deepEqual(checks, [200])
    try {
      await click('Check again: Receipt.pdf')
      await expect.poll(() => checks.length).toBe(2)
      await expect(button('Check contents: .hidden')).toBeDisabled()
      await click('Cancel check: Receipt.pdf')
      await expect(detail('Check cancelled.')).toBeVisible()
    } finally {
      late.resolve()
    }
    await expect.poll(() => delivered).toBe(true)
    await expect(detail('Contents differ')).toHaveCount(0)
    await expect(button(check)).toBeVisible()
    await click('Check contents: .hidden')
    await expect(detail('Contents match')).toBeVisible()
    assert.deepEqual(checks, [200, 200, 200])
    await click('Check again: .hidden')
    await expect(detail('Could not verify')).toBeVisible()
    await expect(detail('Contents match')).toHaveCount(0)
    await click('Compare again')
    await expect(detail('Could not verify')).toHaveCount(0)
    await expect(detail('Access to compare files was denied.')).toBeVisible()
    await expect(detail('Missing')).toHaveCount(0)
    await expect(detail('4 → 4 bytes')).toHaveCount(0)
    try {
      await trigger.press('Enter')
      await expect.poll(() => received.length).toBe(3)
      await click('Cancel comparison')
      await expect(detail('Comparison cancelled.')).toBeVisible()
      await trigger.press('Enter')
      await expect.poll(() => received.length).toBe(4)
      await click('Up one folder')
      await click('Pages')
      await expect(trigger).toBeVisible()
    } finally {
      held.resolve()
    }
    await expect.poll(() => finished.length).toBe(4)
    await expect(detail('Same size')).toHaveCount(0)
    await trigger.press('Enter')
    await expect(detail('Same size')).toHaveCount(100)
    await click('Next page')
    await expect(trigger).toBeVisible()
    await expect(detail('Same size')).toHaveCount(0)
    assert.equal(received.length, 5)
    await trigger.press('Enter')
    await expect(detail('1 → 2 bytes')).toBeVisible()
    await page.locator('usecloud-backup-v0-16-0').evaluate((el) => {
      el.host = { version: 1, styles: ['/backup/style.css'], permissions: ['background.run'] }
    })
    await expect(detail('1 → 2 bytes')).toHaveCount(0)
    await expect(trigger).toHaveCount(0)
    await expect(button('Compare again')).toHaveCount(0)
    assert.deepEqual(received, [200, 403, 200, 200, 200, 200])
    assert.deepEqual(checks, [200, 200, 200, 200])
    console.error(
      'Protected content UI: 4 explicit requests, late cancellation, different, match, unknown',
    )
    page.off('request', onRequest)
    page.off('download', onDownload)
    assert.deepEqual(transfers, [])
    console.error('Protected comparison: 6 explicit requests, 2 late replies, 2 pages')
  }
  return { respond, content, run }
}
