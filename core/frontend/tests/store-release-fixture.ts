import { expect, type Page } from '@playwright/test'

import { preparePage } from './helpers'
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
export { base, exact, expires, pin, result, revision, setup, version }
