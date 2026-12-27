import assert from 'node:assert/strict'

import { expect } from '@playwright/test'

export async function reviewSources(page, runAxe, screenshots, layout, theme) {
  const plans = [
    { id: 'a', name: 'Pictures', source: 'photos' },
    { id: 'b', name: 'Pictures', source: 'photos' },
    { id: 'c', name: 'Scan', source: 'photos/scans/one.jpg' },
    { id: 'd', name: 'Other', source: 'photos-old' },
  ]
  const unexpected = []
  const reads = []
  let catalogFailed = false
  let missing = false
  let configured = false
  await page.route('**/api/apps/backup/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET' || url.pathname !== '/api/apps/backup/state') {
      unexpected.push(request.method() + ' ' + url.pathname)
      return route.abort()
    }
    if (url.search === '?plans=1')
      return catalogFailed
        ? route.fulfill({ status: 503, body: 'Catalog unavailable' })
        : route.fulfill({ json: { plans, mediaConfigured: true } })
    const id = url.searchParams.get('plan')
    reads.push(id)
    const plan = plans.find((item) => item.id === id)
    if (!plan || missing)
      return route.fulfill({
        status: 404,
        contentType: 'text/plain; charset=utf-8',
        body: '404 page not found',
      })
    return route.fulfill({
      json: {
        name: plan.name,
        source: plan.source,
        sourceKind: id === 'c' ? 'file' : 'directory',
        destination: id === 'b' ? 'media' : 'local',
        mediaConfigured: configured,
        jobs: [],
      },
    })
  })
  const capture = async (name) => {
    await runAxe(page)
    expect(
      await page.evaluate(
        () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
      ),
    ).toBe(true)
    if (screenshots)
      await page.screenshot({
        path: `${screenshots}/sources-${name}-${layout}-${theme}.png`,
        animations: 'disabled',
      })
  }
  const readiness = page.getByRole('button', { name: 'Restore readiness' })
  const picker = page.getByRole('combobox', { name: 'Backup plan' })
  const review = page.getByText('Review source and repository', { exact: true })
  const local = page.getByText('Repository location · App storage')
  const media = page.getByText('Repository location · Configured backup drive')
  await readiness.press('Enter')
  const group = page.getByRole('region', { name: 'Pictures · a', exact: true })
  await expect(picker.getByRole('option', { name: 'Pictures · a' })).toHaveCount(1)
  await expect(picker.getByRole('option', { name: 'Family photos' })).toHaveCount(0)
  await group.getByText('Related source paths (2)').press('Enter')
  await expect(group.getByText('Same path')).toBeVisible()
  await expect(group.getByText('Path below this one')).toBeVisible()
  await expect(group.getByText('photos-old')).toHaveCount(0)
  await expect(
    page.getByRole('region', { name: 'Other', exact: true }).getByText(/Related source/),
  ).toHaveCount(0)
  await expect(group.getByText('Last successful backup')).toBeVisible()
  await expect(group.getByText('Latest trial restore')).toBeVisible()
  await expect(group.getByText('Next scheduled backup')).toBeVisible()
  await capture('compare')
  if (layout === 'compact') {
    await page.evaluate(() => {
      globalThis.document.documentElement.style.fontSize = '200%'
    })
    await expect(group.getByText('Path below this one')).toBeVisible()
    expect(await group.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await capture('compare-zoom')
    await page.evaluate(() => {
      globalThis.document.documentElement.style.fontSize = ''
    })
  }
  assert.ok(reads.every((id) => id === 'a'))
  const second = page.getByRole('button', { name: 'Open Pictures · b', exact: true })
  catalogFailed = true
  await expect(group.getByText(/Last known Shared source/)).toBeVisible({ timeout: 7000 })
  await expect(group.getByText(/Related source/)).toHaveCount(0)
  await expect(second).toBeDisabled()
  catalogFailed = false
  await expect(second).toBeEnabled({ timeout: 7000 })
  await second.press('Enter')
  await expect(picker).toHaveValue('b')
  await expect(picker).toBeFocused()
  await review.press('Enter')
  const facts = page.locator('dl[aria-label="Plan details"]')
  for (const message of [/no backup drive location/, /Drive configuration is unknown/]) {
    await expect(page.getByText(message)).toBeVisible()
    await expect(facts.getByText('Backup drive', { exact: true })).toBeVisible()
    await expect(
      page.getByText('Repository location · Backup drive', { exact: true }),
    ).toBeVisible()
    await expect(media).toHaveCount(0)
    configured = undefined
  }
  configured = true
  await expect(media).toBeVisible()
  await expect(facts.getByText('Configured backup drive', { exact: true })).toBeVisible()
  await expect(local).toHaveCount(0)
  await expect(page.getByText(/does not prove a successful backup/)).toBeVisible()
  assert.equal(reads.at(-1), 'b')
  await review.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await capture('repository')
  missing = true
  await expect(page.getByText(/Last known configuration/)).toBeVisible()
  await picker.selectOption('c')
  await expect(picker).toHaveValue('c')
  await expect(page.getByRole('alert').filter({ hasText: '404 page not found' })).toBeVisible()
  await expect(media).toHaveCount(0)
  await expect(review).toHaveCount(0)
  missing = false
  await review.press('Enter')
  await expect(page.getByText('Shared source · File')).toBeVisible()
  await expect(local).toBeVisible()
  await expect(media).toHaveCount(0)
  assert.equal(reads.at(-1), 'c')
  assert.deepEqual(unexpected, [])
}
