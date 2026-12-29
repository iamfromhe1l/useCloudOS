import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import {
  base,
  details,
  empty,
  endpoint,
  left,
  right,
  sample,
  selectPair,
  summary,
} from './compare-fixture'

test('explicit comparison distinguishes same size and content, filters without more reads', async ({
  page,
  colorScheme,
}) => {
  const { calls, panel } = await details(page, colorScheme!)
  const queries: string[] = []
  await page.route(endpoint, (route) => {
    const req = route.request()
    expect(req.method()).toBe('GET')
    expect(req.postData()).toBeNull()
    const query = new URL(req.url()).search
    queries.push(query)
    return route.fulfill({
      json: query.endsWith('content') ? sample : { ...empty, summary: { ...summary, sameSize: 1 } },
    })
  })
  const { area, button, mode, check } = await selectPair(page)
  expect(queries).toEqual([])
  await expect(mode).not.toBeChecked()
  await check.press('Enter')
  await expect(area.getByText(/1 same size, content unchecked/)).toBeVisible()
  await expect(check).toBeFocused()
  await mode.press('Space')
  await expect(area.getByText(/content unchecked/)).toHaveCount(0)
  expect(queries).toEqual(['?left=Projects&right=Archive&hidden=0&mode=metadata'])
  await check.press('Enter')
  await expect(area.getByText('3 differences')).toBeVisible()
  await expect(area.getByText('Empty')).toBeVisible()
  await button('Content differs · 1').press('Enter')
  await expect(area.getByText('Empty')).toHaveCount(0)
  await expect(area.getByText('Notes/Trip to 京都.txt')).toBeVisible()
  expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  const scan = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(scan.violations).toEqual([])
  await button('Change folder').press('Enter')
  await expect(area.getByText('3 differences')).toHaveCount(0)
  expect(queries).toEqual([
    '?left=Projects&right=Archive&hidden=0&mode=metadata',
    '?left=Projects&right=Archive&hidden=0&mode=content',
  ])
  expect(calls.every((c) => c.method === 'GET')).toBe(true)
})
test('reverse order, empty, incomplete, denied and timeout clear results', async ({
  page,
  colorScheme,
}) => {
  await details(page, colorScheme!, right)
  let n = 0
  const echo = { ...base, left: right, right: left }
  const replies: [number, object, string][] = [
    [200, { ...empty, ...echo }, '0 differences'],
    [200, { ...echo, complete: false, reason: 'changed' }, 'Files changed'],
    [200, empty, 'unavailable'],
    [504, {}, 'Timed out'],
    [503, {}, 'unavailable'],
    [403, {}, 'Access denied'],
  ]
  await page.route(endpoint, (route) => {
    expect(new URL(route.request().url()).search).toBe(
      '?left=Archive&right=Projects&hidden=0&mode=metadata',
    )
    const [status, json] = replies[n++]!
    return route.fulfill({ status, json })
  })
  const { area, check } = await selectPair(page, left)
  for (const [, , message] of replies) {
    await check.press('Enter')
    await expect(area.getByRole('status')).toContainText(message)
    if (n > 1) await expect(area.getByText(/matching folders/)).toHaveCount(0)
  }
  expect(n).toBe(replies.length)
})
test('cancel, mode change and close discard delayed replies without replay', async ({
  page,
  colorScheme,
}) => {
  const { panel } = await details(page, colorScheme!)
  let n = 0,
    release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(endpoint, async (route) => {
    n++
    await held
    await route.fulfill({ json: empty })
  })
  const { check, area, button, mode } = await selectPair(page)
  await check.press('Enter')
  await expect.poll(() => n).toBe(1)
  await button('Cancel').press('Enter')
  await expect(area.getByRole('status')).toContainText('stopped')
  await check.press('Enter')
  await expect.poll(() => n).toBe(2)
  await mode.press('Space')
  await expect(button('Cancel')).toHaveCount(0)
  await check.press('Enter')
  await expect.poll(() => n).toBe(3)
  await panel.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  release()
  await expect(panel).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Actions for Projects', exact: true }),
  ).toBeFocused()
  expect(n).toBe(3)
})
test('honors hidden scope and discards the report on read revocation', async ({
  page,
  colorScheme,
}) => {
  const { panel } = await details(page, colorScheme!)
  await panel.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'View', exact: true }).press('Enter')
  await page.getByRole('menuitemcheckbox', { name: 'Show hidden files' }).press('Enter')
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  let n = 0
  await page.route(endpoint, (route) => {
    n++
    expect(new URL(route.request().url()).searchParams.get('hidden')).toBe('1')
    return route.fulfill({
      json: {
        ...empty,
        hidden: true,
        summary: { ...summary, onlyLeft: 1 },
        differences: [{ path: '.notes', status: 'onlyLeft', leftKind: 'file', leftSize: 1 }],
      },
    })
  })
  const { area, check } = await selectPair(page)
  await expect(area.getByText(/Includes hidden items/)).toBeVisible()
  await check.press('Enter')
  await expect(area.getByText('.notes')).toBeVisible()
  await page.locator('usecloud-files-v0-7-0').evaluate((host) => {
    const app = host as import('@usecloud/app-sdk').ApplicationElement
    app.host = { ...app.host, permissions: [] }
  })
  await expect(panel).toHaveCount(0)
  await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
  expect(n).toBe(1)
})
