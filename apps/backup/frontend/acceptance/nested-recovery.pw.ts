import { createHash } from 'node:crypto'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { report, setup } from './diff-fixture'

async function start(page: Page, theme: 'light' | 'dark') {
  const { region, button, choose, calls } = await setup(page, theme)
  const flow = { state: 'normal', snapshot: 'spring' }
  const events: string[] = []
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const bytes = () => Buffer.alloc(25, flow.snapshot === 'spring' ? 65 : 66)
  const hash = () => createHash('sha256').update('usecloud-copy-v1\0').update(bytes()).digest('hex')
  await page.route('**/api/apps/backup/restore?*browse=*', (r) =>
    r.fulfill({ json: { entries: [{ name: 'Plan.txt', size: 25, directory: false }] } }),
  )
  await page.route('**/api/apps/backup/restore?*copy=entry*', async (r) => {
    const req = r.request()
    events.push('read')
    expect(req.method()).toBe('GET')
    expect(Object.fromEntries(new URL(req.url()).searchParams)).toEqual({
      plan: 'family',
      snapshot: flow.snapshot,
      source: 'Documents',
      entry: 'Notes/Plan.txt',
      file: '.',
      copy: 'entry',
      size: '25',
      revision: flow.snapshot === 'spring' ? report.fromRevision : report.toRevision,
    })
    if (flow.state === 'deny') return r.fulfill({ status: 403 })
    if (flow.state === 'read') await held
    return r.fulfill({
      body: bytes(),
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': '25',
        'X-Usecloud-Copy-SHA256': hash(),
      },
    })
  })
  await page.route('**/api/apps/files/restore-copy?*', async (r) => {
    const req = r.request(),
      query = new URL(req.url()).searchParams,
      mode = query.get('mode')!
    events.push(mode)
    const paths = { source: 'Documents/Notes/Plan.txt', target: 'Recovered/Restored-Plan.txt' }
    expect(req.method()).toBe('POST')
    expect(Object.fromEntries(query)).toEqual({ ...paths, mode })
    if (mode === 'preview') {
      expect(req.postData()).toBeNull()
      return flow.state === 'collision' ? r.fulfill({ status: 409 }) : r.fulfill({ json: paths })
    }
    expect(mode).toBe('create')
    expect(req.postDataBuffer()).toEqual(bytes())
    expect(req.headers()['x-usecloud-copy-sha256']).toBe(hash())
    if (flow.state === 'write') {
      await held
      return r.abort()
    }
    return r.fulfill({ status: flow.state === 'refused' ? 403 : 201 })
  })
  await choose()
  await button('Compare').press('Enter')
  const row = region.getByRole('listitem').filter({ hasText: 'Notes/Plan.txt' })
  const from = row.getByRole('button', { name: /From version/ })
  const to = row.getByRole('button', { name: /To version/ })
  await expect(from).toBeVisible()
  const editor = page.getByRole('region', { name: 'Restore as a copy' })
  const folder = editor.getByLabel('Existing Shared folder')
  async function edit() {
    await (flow.snapshot === 'spring' ? from : to).press('Enter')
    await expect(folder).toBeFocused()
    await folder.fill('Recovered')
  }
  return { button, region, calls, events, flow, edit, from, to, editor, release }
}
for (const theme of ['dark', 'light'] as const)
  test('choose either saved version without browsing or replay ' + theme, async ({ page }) => {
    const { button, region, calls, events, flow, edit, from, to, editor } = await start(page, theme)
    const rows = region.getByRole('listitem')
    await expect(rows.filter({ hasText: 'Inbox' }).getByRole('button')).toHaveCount(1)
    await expect(rows.filter({ hasText: 'Empty' }).getByRole('button')).toHaveCount(0)
    const browser = button('Restore as a copy: Plan.txt')
    await page.getByRole('button', { name: 'Notes', exact: true }).press('Enter')
    await browser.press('Enter')
    await expect(from).toBeDisabled()
    await button('Close copy review').press('Enter')
    await expect(browser).toBeFocused()
    for (const [i, trigger] of [from, to].entries()) {
      flow.snapshot = i ? 'autumn' : 'spring'
      await edit()
      await expect(editor).toContainText(flow.snapshot)
      await expect(browser).toBeDisabled()
      await expect(editor).toHaveCount(1)
      expect(events).toHaveLength(i * 3)
      await button('Review copy').press('Enter')
      const confirm = button('Confirm and create copy')
      await expect(confirm).toBeEnabled()
      expect(events.slice(i * 3)).toEqual(['preview'])
      if (!i)
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          ).violations,
        ).toEqual([])
      await confirm.press('Enter')
      await expect(editor.getByText(/Copy created in Shared/)).toBeVisible()
      await button('Close copy review').press('Enter')
      await expect(trigger).toBeFocused()
      expect(events.slice(i * 3)).toEqual(['preview', 'read', 'create'])
    }
    expect(calls).toHaveLength(1)
  })
