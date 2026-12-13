import { expect, type Page } from '@playwright/test'

// Called only after checking the disposable instance marker in the same context.
export async function signInAtStore(page: Page, origin: URL, password: string) {
  const session = '/api/v1/session'
  expect((await page.request.get(session, { maxRedirects: 0 })).status()).toBe(401)
  await page.goto('/store')
  await expect(page).toHaveURL(new URL('/store', origin).href)
  await expect(page.getByLabel('Username', { exact: true })).toHaveValue('owner')
  await page.getByLabel('Password', { exact: true }).fill(password)
  const response = page.waitForResponse(
    (r) => r.url() === new URL('/api/v1/login', origin).href && r.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  expect((await response).status()).toBe(200)
  const identity = await page.request.get(session, { maxRedirects: 0 })
  expect(identity.status()).toBe(200)
  expect(await identity.json()).toEqual({ id: 'owner', username: 'owner', role: 'admin' })
  expect(
    (await page.context().cookies(origin.href)).some(
      (c) => c.name === 'usecloud_session' && c.httpOnly && c.sameSite === 'Strict',
    ),
  ).toBe(true)
  await expect(page.getByRole('button', { name: 'Store options' })).toBeVisible()
}

export async function closeOwnerSession(page: Page, failed: boolean) {
  const logout = await page.request.post('/api/v1/logout', { maxRedirects: 0, timeout: 5000 }).then(
    (response) => response.status() === 204,
    () => false,
  )
  const cleared = await page
    .context()
    .clearCookies()
    .then(
      () => true,
      () => false,
    )
  if (logout && cleared) return
  const message = 'Owner cleanup failed: logout=' + logout + ', cookiesCleared=' + cleared
  if (!failed) throw new Error(message)
  console.warn(message)
}
