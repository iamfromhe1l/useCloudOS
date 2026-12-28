import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'
import { recipeFixture } from './store-recipe-fixture'

const base = '/api/v1/store/releases'
const version = '1.2.3-rc.1+Build.04'
const exact = base + '/photos/' + encodeURIComponent(version)
const revision = '9007199254740993'
const expires = '2038-01-01T00:00:00.000001Z'
const pin = { app: 'photos', version, revision, expires, status: 'recorded' }
const result = {
  ...Object.fromEntries(
    'registration start config data cache readOnlyMedia credentials isolation lan interface configBackup libraryBackup mediaBackup rollback'
      .split(' ')
      .map((k) => [k, 'unknown']),
  ),
  package: 'signature-matched-offline',
  production: 'blocked',
  lanDefault: 'default-off',
}
async function setup(page: Page, theme = 'dark', role = 'admin') {
  await preparePage(page, theme)
  await recipeFixture(page)
  const state = {
    id: 'synthetic-admin',
    role,
    items: [pin] as Array<Omit<typeof pin, 'expires'> & { expires?: string }>,
    code: 200,
    reply: result,
    hold: undefined as Promise<void> | undefined,
  }
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: state.id, role: state.role, username: 'Test' } }),
  )
  const requests: string[] = []
  await page.route('**/api/v1/store/releases**', async (r) => {
    const path = new URL(r.request().url()).pathname
    requests.push(r.request().method() + ' ' + path)
    if (path === base) return r.fulfill({ json: { items: [], partial: true } })
    if (path === exact) return r.fulfill({ json: { items: state.items, partial: false } })
    if (path === exact + '/review/' + revision) {
      await state.hold
      return r.fulfill({ status: state.code, json: state.reply })
    }
    return r.fulfill({ status: 400, json: {} })
  })
  await page.goto('/store')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Recipes').click()
  await expect(page.getByText('Explore projects')).toBeVisible()
  async function select() {
    await button('Review releases').press('Enter')
    await expect(page.getByText(/Partial list/)).toBeVisible()
    await page.getByLabel('App ID', { exact: true }).fill(pin.app)
    await page.getByLabel('Exact version').fill(version)
    await button('Find release').press('Enter')
  }
  return { state, requests, button, select }
}
export function registerReleaseTests() {
  for (const theme of ['dark', 'light']) {
    test('Local release check ' + theme, async ({ page }, info) => {
      const { button, select, requests } = await setup(page, theme)
      const dialog = page.getByRole('dialog')
      const capture = async (name: string) => {
        await page.evaluate(() => document.fonts.ready)
        expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
        expect(
          (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
            ['critical', 'serious'].includes(v.impact ?? ''),
          ),
        ).toEqual([])
        await page.screenshot({
          path: info.outputPath(theme + '-' + name + '.png'),
          animations: 'disabled',
        })
      }
      await assertShellGeometry(page)
      await button('Review releases').scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath(theme + '-entry.png'), animations: 'disabled' })
      await select()
      await expect(dialog.getByText('Signature not checked')).toBeVisible()
      await button('Check archive').press('Enter')
      await expect(dialog.getByText('Signature matched offline')).toBeVisible()
      expect(requests.slice(-3)).toEqual([
        'GET ' + exact,
        'GET ' + exact + '/review/' + revision,
        'GET ' + exact,
      ])
      await capture('checked')
      await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
      await button('Check archive').scrollIntoViewIfNeeded()
      await capture('root200')
      await page.keyboard.press('Escape')
      await expect(button('Review releases')).toBeFocused()
    })
  }
  test('Release decisions use exact CAS and reconcile a lost approval once', async ({
    page,
  }, info) => {
    const { state, button, select, requests } = await setup(page)
    state.items = []
    const writes: unknown[] = []
    const until = '2038-01-01T00:00:00.000002Z'
    await page.route('**/api/v1/store/releases/**', async (route) => {
      const req = route.request()
      if (req.method() !== 'POST') return route.fallback()
      const path = new URL(req.url()).pathname
      writes.push([path, req.postDataJSON(), req.headers()['content-type']])
      if (path === exact + '/approve') {
        state.items = [pin]
        return route.abort()
      }
      state.items =
        path === exact + '/renew'
          ? [{ ...pin, expires: until, revision: '9007199254740994' }]
          : [{ ...pin, expires: undefined, status: 'revoked', revision: '9007199254740995' }]
      return route.fulfill({ status: 204 })
    })
    await select()
    await button('Approve release').click()
    const dialog = page.getByRole('dialog')
    const fields = {
      'Archive SHA-256': 'a'.repeat(64),
      'Content SHA-256': 'b'.repeat(64),
      'Signer key ID': 'c'.repeat(64),
      'Expires (UTC)': expires,
    }
    await expect(dialog.getByLabel('Archive SHA-256')).toBeVisible()
    await page.screenshot({ path: info.outputPath('approve.png'), animations: 'disabled' })
    for (const [label, value] of Object.entries(fields)) {
      const input = dialog.getByLabel(label, { exact: true })
      await expect(input).toHaveValue('')
      await input.fill(value)
    }
    await button('Approve release').click()
    expect(writes).toEqual([])
    const renewed = page.waitForResponse('**/api/v1/session')
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await renewed
    await expect(dialog.getByLabel('Archive SHA-256')).toHaveValue(fields['Archive SHA-256'])
    await dialog.getByRole('checkbox').check()
    await button('Approve release').click()
    await expect(dialog.getByText(/response lost/)).toBeVisible()
    await expect(button('Check archive')).toBeVisible()
    expect(requests.filter((r) => r === 'GET ' + exact)).toHaveLength(2)
    await button('Renew').click()
    await dialog.getByLabel('New expiry (UTC)').fill(until)
    await dialog.getByRole('checkbox').check()
    await button('Extend approval').click()
    await expect(dialog.getByText('Revision 9007199254740994')).toBeVisible()
    await button('Revoke').click()
    await dialog.getByRole('checkbox').check()
    await button('Revoke permanently').click()
    await expect(dialog.getByText(/Permanent\./)).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: /Revoke|Renew|Check archive|Approve/ }),
    ).toHaveCount(0)
    expect(writes).toEqual([
      [
        exact + '/approve',
        {
          archiveSha256: fields['Archive SHA-256'],
          contentSha256: fields['Content SHA-256'],
          signerKeyId: fields['Signer key ID'],
          expires,
        },
        'application/json',
      ],
      [exact + '/renew', { revision, expires, until }, 'application/json'],
      [exact + '/revoke', { revision: '9007199254740994', expires: until }, 'application/json'],
    ])
  })
  test('Release review discards stale, forged and unavailable evidence', async ({ page }) => {
    const { state, button, select } = await setup(page)
    await select()
    const check = () => button('Check archive').click()
    const dialog = page.getByRole('dialog')
    await check()
    await expect(dialog.getByText('Signature matched offline')).toBeVisible()
    await dialog.getByRole('button', { name: 'Refresh' }).click()
    await expect(dialog.getByText('Signature not checked')).toBeVisible()
    state.reply = { ...result, package: 'unknown' }
    await check()
    await expect(dialog.getByText('Signature unknown')).toBeVisible()
    for (const failure of ['forged', '503', 'changed', 'denied']) {
      state.code = failure === '503' ? 503 : failure === 'denied' ? 403 : 200
      state.reply = failure === 'forged' ? { ...result, production: 'ready' } : result
      if (failure === 'changed') state.items = [{ ...pin, revision: '14' }]
      await check()
      await expect(dialog.getByRole('alert')).toBeVisible()
      await expect(dialog.getByText('Signature matched offline')).toHaveCount(0)
      if (failure === 'denied') {
        await expect(dialog.getByRole('button', { name: 'Refresh' })).toHaveCount(0)
        break
      }
      state.items = [pin]
      await dialog.getByRole('button', { name: 'Refresh' }).click()
      await expect(button('Check archive')).toBeVisible()
    }
  })
  test('Release review is absent for ordinary members', async ({ page }) => {
    const { requests, button } = await setup(page, 'light', 'user')
    await expect(button('Review releases')).toHaveCount(0)
    expect(requests).toEqual([])
  })
  test('Release review stops on dismissal and account change', async ({ page }) => {
    const { state, button, select, requests } = await setup(page)
    for (const change of [false, true]) {
      await select()
      let release!: () => void
      state.hold = new Promise<void>((r) => {
        release = r
      })
      const count = requests.length
      await button('Check archive').click()
      await expect.poll(() => requests.length).toBeGreaterThan(count)
      if (change) {
        state.id = 'other'
        state.role = 'user'
        await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
        await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      } else await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      release()
      if (change) await expect(button('Review releases')).toHaveCount(0)
      await expect(page.getByText('Signature matched offline')).toHaveCount(0)
    }
  })
}