test('collision, revoked read and refused write never claim a copy', async ({ page }) => {
  const { button, edit, flow, events, editor } = await start(page, 'dark')
  await edit()
  for (const state of ['collision', 'deny', 'refused']) {
    flow.state = state
    await button('Review copy').press('Enter')
    if (state !== 'collision') await button('Confirm and create copy').press('Enter')
    await expect(editor.getByRole('alert')).toContainText(
      state === 'collision'
        ? 'already uses'
        : state === 'deny'
          ? 'Nothing was sent'
          : 'write access',
    )
  }
  expect(events).toEqual(['preview', 'preview', 'read', 'preview', 'read', 'create'])
  await expect(editor.getByText(/Copy created in Shared/)).toHaveCount(0)
})
for (const phase of ['read', 'write'])
  test('interrupt ' + phase + ' on pair change', async ({ page }) => {
    const { button, edit, events, flow, release } = await start(page, 'light')
    flow.state = phase
    await edit()
    await button('Review copy').press('Enter')
    await button('Confirm and create copy').press('Enter')
    await expect.poll(() => events.length).toBe(phase === 'read' ? 2 : 3)
    if (phase === 'read') await button('Cancel').press('Enter')
    await page.getByLabel('From snapshot').selectOption('')
    release()
    const warning = page.getByText(/Check Files before trying again/)
    if (phase === 'write') {
      await expect(warning).toBeInViewport()
      await button('Close comparison').press('Enter')
      await page.getByLabel('Backup date').selectOption('spring')
      await expect(warning).toBeInViewport()
      await button('I checked Files').press('Enter')
    }
    await expect(warning).toHaveCount(0)
    await expect(button('Confirm and create copy')).toHaveCount(0)
    expect(events.filter((e) => e === 'create')).toHaveLength(phase === 'read' ? 0 : 1)
  })
test('an updated From revision clears review and restores focus without reading bytes', async ({
  page,
}) => {
  const { edit, button, events, editor } = await start(page, 'dark')
  await edit()
  await button('Review copy').press('Enter')
  const confirm = button('Confirm and create copy')
  await confirm.focus()
  await page.route('**/api/apps/backup/state?*', (route) => {
    if (new URL(route.request().url()).searchParams.get('plan') !== 'family')
      return route.fallback()
    return route.fulfill({
      json: {
        id: 'family',
        name: 'Family documents',
        source: 'Documents',
        sourceKind: 'directory',
        destination: 'media',
        entryCopyPoints: [
          { snapshot: 'autumn', revision: report.toRevision },
          { snapshot: 'spring', revision: 'e'.repeat(64) },
        ],
        jobs: [
          { snapshot: 'autumn', time: '2026-10-03T10:00:00Z', kind: 'backup', status: 'succeeded' },
          { snapshot: 'spring', time: '2026-03-01T10:10:00Z', kind: 'backup', status: 'succeeded' },
        ],
      },
    })
  })
  await expect(editor).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Restore points', exact: true })).toBeFocused()
  await expect(button('Compare snapshots')).toBeVisible()
  expect(events).toEqual(['preview'])
})
