import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'

const endpoint = '**/api/apps/files/integrity?*'
const digest = '0123456789abcdef'.repeat(4)
const json = { sha256: digest }
async function details(page: Page, theme?: string) {
  await mockApi(page)
  await openFiles(page, theme)
  await page.getByRole('button', { name: 'Actions for Notes.md', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const panel = page.locator('[data-entry-details]')
  await expect(panel.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.evaluate(() => document.fonts.ready)
  const section = panel.getByRole('region', { name: 'File integrity' })
  await expect(
    section.getByText('Reads the current file · Up to 128 MiB', { exact: true }),
  ).toBeVisible()
  return section
}
async function capture(page: Page, name: string) {
  const panel = page.locator('[data-entry-details]')
  expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}
async function accessible(page: Page) {
  const scan = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(scan.violations).toEqual([])
}
test('read only on explicit action and compare locally', async ({ page, colorScheme }) => {
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('/api/'))
      requests.push(req.method() + ' ' + req.url() + (req.postData() ?? ''))
  })
  const section = await details(page, colorScheme ?? undefined)
  let count = 0
  await page.route(endpoint, (route) => {
    count++
    return route.fulfill({ json })
  })
  const check = section.getByRole('button')
  await expect(check).toHaveText('Check file')
  await capture(page, 'details')
  expect(requests.filter((r) => r.includes('/integrity'))).toHaveLength(0)
  await check.press('Enter')
  await expect(section.getByText(digest)).toBeVisible()
  expect(requests.filter((r) => r.includes('/integrity'))).toEqual([
    'GET http://127.0.0.1:4176/api/apps/files/integrity?path=Notes.md&size=4096&modifiedAt=2023-12-01T00%3A00%3A00Z&hidden=0',
  ])
  await expect(check).toBeFocused()
  await page.keyboard.press('Tab')
  const input = section.getByLabel('Expected SHA-256')
  await expect(input).toBeFocused()
  const previous = requests.slice()
  await input.fill('abc')
  await capture(page, 'invalid-input')
  await expect(section.getByRole('alert')).toHaveText('Enter 64 hex digits.')
  await input.fill('d'.repeat(64))
  await expect(section.getByText('Hashes differ')).toBeVisible()
  await section.evaluate((e) => e.scrollIntoView({ block: 'end' }))
  await capture(page, 'different')
  await input.fill(digest.toUpperCase())
  await expect(section.getByText('Hashes match')).toBeVisible()
  await capture(page, 'match')
  await accessible(page)
  expect(requests).toEqual(previous)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    digest.toUpperCase(),
  )
  expect(count).toBe(1)
  await page
    .locator('[data-entry-details]')
    .getByRole('button', { name: 'Close', exact: true })
    .press('Enter')
  await expect(section).toHaveCount(0)
})
test('cancel and ignore late response, clear on denial and invalid results', async ({
  page,
  colorScheme,
}) => {
  const section = await details(page, colorScheme ?? undefined)
  let release!: () => void
  const hold = new Promise<void>((r) => {
    release = r
  })
  let count = 0
  await page.route(endpoint, async (route) => {
    count++
    if (count === 1) await hold
    await route.fulfill({ json })
  })
  const button = section.getByRole('button')
  const sent = page.waitForRequest(endpoint)
  await button.press('Enter')
  await sent
  await expect(button).toHaveText('Cancel')
  await capture(page, 'pending')
  await button.press('Space')
  release()
  await expect(button).toBeFocused()
  await expect(section.getByText('Check cancelled.')).toBeVisible()
  await capture(page, 'cancelled')
  await expect(section.locator('code')).toHaveCount(0)
  expect(count).toBe(1)
  for (const [status, message] of [
    [403, 'Access denied.'],
    [400, 'Could not check this file.'],
    [401, 'Access denied.'],
    [413, 'Check files up to 128 MiB.'],
    [429, 'Another check is running.'],
    [504, 'Check timed out.'],
    [409, 'File changed or unavailable. Refresh Files.'],
    [200, 'Could not check this file.'],
  ] as const) {
    await button.press('Enter')
    await expect(section.getByText(digest)).toBeVisible()
    await page.route(endpoint, (r) => r.fulfill({ status, json: { ...json, other: true } }), {
      times: 1,
    })
    await button.press('Enter')
    await expect(section.getByText(message)).toBeVisible()
    await expect(section.locator('code')).toHaveCount(0)
    await expect(section.getByRole('textbox')).toHaveCount(0)
    await capture(page, 'error-' + status)
  }
})
for (const mode of ['root', 'zoom']) {
  test('narrow integrity ' + mode, async ({ baseURL, colorScheme }) => {
    const ctx = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      executablePath: process.env.USECLOUD_CHROMIUM,
      baseURL,
      viewport: { width: 320, height: 844 },
      colorScheme,
      reducedMotion: 'reduce',
    })
    try {
      const page = ctx.pages()[0]
      if (mode === 'zoom') {
        await page.goto('chrome://settings/appearance')
        await page
          .locator('select')
          .filter({ has: page.locator('option', { hasText: '200%' }) })
          .first()
          .selectOption({ label: '200%' })
      }
      const section = await details(page, colorScheme ?? undefined)
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'zoom' ? 160 : 320)
      await page.route(endpoint, (r) => r.fulfill({ json }))
      await section.getByRole('button').scrollIntoViewIfNeeded()
      await capture(page, mode + '-details')
      await section.getByRole('button').press('Enter')
      await expect(section.getByText(digest)).toBeVisible()
      await page.keyboard.press('Tab')
      await expect(section.getByRole('textbox')).toBeFocused()
      await section.getByRole('textbox').fill(digest)
      await expect(section.getByText('Hashes match')).toBeVisible()
      await section.locator('code').evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await capture(page, mode)
      await accessible(page)
      await page.emulateMedia({ forcedColors: 'active' })
      await section.getByRole('textbox').focus()
      await capture(page, mode + '-forced')
    } finally {
      await ctx.close()
    }
  })
}
test('discard on close, replacement and permission loss', async ({ page, colorScheme }) => {
  const section = await details(page, colorScheme ?? undefined)
  let count = 0
  await page.route(endpoint, (r) => {
    count++
    return r.fulfill({ json })
  })
  await section.getByRole('button').press('Enter')
  await expect(section.getByText(digest)).toBeVisible()
  if (page.viewportSize()!.width > 1000) {
    await page.getByRole('button', { name: 'Image.svg', exact: true }).press('Enter')
  } else {
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Actions for Image.svg', exact: true }).press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  }
  await expect(section.getByRole('button')).toHaveText('Check file')
  await expect(section.getByText(digest)).toHaveCount(0)
  expect(count).toBe(1)
  await section.getByRole('button').press('Enter')
  await expect(section.getByText(digest)).toBeVisible()
  await page.locator('usecloud-files-v0-7-0').evaluate((host) => {
    const app = host as import('@usecloud/app-sdk').ApplicationElement
    app.host = { ...app.host, permissions: [] }
  })
  await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
  await expect(section).toHaveCount(0)
  expect(count).toBe(2)
})
test('a fresh listing with a new revision clears both hashes without another check', async ({
  page,
  colorScheme,
}) => {
  await page.clock.install()
  const section = await details(page, colorScheme ?? undefined)
  let count = 0
  await page.route(endpoint, (r) => {
    count++
    return r.fulfill({ json })
  })
  await section.getByRole('button').press('Enter')
  await section.getByRole('textbox').fill(digest)
  await expect(section.getByText('Hashes match')).toBeVisible()
  await page.route('**/api/apps/files/entries?*', (route) =>
    route.fulfill({
      json: {
        entries: [
          {
            path: 'Notes.md',
            name: 'Notes.md',
            kind: 'file',
            size: 4096,
            modifiedAt: '2026-01-01T00:00:00Z',
          },
        ],
        total: 1,
        offset: 0,
        limit: 100,
      },
    }),
  )
  await page.clock.fastForward(6000)
  const refresh = page.waitForResponse('**/api/apps/files/entries?*')
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await refresh
  await expect(section.getByRole('button')).toHaveText('Check file')
  await expect(section.locator('code')).toHaveCount(0)
  await expect(section.getByRole('textbox')).toHaveCount(0)
  expect(count).toBe(1)
})
