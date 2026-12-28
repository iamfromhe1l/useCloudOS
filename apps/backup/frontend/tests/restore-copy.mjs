import { createHash } from 'node:crypto'

import { expect } from '@playwright/test'

export async function restoreCopy(page, fixture, sections, runAxe, screenshots, layout, theme) {
  const point = {
    kind: 'backup',
    status: 'succeeded',
    snapshot: 'snap-old',
    time: '2026-01-01T00:00:00Z',
  }
  const saved = {
    name: 'Notes',
    source: 'notes.txt',
    sourceKind: 'file',
    jobs: [{ ...point, snapshot: 'legacy', time: '2025-01-01T00:00:00Z' }, point],
    copySnapshots: ['snap-old'],
  }
  const target = 'Recovered/Restored-notes.txt'
  const bytes = Buffer.from([1, 0, 255])
  const digest = createHash('sha256').update('usecloud-copy-v1\0').update(bytes).digest('hex')
  let mode = 'unavailable'
  let reads = 0
  let writes = 0
  const calls = []
  await page.route(fixture + '/api/apps/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname === '/api/apps/backup/state')
      return route.fulfill({
        json: url.searchParams.has('plans')
          ? { plans: [{ id: 'fixture-plan', name: saved.name, source: saved.source }] }
          : saved,
      })
    if (url.pathname === '/api/apps/backup/restore') {
      expect(req.method()).toBe('GET')
      expect(Object.fromEntries(url.searchParams)).toEqual({
        plan: 'fixture-plan',
        source: saved.source,
        snapshot: point.snapshot,
        copy: '1',
      })
      reads++
      return route.fulfill({
        body: bytes,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(bytes.length),
          'X-Usecloud-Copy-SHA256': digest,
        },
      })
    }
    if (url.pathname !== '/api/apps/files/restore-copy') return route.fallback()
    expect(req.method()).toBe('POST')
    expect(url.searchParams.get('source')).toBe(saved.source)
    expect(url.searchParams.get('target')).toBe(target)
    const action = url.searchParams.get('mode')
    calls.push(action)
    if (action === 'preview') {
      expect(req.postDataBuffer()?.length ?? 0).toBe(0)
      if (mode === 'unavailable') return route.fulfill({ status: 403 })
      if (mode === 'collision') return route.fulfill({ status: 409 })
      return route.fulfill({ json: { source: saved.source, target } })
    }
    expect(action).toBe('create')
    expect(req.postDataBuffer()).toEqual(bytes)
    expect(req.headers()['x-usecloud-copy-sha256']).toBe(digest)
    writes++
    if (mode === 'offline') return route.abort()
    return route.fulfill({ status: mode === 'denied' ? 403 : 201 })
  })
  await page.goto(fixture)
  await sections.getByRole('button', { name: 'Restore', exact: true }).press('Enter')
  const select = page.getByLabel('Backup date')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const trigger = button('Restore as a copy')
  await select.selectOption('legacy')
  await expect(trigger).toHaveCount(0)
  await select.selectOption(point.snapshot)
  await trigger.press('Enter')
  const folder = page.getByLabel('Existing Shared folder')
  await expect(folder).toBeFocused()
  await folder.fill('../escape')
  const preview = button('Review copy')
  await preview.press('Enter')
  const region = page.getByRole('region', { name: 'Restore as a copy' })
  await expect(region.getByRole('alert')).toContainText('different file path')
  expect(calls).toEqual([])
  await folder.fill('Recovered')
  await preview.press('Enter')
  const accessMessage =
    'Check that your Files version supports restoring copies and you have write access to this Shared folder.'
  await expect(region.getByRole('alert')).toHaveText(accessMessage)
  await expect(button('Confirm and create copy')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Download restored file' })).toBeVisible()
  expect(calls).toEqual(['preview'])
  expect(reads).toBe(0)
  expect(writes).toBe(0)
  if (screenshots) {
    await region.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.screenshot({
      path: screenshots + '/restore-copy-unavailable-' + layout + '-' + theme + '.png',
    })
  }
  mode = 'collision'
  await preview.press('Enter')
  await expect(region.getByRole('alert')).toContainText('already uses')
  for (const action of ['denied', 'offline', 'saved']) {
    mode = action
    await preview.press('Enter')
    const confirm = button('Confirm and create copy')
    await expect(confirm).toBeEnabled()
    await expect(region).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(confirm).toBeFocused()
    const details = region.getByText('Snapshot and transfer details')
    await details.press('Enter')
    await expect(region.getByText('Snapshot: snap-old')).toBeVisible()
    await expect(region.getByText('Plan: fixture-plan')).toBeVisible()
    await details.press('Enter')
    await expect(region.getByText('Existing files cannot be replaced.')).toBeVisible()
    await expect(region.getByText('Up to 8 MiB')).toBeVisible()
    await page.keyboard.press('Shift+Tab')
    await expect(button('Close copy review')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(button('Change destination')).toBeFocused()
    await expect(region.getByText(target)).toBeVisible()
    expect(reads).toBe(writes)
    await page.keyboard.press('Shift+Tab')
    await expect(confirm).toBeFocused()
    if (mode === 'denied') {
      expect(reads).toBe(0)
      await region.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await runAxe(page)
      if (screenshots)
        await page.screenshot({
          path: screenshots + '/restore-copy-' + layout + '-' + theme + '.png',
        })
    }
    if (mode === 'denied' && layout === 'compact') {
      await page.evaluate(() => {
        globalThis.document.documentElement.style.fontSize = '200%'
      })
      await confirm.scrollIntoViewIfNeeded()
      await expect(confirm).toBeInViewport()
      expect(await region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      if (screenshots)
        await page.screenshot({ path: screenshots + '/restore-copy-zoom-' + theme + '.png' })
      await page.evaluate(() => {
        globalThis.document.documentElement.style.fontSize = ''
      })
    }
    await confirm.press('Enter')
    if (mode === 'saved') await expect(region.getByRole('status')).toContainText('Copy created')
    else
      await expect(region.getByRole('alert')).toContainText(
        mode === 'denied' ? accessMessage : 'not confirmed',
      )
    await expect(confirm).toHaveCount(0)
    await button('Close copy review').press('Enter')
    await expect(trigger).toBeFocused()
    if (mode === 'offline') {
      await expect(page.getByText(/Check Files before trying again/)).toBeInViewport()
      await button('I checked Files').press('Enter')
    } else await expect(button('I checked Files')).toHaveCount(0)
    if (mode !== 'saved') await trigger.press('Enter')
  }
  expect(calls).toEqual([
    'preview',
    'preview',
    'preview',
    'create',
    'preview',
    'create',
    'preview',
    'create',
  ])
  expect(writes).toBe(3)
  expect(reads).toBe(3)
}
