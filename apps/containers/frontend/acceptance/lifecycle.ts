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
}
export async function confirmStop(page: Page, capture: Capture) {
  const stop = page.getByRole('button', { name: 'Stop example-container', exact: true })
  let calls = 0
  await page.route('**/api/apps/containers/containers/container-123/stop', (route) => {
    calls++
    return route.fulfill({ status: 204 })
  })
  await stop.click()
  await page.getByRole('button', { name: 'Confirm stop' }).click()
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
