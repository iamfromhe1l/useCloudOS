import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { identity } from './identical-files.mjs'

// Only delay delivery of an actual authenticated response. Never replace its data.
export function folderComparison(page) {
  let expected,
    count = 0,
    delivered = false
  const held = Promise.withResolvers()
  async function respond(route, response) {
    assert(expected, 'Unexpected or repeated folder comparison')
    const { left, right, mode } = expected
    expected = undefined
    const request = route.request()
    assert.equal(request.method(), 'GET')
    assert.equal(request.postData(), null)
    assert.equal(
      new URL(request.url()).search,
      `?left=${left}&right=${right}&hidden=0&mode=${mode}`,
    )
    assert.equal(response.headers['Cache-Control'], 'no-store')
    const data = JSON.parse(response.body.toString())
    const index = ++count
    const echo = { left, right, hidden: false, mode }
    if (index === 6) {
      assert.equal(response.status, 403)
      assert.deepEqual(data, {
        error: { code: 'PERMISSION_DENIED', message: 'Folder check access unavailable' },
      })
    } else {
      assert.equal(response.status, 200)
      if (right === 'Aliases')
        assert.deepEqual(data, { ...echo, complete: false, reason: 'unsupported' })
      else {
        const reverse = left === 'Second'
        const content = mode === 'content'
        const differences = [
          reverse
            ? { path: 'Empty', status: 'onlyRight', rightKind: 'directory', rightSize: 0 }
            : { path: 'Empty', status: 'onlyLeft', leftKind: 'directory', leftSize: 0 },
        ]
        if (content)
          differences.push({
            path: 'Notes/京都',
            status: 'contentChanged',
            leftSize: 3,
            rightSize: 3,
          })
        assert.deepEqual(data, {
          ...echo,
          complete: true,
          summary: {
            onlyLeft: Number(!reverse),
            onlyRight: Number(reverse),
            sizeChanged: 0,
            contentChanged: Number(content),
            typeChanged: 0,
            sameContent: content ? 1 : 0,
            sameSize: content ? 0 : 2,
            sameDirectory: 1,
          },
          differences,
        })
      }
    }
    if (index === 3) await held.promise
    await route.fulfill(response)
    if (index === 3) delivered = true
  }

  async function run(origin, details, act) {
    const roots = ['First', 'Second'].map((name) => process.env.TMPDIR + '/shared/' + name)
    for (const [i, root] of roots.entries()) {
      await mkdir(root)
      await mkdir(root + '/Notes')
      await writeFile(root + '/Notes/京都', i ? 'abc' : 'xyz', { flag: 'wx' })
      await writeFile(root + '/same', 'shared', { flag: 'wx' })
    }
    await mkdir(roots[0] + '/Empty')
    const fingerprint = () => Promise.all(roots.map(identity))
    const before = await fingerprint()
    const requests = []
    const track = (req) => requests.push(req.method())
    page.on('request', track)
    await page.goto(origin + '/files?export')
    const area = page.getByRole('region', { name: 'Folder comparison' })
    const status = area.getByRole('status')
    const press = (name) => area.getByRole('button', { name, exact: true }).press('Enter')
    const mode = area.getByRole('checkbox')
    const list = area.getByRole('list', { name: 'Differences' })
    async function pair(left, right) {
      await details(left)
      await press('Compare folders')
      const use = area.getByRole('button', { name: 'Use this folder', exact: true })
      await expect(use).toBeDisabled()
      await press(right)
      // Enter does not wait for the destination's entries request to finish.
      await expect(area.getByRole('paragraph').filter({ hasText: 'Shared storage /' })).toHaveText(
        'Shared storage / ' + right,
      )
      await expect(use).toBeEnabled()
      await use.press('Enter')
      await expect(area.getByRole('paragraph').filter({ hasText: 'Right ·' })).toHaveText(
        'Right · ' + right,
      )
      await expect(area.getByRole('button', { name: 'Compare', exact: true })).toBeVisible()
      await expect(mode).not.toBeChecked()
      await expect(status).toBeEmpty()
      return async (choice = 'metadata') => {
        assert.equal(await mode.isChecked(), choice === 'content')
        expected = { left, right, mode: choice }
        await press('Compare')
      }
    }
    // Hold the first destination lookup until Chromium has observed its loading state.
    // Fall through to the protected bridge with the original unmodified request.
    let checkedLoading = false
    await page.route(
      '**/api/apps/files/entries?path=Second&*',
      async (route) => {
        await expect(status).toHaveText('Checking folder…')
        await expect(
          area.getByRole('button', { name: 'Use this folder', exact: true }),
        ).toBeDisabled()
        assert.equal(count, 0)
        checkedLoading = true
        await route.fallback()
      },
      { times: 1 },
    )
    const start = await pair('First', 'Second')
    assert(checkedLoading)
    assert.equal(count, 0)
    await start()
    await expect(status).toHaveText('1 difference')
    await expect(area.getByText(/2 same size, content unchecked/)).toBeVisible()
    await expect(list).toHaveText(/Empty/)
    await mode.press('Space')
    await expect(list).toHaveCount(0)
    assert.equal(count, 1)
    await start('content')
    await expect(status).toHaveText('2 differences')
    await expect(area.getByText(/1 same content/)).toBeVisible()
    await press('Content differs · 1')
    await expect(list).toContainText('Notes/京都')
    await start('content')
    try {
      await expect.poll(() => count).toBe(3)
      await press('Cancel')
      await expect(status).toContainText('stopped')
      await mode.press('Space')
    } finally {
      held.resolve()
    }
    await expect.poll(() => delivered).toBe(true)
    await expect(status).toBeEmpty()
    await expect(list).toHaveCount(0)
    await act('Close')
    const partial = await pair('First', 'Aliases')
    await partial()
    await expect(status).toContainText('Some items can’t be compared')
    await expect(list).toHaveCount(0)
    await act('Close')
    const reverse = await pair('Second', 'First')
    await mode.press('Space')
    await reverse('content')
    await expect(status).toHaveText('2 differences')
    await expect(list).toContainText('Empty')
    await reverse('content')
    await expect(status).toContainText('Access denied')
    await expect(list).toHaveCount(0)
    await expect(area.getByText(/matching folder/)).toHaveCount(0)
    await act('Close')
    page.off('request', track)
    assert(requests.every((method) => method === 'GET'))
    assert.deepEqual(await fingerprint(), before)
    assert.equal(count, 6)
    console.error(
      'Protected folder comparison UI: 6 explicit reads, both modes, reversed, cancelled, incomplete, late denial',
    )
  }
  return { run, respond }
}
