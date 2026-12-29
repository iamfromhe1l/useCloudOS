import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

export function recovery(page) {
  const arrived = Promise.withResolvers(),
    held = Promise.withResolvers(),
    released = Promise.withResolvers()
  let calls = 0
  const allowed = []
  async function dispatch(route, send) {
    const req = route.request()
    const u = new URL(req.url())
    const step = ++calls
    assert.equal(u.searchParams.get('mode') ?? u.searchParams.get('copy'), allowed.shift())
    const reply = await send({
      path: u.pathname + u.search,
      method: req.method(),
      body: req.postDataBuffer()?.toString('base64'),
      hash: req.headers()['x-usecloud-copy-sha256'],
      type: req.headers()['content-type'],
    })
    if (step === 3) {
      arrived.resolve()
      await held.promise
    }
    if (step === 11) {
      assert.equal(reply.status, 201)
      return route.abort('failed')
    }
    await route.fulfill({
      status: reply.status,
      headers: Object.fromEntries(Object.entries(reply.headers).map(([k, v]) => [k, v.join(', ')])),
      body: Buffer.from(reply.body ?? '', 'base64'),
    })
    if (step === 3) released.resolve()
  }
  async function exercise(list) {
    const version = (side, id, path) =>
      list.getByRole('button', {
        name: new RegExp(
          '^' + side + ' version · Restore as a copy · ' + id + ' · .+ · ' + path + '$',
        ),
      })
    await expect(list.getByRole('button')).toHaveCount(7)
    for (const [side, id, path] of [
      ['To', 'after', 'added'],
      ['From', 'before', 'lost'],
      ['From', 'before', 'switch'],
      ['From', 'before', 'grown'],
      ['To', 'after', 'grown'],
    ])
      await expect(version(side, id, path)).toBeEnabled()
    const editor = page.getByRole('region', { name: 'Restore as a copy' })
    const button = (name) => editor.getByRole('button', { name, exact: true })
    const from = version('From', 'before', 'Folder/雪[.]bin')
    const to = version('To', 'after', 'Folder/雪[.]bin')
    for (const [choice, name] of [
      [from, 'taken'],
      [from, 'cancel'],
      [from, 'from'],
      [to, 'denied'],
      [to, 'to'],
    ]) {
      await expect(choice).toBeEnabled()
      await choice.press('Enter')
      await expect(editor).toContainText(choice === from ? 'From · before' : 'To · after')
      await expect(choice === from ? to : from).toBeDisabled()
      await editor.getByLabel('Existing Shared folder').fill('Recovered')
      await editor.getByLabel('New file name').fill(name + '.bin')
      allowed.push('preview')
      await button('Review copy').press('Enter')
      if (name === 'taken') await expect(editor).toContainText('already uses this name')
      else {
        const confirm = button('Confirm and create copy')
        await expect(confirm).toBeEnabled()
        await expect(editor).toContainText('Recovered/' + name + '.bin')
        assert.deepEqual(allowed, [])
        allowed.push('entry')
        if (name === 'from' || name === 'to') allowed.push('create')
        await confirm.press('Enter')
        if (name === 'cancel') {
          await arrived.promise
          await button('Cancel').press('Enter')
          await expect(editor).toContainText('Stopped before writing')
          held.resolve()
          await released.promise
        } else if (name === 'denied')
          await expect(editor).toContainText('Nothing was sent to Files')
        else if (name === 'from') await expect(editor).toContainText('Copy created in Shared')
        else await expect(editor).toContainText('Creation was not confirmed. No automatic retry.')
      }
      assert.deepEqual(allowed, [])
      await button('Close copy review').press('Enter')
      await expect(editor).toHaveCount(0)
      await expect(choice).toBeFocused()
    }
    await page.getByRole('button', { name: 'I checked Files' }).press('Enter')
    assert.equal(calls, 11)
  }
  return { dispatch, exercise }
}
