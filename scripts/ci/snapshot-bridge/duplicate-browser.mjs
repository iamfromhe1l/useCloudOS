import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import {
  checkDeniedScan,
  checkIdenticalFiles,
  checkIncomplete,
  seedIdenticalFiles,
} from './identical-files.mjs'

export function duplicateBrowser(page) {
  let expected,
    count = 0
  const held = Promise.withResolvers()
  let delivered = false
  async function respond(route, response) {
    const req = route.request()
    assert(expected, 'Unsolicited duplicate scan')
    const { folder, hidden } = expected
    expected = undefined
    assert.equal(req.method(), 'GET')
    assert.equal(req.postData(), null)
    assert.equal(new URL(req.url()).search, '?path=' + folder + '&hidden=' + Number(hidden))
    assert.equal(response.headers['Cache-Control'], 'no-store')
    const body = response.body.toString()
    if (count === 6) checkDeniedScan(response.status, 403, body, response.headers)
    else {
      assert.equal(response.status, 200)
      if (folder === 'Albums') checkIdenticalFiles(JSON.parse(body), hidden)
      else checkIncomplete(JSON.parse(body), folder, folder === 'Deep' ? 'limit' : 'unsupported')
    }
    const late = ++count === 2
    if (late) await held.promise
    await route.fulfill(response)
    if (late) delivered = true
  }

  async function run(origin, button, details, act) {
    const unchanged = await seedIdenticalFiles(process.env.TMPDIR + '/shared')
    let downloads = 0
    page.on('download', () => downloads++)
    await page.goto(origin + '/files?export')
    const region = page.getByRole('region', { name: 'Identical files' })
    const status = region.getByRole('status')
    const check = region.getByRole('button', { name: 'Find identical files' })
    const start = async (folder, hidden = false) => {
      await expect(check).toBeVisible()
      expected = { folder, hidden }
      await check.press('Enter')
    }
    await details('Albums')
    await expect(status).toBeEmpty()
    await start('Albums')
    await expect(status).toHaveText('2 groups · 19 B repeated')
    await expect(region.getByText(/9 files checked/)).toBeVisible()
    await expect(check).toBeFocused()
    await region.getByText('3 files · 8 B each').press('Enter')
    await expect(region.getByText('Albums/North/снимок')).toBeVisible()
    await expect(region.getByText('Albums/South/снимок')).toBeVisible()
    await start('Albums')
    try {
      await expect.poll(() => count).toBe(2)
      await region.getByRole('button', { name: 'Cancel check' }).press('Enter')
      await expect(status).toHaveText('Check stopped.')
      await act('Close')
      await details('Aliases')
    } finally {
      held.resolve()
    }
    await expect.poll(() => delivered).toBe(true)
    for (const folder of ['Aliases', 'Links', 'Deep']) {
      if (folder !== 'Aliases') await details(folder)
      await expect(status).toBeEmpty()
      await start(folder)
      await expect(status).toHaveText(
        folder === 'Deep' ? /Check limit reached/ : /Some items can’t be checked/,
      )
      await expect(region.locator('li')).toHaveCount(0)
      await act('Close')
    }
    await button('View').click()
    await page.getByRole('menuitemcheckbox', { name: 'Show hidden files' }).click()
    await page.keyboard.press('Escape')
    await details('Albums')
    await expect(region.getByText(/Includes hidden files/)).toBeVisible()
    await expect(status).toBeEmpty()
    await start('Albums', true)
    await expect(status).toHaveText('2 groups · 22 B repeated')
    await expect(region.getByText(/10 files checked/)).toBeVisible()
    await region.getByText('3 files · 3 B each').press('Enter')
    await expect(region.getByText('Albums/.hidden/third')).toBeVisible()
    await start('Albums', true)
    await expect(status).toHaveText(/Access denied/)
    await expect(region.locator('li')).toHaveCount(0)
    await expect(region.getByText(/repeated|files checked/)).toHaveCount(0)
    await act('Close')
    await unchanged()
    assert.equal(downloads, 0)
    assert.equal(count, 7)
    console.error(
      'Protected duplicates UI: 7 explicit requests, hidden, partial, cancelled, denied',
    )
  }
  return { run, respond }
}
