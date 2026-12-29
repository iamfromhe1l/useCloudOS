import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { compareFixture } from './compare-fixture'

const name = 'Receipt.pdf'
const observedAt = '2026-10-14T20:43:00.123456789Z'
async function setup(page: Page, theme: 'light' | 'dark') {
  const { trigger, identity, button, calls } = await compareFixture(page, theme, true)
  const flow = { status: 'match', code: 200 }
  const requests: string[] = []
  const unexpected: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (
      r.method() !== 'GET' ||
      (url.pathname.startsWith('/api/apps/') &&
        !url.searchParams.has('compare') &&
        !url.pathname.endsWith('/state') &&
        !url.searchParams.has('browse'))
    )
      unexpected.push(r.method() + ' ' + url.pathname)
  })
  let release = () => {}
  const hold = new Promise<void>((done) => {
    release = done
  })
  await page.route('**/api/apps/backup/restore?*verify=*', async (route) => {
    const req = route.request()
    const params = new URL(req.url()).searchParams
    expect(req.method()).toBe('GET')
    expect(req.postData()).toBeNull()
    expect(params.size).toBe(9)
    expect(Object.fromEntries(params)).toEqual({
      ...identity,
      browse: '1',
      compare: '1',
      verify: name,
    })
    requests.push(req.url())
    const { status, code } = flow
    if (status === 'hold') await hold
    await route.fulfill({
      status: code,
      json:
        status === 'legacy'
          ? { entries: [] }
          : { ...identity, name, observedAt, status: status === 'hold' ? 'match' : status },
    })
  })
  await trigger.press('Enter')
  const check = button('Check contents: ' + name)
  await expect(check).toBeVisible()
  await expect(page.getByRole('button', { name: /Check contents/ })).toHaveCount(1)
  expect(calls).toHaveLength(1)
  expect(requests).toHaveLength(0)
  return { check, flow, trigger, button, requests, release, unexpected }
}

for (const theme of ['dark', 'light'] as const)
  test('content result ' + theme, async ({ page }, info) => {
    const { check, flow, button, requests, unexpected } = await setup(page, theme)
    const region = page.getByRole('region', { name: 'Snapshot contents' })
    const again = button('Check again: ' + name)
    async function capture(state: string) {
      await region
        .getByText(state === 'root200' ? 'Contents differ' : '3 → 3 bytes')
        .evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
      expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    }
    await capture('eligible')
    await check.press('Enter')
    await expect(again).toBeFocused()
    await expect(region.getByText('Contents match')).toBeVisible()
    await expect(region.locator('time')).toHaveAttribute('datetime', observedAt)
    await expect(region.getByText('Contents were not compared.')).toHaveCount(0)
    await capture('match')
    flow.status = 'different'
    await again.press('Enter')
    await expect(region.getByText('Contents differ')).toBeVisible()
    await capture('different')
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await capture('root200')
    flow.status = 'unknown'
    await again.press('Enter')
    await expect(region.getByText('Could not verify')).toBeVisible()
    await expect(region.getByText('Contents differ')).toHaveCount(0)
    flow.code = 403
    await again.press('Enter')
    await expect(button('Compare with Shared')).toBeFocused()
    await expect(region.getByText(/Access to compare files was denied/)).toBeVisible()
    await expect(region.getByText('3 → 3 bytes')).toHaveCount(0)
    expect(requests).toHaveLength(4)
    expect(unexpected).toEqual([])
  })
test('content cancel and selection discard delayed checks', async ({ page }) => {
  const { flow, check, button, requests, release, unexpected } = await setup(page, 'dark')
  flow.status = 'hold'
  await check.press('Enter')
  await expect.poll(() => requests.length).toBe(1)
  await button('Cancel check: ' + name).press('Enter')
  await expect(check).toBeFocused()
  await expect(page.getByText('Check cancelled.')).toBeVisible()
  await check.press('Enter')
  await expect.poll(() => requests.length).toBe(2)
  await page.getByRole('checkbox', { name }).press('Space')
  release()
  await expect(check).toHaveCount(0)
  await expect(page.getByText('Contents match')).toHaveCount(0)
  await expect(button('Compare with Shared')).toBeVisible()
  expect(unexpected).toEqual([])
})
test('legacy verification response clears sizes without retry', async ({ page }) => {
  const { check, flow, requests } = await setup(page, 'dark')
  flow.status = 'legacy'
  await check.press('Enter')
  await expect(page.getByText('Content check unavailable. Compare sizes again.')).toBeVisible()
  await expect(page.getByText('3 → 3 bytes')).toHaveCount(0)
  expect(requests).toHaveLength(1)
})
