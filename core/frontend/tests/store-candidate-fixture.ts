import { expect, type Page } from '@playwright/test'

import { preparePage } from './helpers'
import { recipeFixture } from './store-recipe-fixture'
export async function openCandidate<T>(
  page: Page,
  theme: string,
  role: string,
  project: string,
  accept: string,
  body: T,
) {
  await preparePage(page, theme)
  await recipeFixture(page)
  const state = {
    id: 'synthetic',
    role,
    status: 200,
    body: body,
    hold: undefined as Promise<void> | undefined,
  }
  const requests: string[] = []
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: state.id, role: state.role, username: 'Test' } }),
  )
  await page.route('**/api/v1/store/candidates/**', async (r) => {
    const req = r.request()
    expect(
      (await req.headersArray())
        .filter((h) => h.name.toLowerCase() === 'accept')
        .map((h) => h.value),
    ).toEqual([accept])
    requests.push(
      req.method() +
        ' ' +
        new URL(req.url()).pathname +
        new URL(req.url()).search +
        ' ' +
        req.postData(),
    )
    await state.hold
    return r.fulfill({ status: state.status, json: state.body })
  })
  const unexpected: string[] = []
  let origin = ''
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (!origin) origin = url.origin
    if (
      r.method() !== 'GET' ||
      url.pathname.startsWith('/api/v1/store/releases') ||
      url.origin !== origin
    )
      unexpected.push(url.pathname)
  })
  await page.goto('/store')
  await page.getByRole('button', { name: 'Recipes', exact: true }).press('Enter')
  const summary = page.locator('summary').filter({ hasText: project })
  await summary.press('Enter')
  const trigger = summary.locator('..').getByRole('button', { name: 'Check evidence' })
  await expect(page.getByText('Loading…', { exact: true })).toHaveCount(0)
  const dialog = page.getByRole('dialog')
  return { state, requests, unexpected, trigger, dialog, summary }
}
