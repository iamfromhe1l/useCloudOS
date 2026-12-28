import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { ApplicationElement } from '@usecloud/app-sdk'

test('reviews a mixed Shared move and reports collisions without overwriting', async ({
  page,
  colorScheme,
}, info) => {
  const entries = ['Archive', 'Receipts', 'Notes.txt'].map((name, i) => ({
    name,
    path: name,
    kind: i === 2 ? 'file' : 'directory',
    size: 12,
    modifiedAt: '2024-01-02T00:00:00Z',
  }))
  const writes: unknown[] = []
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() === 'GET') {
      if (url.pathname.endsWith('/root'))
        return route.fulfill({
          json: {
            name: 'Shared storage',
            writable: true,
            availableBytes: 1024,
            totalBytes: 2048,
            maxUploadBytes: 1024,
          },
        })
      const list = url.searchParams.get('path') ? [] : entries
      return route.fulfill({ json: { entries: list, total: list.length, offset: 0, limit: 100 } })
    }
    expect(url.pathname).toBe('/api/apps/files/move')
    const body = route.request().postDataJSON()
    writes.push(body)
    if (body.source === 'Receipts')
      return route.fulfill({ status: 409, json: { error: { code: 'ALREADY_EXISTS' } } })
    entries.pop()
    return route.fulfill({ status: 204 })
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Select items')).toBeEnabled()
  for (const name of ['Select items', 'Receipts', 'Notes.txt', 'Move to…'])
    await button(name).press('Enter')
  const modal = page.getByRole('dialog', { name: 'Move selected items' })
  const action = (name: string) => modal.getByRole('button', { name, exact: true })
  await expect(action('Cancel')).toBeFocused()
  await expect(action('Review move here')).toBeDisabled()
  await action('Archive').press('Enter')
  await expect(action('Review move here')).toBeEnabled()
  await action('Review move here').press('Enter')
  await expect(modal.getByText('To: Shared storage / Archive')).toBeVisible()
  expect(writes).toEqual([])
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await page.keyboard.press('Tab')
  await expect(action('Cancel')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(action('Move 2 items')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(modal.getByRole('status')).toHaveText('1 of 2 moved')
  await expect(modal.getByText('Skipped — name already exists')).toBeVisible()
  await expect(modal.getByText('Moved', { exact: true })).toBeVisible()
  expect(writes).toEqual(
    ['Receipts', 'Notes.txt'].map((source) => ({ source, target: 'Archive/' + source })),
  )
  if (process.env.FILES_MOVE_EVIDENCE)
    await page.screenshot({
      path: process.env.FILES_MOVE_EVIDENCE + '/' + info.project.name + '.png',
    })
  await page.keyboard.press('Escape')
  await expect(button('Select items')).toBeFocused()
  await expect(button('Notes.txt')).toHaveCount(0)
})

for (const scenario of [
  'read-only',
  'access changed',
  'response lost',
  'permission revoked',
  'route changed',
  'unmount',
]) {
  test('Shared move stops safely: ' + scenario, async ({ page, colorScheme }) => {
    let writable = true
    const writes: string[] = []
    await page.route('**/api/apps/files/**', async (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() !== 'GET') {
        writes.push(url.pathname)
        if (scenario === 'unmount') {
          await page.locator('usecloud-files-v0-7-0').evaluate((element) => element.remove())
          return route.fulfill({ status: 204 })
        }
        if (scenario === 'permission revoked' || scenario === 'route changed') {
          // Hold the first POST while the shell updates the mounted element.
          if (writes.length === 1)
            await page.locator('usecloud-files-v0-7-0').evaluate((element, reason) => {
              const app = element as ApplicationElement
              app.host =
                reason === 'permission revoked'
                  ? { ...app.host, permissions: ['storage.shared.read'] }
                  : { ...app.host, route: '/other' }
            }, scenario)
          return route.fulfill({ status: 204 })
        }
        return route.abort('failed')
      }
      if (url.pathname.endsWith('/root'))
        return route.fulfill({
          json: {
            name: 'Shared storage',
            writable,
            availableBytes: 1024,
            totalBytes: 2048,
            maxUploadBytes: 1024,
          },
        })
      const entries = url.searchParams.get('path')
        ? []
        : ['Archive', 'One', 'Two'].map((name, i) => ({
            name,
            path: name,
            kind: i ? 'file' : 'directory',
            size: 12,
            modifiedAt: '2024-01-02T00:00:00Z',
          }))
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    })
    await page.goto(
      '/e2e/fixture.html?theme=' + colorScheme + (scenario === 'read-only' ? '&readonly' : ''),
    )
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    for (const name of ['Select items', 'One', 'Two']) await button(name).click()
    if (scenario === 'read-only') {
      await expect(button('Move to…')).toHaveCount(0)
      expect(writes).toEqual([])
      return
    }
    await button('Move to…').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Archive' }).click()
    await button('Review move here').click()
    writable = scenario !== 'access changed'
    const aborted =
      scenario === 'unmount'
        ? page.waitForEvent('requestfailed', (req) => req.url().endsWith('/move'))
        : undefined
    await button('Move 2 items').click()
    if (aborted) {
      await aborted
      await expect(page.locator('usecloud-files-v0-7-0')).toHaveCount(0)
      expect(writes).toEqual(['/api/apps/files/move'])
      return
    }
    if (scenario === 'permission revoked' || scenario === 'route changed') {
      await expect(dialog.getByRole('status')).toHaveText('1 of 2 moved')
      await expect(dialog.getByText('Not attempted')).toBeVisible()
      await expect(dialog.getByRole('button', { name: 'Close' })).toBeVisible()
      expect(writes).toEqual(['/api/apps/files/move'])
      return
    }
    await expect(dialog.getByRole('status')).toHaveText('0 of 2 moved')
    await expect(dialog.getByText(writable ? /Outcome unknown/ : /Not moved/)).toBeVisible()
    await expect(dialog.getByText('Not attempted')).toBeVisible()
    expect(writes).toEqual(writable ? ['/api/apps/files/move'] : [])
  })
}

test('moving the last item up returns focus to search in the emptied folder', async ({
  page,
  colorScheme,
}) => {
  let moved = false
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() === 'POST') {
      expect(url.pathname).toBe('/api/apps/files/move')
      expect(route.request().postDataJSON()).toEqual({
        source: 'Work/Notes.txt',
        target: 'Notes.txt',
      })
      moved = true
      return route.fulfill({ status: 204 })
    }
    if (url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 1024,
          totalBytes: 2048,
          maxUploadBytes: 1024,
        },
      })
    const folder = {
      name: 'Work',
      path: 'Work',
      kind: 'directory',
      size: 0,
      modifiedAt: '2024-01-02T00:00:00Z',
    }
    const file = { ...folder, name: 'Notes.txt', path: 'Work/Notes.txt', kind: 'file' }
    const entries = url.searchParams.get('path') ? (moved ? [] : [file]) : [folder]
    return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Work').click()
  await expect(button('Notes.txt')).toBeVisible()
  for (const name of [
    'Select items',
    'Notes.txt',
    'Move to…',
    'Up one folder',
    'Review move here',
    'Move 1 item',
  ])
    await (
      name === 'Up one folder'
        ? page.getByRole('dialog').getByRole('button', { name })
        : button(name)
    ).click()
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('1 of 1 moved')
  await expect(button('Notes.txt')).toHaveCount(0)
  await button('Close').click()
  await expect(page.getByRole('textbox', { name: 'Search this folder' })).toBeFocused()
})
