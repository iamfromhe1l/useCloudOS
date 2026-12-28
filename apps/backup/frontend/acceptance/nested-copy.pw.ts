import { createHash } from 'node:crypto'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { openSnapshot } from './nested-fixture'
const source = 'Documents/Scans/Receipt.pdf'
const target = 'Recovered/Receipt copy.pdf'
const bytes = Buffer.from('123')
const hash = createHash('sha256').update('usecloud-copy-v1\0').update(bytes).digest('hex')
export async function openReview(page: Page, theme: 'dark' | 'light') {
  const { calls, check } = await openSnapshot(page, theme)
  const flow = { mode: 'normal' }
  await page.route('**/api/apps/backup/restore?*', (r) => {
    expect(r.request().method()).toBe('GET')
    expect(Object.fromEntries(new URL(r.request().url()).searchParams)).toEqual({
      plan: 'family',
      snapshot: 'fixture-snapshot',
      source: 'Documents',
      copy: 'entry',
      file: '.',
      entry: 'Scans/Receipt.pdf',
      size: '3',
      revision: 'a'.repeat(64),
    })
    calls.push('read')
    for (const header of [
      'range',
      'if-none-match',
      'if-modified-since',
      'if-match',
      'if-range',
      'if-unmodified-since',
    ])
      expect(r.request().headers()[header]).toBeUndefined()
    if (flow.mode === 'revoked') return r.fulfill({ status: 403 })
    if (flow.mode === 'stale') return r.fulfill({ status: 409 })
    return r.fulfill({
      body: bytes,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': '3',
        'X-Usecloud-Copy-SHA256': flow.mode === 'damaged' ? 'b'.repeat(64) : hash,
      },
    })
  })
  await page.route('**/api/apps/files/restore-copy?*', (r) => {
    const req = r.request()
    expect(req.method()).toBe('POST')
    const query = new URL(req.url()).searchParams
    const mode = query.get('mode')!
    expect(Object.fromEntries(query)).toEqual({ source, target, mode })
    calls.push(mode)
    if (mode === 'preview') {
      expect(req.postDataBuffer()?.length ?? 0).toBe(0)
      if (flow.mode === 'collision') return r.fulfill({ status: 409 })
      if (flow.mode === 'denied') return r.fulfill({ status: 403 })
      return r.fulfill({ json: { source, target } })
    }
    expect(mode).toBe('create')
    expect(req.headers()['x-usecloud-copy-sha256']).toBe(hash)
    expect(req.postDataBuffer()).toEqual(bytes)
    if (flow.mode === 'lost') return r.abort()
    return r.fulfill({ status: 201 })
  })
  const trigger = page.getByRole('button', { name: 'Restore as a copy: Receipt.pdf' })
  await expect(trigger).toBeVisible()
  await expect(page.getByRole('button', { name: /copy: Video/ })).toHaveCount(0)
  const region = page.getByRole('region', { name: 'Restore as a copy' })
  const button = (name: string) => region.getByRole('button', { name, exact: true })
  async function edit() {
    await trigger.press('Enter')
    const folder = region.getByLabel('Existing Shared folder')
    await expect(folder).toBeFocused()
    await folder.fill('Recovered')
    await region.getByLabel('New file name').fill('Receipt copy.pdf')
  }
  return { calls, flow, trigger, region, button, edit, check }
}
for (const theme of ['dark', 'light'] as const)
  test('nested copy ' + theme, async ({ page }, info) => {
    const { calls, flow, trigger, region, button, edit, check } = await openReview(page, theme)
    async function shot(label: string) {
      await page.screenshot({ path: info.outputPath(label + '.png'), animations: 'disabled' })
      expect(
        (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
          ['serious', 'critical'].includes(v.impact ?? ''),
        ),
      ).toEqual([])
    }
    await shot('entry')
    await check.press('Space')
    await edit()
    await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot('edit')
    expect(calls).toEqual([])
    for (const mode of ['denied', 'collision']) {
      flow.mode = mode
      await button('Review copy').press('Enter')
      await expect(region.getByRole('alert')).toContainText(
        mode === 'denied' ? 'write access' : 'already uses',
      )
      await expect(button('Confirm and create copy')).toHaveCount(0)
    }
    flow.mode = 'normal'
    await button('Review copy').press('Enter')
    await expect(button('Confirm and create copy')).toBeVisible()
    await expect(region).toContainText(source)
    await expect(region).toContainText(target)
    await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot('preview')
    expect(calls).toEqual(['preview', 'preview', 'preview'])
    await button('Confirm and create copy').press('Enter')
    await expect(region.getByRole('status')).toContainText('Copy created')
    await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot('created')
    expect(calls.slice(3)).toEqual(['read', 'create'])
    await button('Close copy review').press('Enter')
    await expect(trigger).toBeFocused()
    await expect(check).toBeChecked()
    await check.press('Space')
    await edit()
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    expect(await region.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    await shot('root200')
    await page.evaluate(() => {
      document.documentElement.style.fontSize = ''
    })
    for (const mode of ['stale', 'revoked', 'damaged', 'lost']) {
      flow.mode = mode
      await button('Review copy').press('Enter')
      await button('Confirm and create copy').press('Enter')
      await expect(region.getByRole('alert')).toContainText(
        mode === 'lost' ? 'not confirmed' : 'Nothing was sent',
      )
    }
    await expect(button('Confirm and create copy')).toHaveCount(0)
    await expect(button('Review copy')).toHaveCount(0)
    expect(calls.slice(5)).toEqual([
      'preview',
      'read',
      'preview',
      'read',
      'preview',
      'read',
      'preview',
      'read',
      'create',
    ])
    await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await shot('uncertain')
  })
