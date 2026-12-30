import './resource-sample'

import { expect, test } from '@playwright/test'

import { preparePage } from './helpers'

test('resource requests follow visible consumers across Home and Store', async ({ page }) => {
  await preparePage(page, 'dark')
  let requests = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1/system/resources') requests++
  })
  await page.clock.install()
  await page.goto('/')
  await expect(page.getByRole('meter')).toBeVisible()
  const idle = async () => {
    const start = requests
    await page.clock.runFor(11_000)
    expect(requests).toBe(start)
  }
  await idle()
  expect(requests).toBe(0)
  const disclosure = page.getByText('Technical details', { exact: true })
  await disclosure.click()
  await expect.poll(() => requests).toBe(1)
  const timeline = page.getByRole('region', { name: 'Resource timeline' })
  if ((page.viewportSize()?.width ?? 0) < 600) {
    const storage = page.getByRole('heading', { name: 'Storage', exact: true })
    await expect(timeline).toBeVisible()
    expect((await timeline.boundingBox())!.y).toBeGreaterThan((await storage.boundingBox())!.y)
  } else {
    await expect(timeline).toHaveCount(0)
    await expect(
      page.getByText('For a CPU & RAM timeline, open System resources in the top bar.'),
    ).toBeVisible()
  }
  expect(requests).toBe(1)
  await disclosure.click()
  await idle()
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Store' })
    .click()
  // Compact chrome exposes no resource trigger; verify Store also stays idle there.
  await idle()
  if ((page.viewportSize()?.width ?? 0) < 600) {
    await expect(page.getByRole('button', { name: 'System resources' })).toHaveCount(0)
    return
  }
  const trigger = page.getByRole('button', { name: 'System resources' })
  for (let i = 0; i < 35 && !(await trigger.evaluate((el) => el.matches(':focus'))); i++) {
    await page.keyboard.press('Tab')
  }
  await expect(trigger).toBeFocused()
  for (let i = 0; i < 2; i++) {
    const before = requests
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'System resources' })).toBeVisible()
    await page.clock.runFor(11_000)
    await expect.poll(() => requests).toBeGreaterThan(before)
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await idle()
  }
})
