import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, type Page } from '@playwright/test'
type Capture = (name: string) => Promise<void>
export async function cancelStop(page: Page, capture: Capture) {
  const stop = page.getByRole('button', { name: 'Stop example-container', exact: true })
  await stop.press('Enter')
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  await expect(cancel).toBeFocused()
  await capture('confirmation')
  await page.keyboard.press('Escape')
  await expect(stop).toBeFocused()
  const more = page.getByRole('button', { name: 'More actions for example-container' })
  for (const key of ['Escape', 'Enter']) {
    await more.press('Enter')
    await page.getByRole('menuitem', { name: 'Restart' }).press('Enter')
    await expect(cancel).toBeFocused()
    if (key === 'Escape') await capture('restart')
    await page.keyboard.press(key)
    await expect(more).toBeFocused()
  }
}
export async function confirmStop(page: Page, capture: Capture) {
  const stop = page.getByRole('button', { name: 'Stop example-container', exact: true })
  let calls = 0
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/apps/containers/containers/container-123/stop', async (route) => {
    expect(route.request().method()).toBe('POST')
    calls++
    await delayed
    return route.fulfill({ status: 204 })
  })
  await stop.press('Enter')
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Confirm stop' })).toBeFocused()
  await page.keyboard.press('Enter')
  try {
    await expect(stop).toBeDisabled()
    await expect(page.getByRole('group', { name: 'Actions for example-container' })).toBeFocused()
    await capture('pending')
    await page.getByRole('link', { name: 'Back to containers' }).click()
    await expect(stop).toBeDisabled()
    await page.getByRole('link', { name: 'View details for example-container' }).click()
    await expect(page.getByRole('link', { name: 'Back to containers' })).toBeVisible()
    await expect(stop).toBeDisabled()
  } finally {
    release()
  }
  await expect(page.getByText('Last request accepted: stop.')).toBeVisible()
  expect(calls).toBe(1)
  await capture('result')
}

export function createCapture(page: Page, project: string, theme: string) {
  const capture = async (name: string) => {
    const output = process.env.CONTAINERS_BROWSER_EVIDENCE
    if (!output) return
    await mkdir(output, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: join(output, project + '-' + theme + '-' + name + '.png'),
    })
  }
  return capture
}

export async function checkLogRecovery(page: Page, capture: Capture) {
  const pattern = '**/api/apps/containers/containers/container-123/logs?*'
  await page.route(pattern, (route) =>
    route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } }),
  )
  const refresh = page.getByRole('button', { name: 'Refresh logs' })
  await refresh.click()
  await expect(page.getByText(/Refresh failed. Showing saved logs/)).toBeVisible()
  await expect(page.getByText(/listening on port 80/)).toBeVisible()
  await capture('stale-logs')
  await page.unroute(pattern)
  await refresh.click()
  await expect(page.getByText(/Refresh failed. Showing saved logs/)).toHaveCount(0)
}

export async function checkStatsRecovery(page: Page, capture: Capture) {
  const pattern = '**/api/apps/containers/containers/container-123/stats'
  const metric = page.getByRole('region', { name: 'Container stats' }).getByText(/3\.2/)
  await expect(metric).toBeVisible()
  await page.route(pattern, (route) =>
    route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } }),
  )
  const refresh = page.getByRole('button', { name: 'Refresh stats' })
  const stale = page.getByText(/Refresh failed. Showing saved stats/)
  await refresh.click()
  await expect(stale).toBeVisible()
  await expect(metric).toBeVisible()
  await capture('stale-stats')
  await page.unroute(pattern)
  const recovered = page.waitForResponse(
    (response) => response.url().endsWith('/container-123/stats') && response.ok(),
  )
  await refresh.click()
  await recovered
  await expect(stale).toHaveCount(0)
  await expect(metric).toBeVisible()
}
