import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
export const archive = 'Weekly archive complete'
export const long =
  'Folder shared with your household. '.repeat(7) + '[a.*] https://example.invalid/file'
export const rows = ['containers', 'backup', 'other'].map((appId, i) => ({
  id: 3 - i,
  appId,
  createdAt: '2026-10-14T18:0' + (4 - i) + ':00Z',
  message: i < 2 ? archive : long,
}))
export async function setup(page: Page, theme: string) {
  await preparePage(page, theme)
  const calls: string[] = []
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/')) writes.push(r.method())
  })
  const state = { status: 200, rows, gate: undefined as Promise<void> | undefined }
  await page.route('**/api/v1/notifications', async (route) => {
    const req = route.request()
    calls.push(req.method() + ' ' + new URL(req.url()).pathname + new URL(req.url()).search)
    const { status, rows, gate } = state
    await gate
    await route.fulfill({
      status,
      json: status === 200 ? { notifications: rows } : { error: { message: 'private diagnostic' } },
    })
  })
  await page.goto('/')
  const open = page.getByRole('button', { name: 'Open control center' })
  await open.press('Enter')
  const panel = page.getByRole('region', { name: 'Notifications' })
  await expect(panel.getByText(archive)).toHaveCount(2)
  return { panel, state, calls, open, writes }
}
export const get = 'GET /api/v1/notifications'
test('Notification delayed admin refresh must recheck the browser session', async ({ page }) => {
  const { panel, state, calls, writes } = await setup(page, 'light')
  let release!: () => void
  state.gate = new Promise<void>((done) => {
    release = done
  })
  state.rows = [{ ...rows[0]!, message: 'ADMIN_ONLY' }]
  const started = page.waitForRequest('**/api/v1/notifications')
  await panel.getByRole('button', { name: 'Refresh notifications' }).press('Enter')
  await started
  await page.route('**/api/v1/session', (r) => r.fulfill({ json: { id: 'member', role: 'user' } }))
  release()
  await expect(panel.getByText(/Loading notifications/)).toHaveCount(0)
  await expect(panel.getByText('ADMIN_ONLY')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Retry notifications' })).toBeFocused()
  expect(calls).toEqual([get, get])
  expect(writes).toEqual([])
})

for (const theme of ['dark', 'light']) {
  test('Notification same session retains filters and focus ' + theme, async ({ page }) => {
    await page.clock.install()
    const { panel, calls } = await setup(page, theme)
    const search = panel.getByRole('searchbox')
    await panel.getByRole('combobox').selectOption('other')
    await search.fill('[A.*]')
    await panel.getByRole('button', { name: 'Full message' }).press('Enter')
    await search.focus()
    for (const move of [false, true]) {
      let release!: () => void
      const gate = new Promise<void>((done) => {
        release = done
      })
      await page.route(
        '**/api/v1/session',
        async (r) => {
          await gate
          await r.fallback()
        },
        { times: 1 },
      )
      await page.clock.fastForward(60001)
      await expect(panel.getByText(/Loading notifications/)).toBeVisible()
      await expect(panel.getByRole('listitem')).toHaveCount(0)
      const close = page.getByRole('button', { name: 'Close control center' })
      if (move) await close.focus()
      release()
      await expect(search).toHaveValue('[A.*]')
      await expect(panel.getByRole('combobox')).toHaveValue('other')
      await expect(panel.getByRole('listitem')).toHaveCount(1)
      await expect(panel.getByText(long)).toBeVisible()
      await expect(move ? close : search).toBeFocused()
    }
    expect(calls).toEqual([get])
  })
}

test('Notification mixed text preserves order and clearly identifies missing text', async ({
  page,
}, info) => {
  const { panel, state, calls, writes } = await setup(page, 'light')
  state.rows = [
    rows[0]!,
    { ...rows[1]!, message: '   \t\n'.repeat(30) },
    { ...rows[2]!, message: 'Last event' },
  ]
  await panel.getByRole('button', { name: 'Refresh notifications' }).press('Enter')
  await expect(panel.getByRole('listitem')).toContainText([
    archive,
    'No message text',
    'Last event',
  ])
  await expect(panel.getByText(/3 of 3/)).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Full message' })).toHaveCount(0)
  await panel.getByText('No message text').scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('mixed.png') })
  expect(calls).toEqual([get, get])
  expect(writes).toEqual([])
})
