import { createHash } from 'node:crypto'

import { chromium, expect, type Page, test } from '@playwright/test'

import { MARKDOWN } from './files-fixtures'
import { accessible, capture, details, refreshNotes } from './integrity-fixture'

const receipt = createHash('sha256').update(MARKDOWN).digest('hex')
const endpoint = '**/api/apps/files/integrity?*'
const filename = 'Local-only-Журнал.txt'
async function setup(page: Page, theme?: string) {
  const section = await details(page, theme)
  const local = page.getByRole('region', { name: 'Local copy' })
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.method() + ' ' + new URL(r.url()).pathname))
  await page.route(endpoint, (r) => r.fulfill({ json: { sha256: receipt } }))
  await expect(local).toHaveCount(0)
  await section.getByRole('button').press('Enter')
  await expect(local).toBeVisible()
  await expect(section.getByRole('button')).toBeFocused()
  const button = (name: string) => local.getByRole('button', { name, exact: true })
  async function select(buffer = Buffer.from(MARKDOWN)) {
    const picker = page.waitForEvent('filechooser')
    await local.getByRole('button', { name: /Choose copy|Change copy/ }).press('Enter')
    const chooser = await picker
    expect(chooser.isMultiple()).toBe(false)
    await chooser.setFiles({ name: filename, mimeType: 'text/plain', buffer })
    await expect(local.getByText(filename)).toBeVisible()
    await expect(local.getByRole('status')).toBeEmpty()
  }
  return { section, local, requests, button, select }
}
test('one explicit read, local match and different same-size copy without traffic', async ({
  page,
  colorScheme,
}) => {
  const { section, local, button, requests, select } = await setup(page, colorScheme ?? undefined)
  await page.keyboard.press('Tab')
  await expect(section.getByRole('textbox')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button('Choose copy')).toBeFocused()
  await capture(page, 'after')
  await select()
  await page.keyboard.press('Tab')
  await expect(button('Compare')).toBeFocused()
  await capture(page, 'selected')
  await page.keyboard.press('Enter')
  await expect(local.getByRole('status')).toContainText('Copy matches')
  await expect(button('Change copy')).toBeFocused()
  await local.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await capture(page, 'equal')
  const other = Buffer.alloc(4096, 42)
  await select(other)
  await button('Compare').press('Enter')
  await expect(local.getByRole('status')).toContainText('Copy differs')
  await expect(local.getByRole('status')).toBeInViewport({ ratio: 1 })
  await capture(page, 'different')
  await button('Clear').press('Enter')
  await expect(button('Choose copy')).toBeFocused()
  await expect(local.getByText(filename)).toHaveCount(0)
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  for (const privateValue of [filename, createHash('sha256').update(other).digest('hex'), receipt])
    expect(stored).not.toContain(privateValue)
  expect(requests).toEqual(['GET /api/apps/files/integrity'])
  await accessible(page)
})
async function holdDigest(
  page: Page,
  select: () => Promise<void>,
  button: Awaited<ReturnType<typeof setup>>['button'],
) {
  await page.evaluate(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    Object.assign(crypto.subtle, {
      digest: async (...args: Parameters<typeof digest>) => {
        const value = await digest(...args)
        document.body.dataset.held = 'true'
        await new Promise((resolve) =>
          window.addEventListener('release-hash', resolve, { once: true }),
        )
        document.body.dataset.held = 'false'
        return value
      },
    })
  })
  await select()
  await page.keyboard.press('Tab')
  await expect(button('Compare')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('body')).toHaveAttribute('data-held', 'true')
  await expect(button('Cancel')).toBeFocused()
}
async function checkCancel(page: Page, flow: Awaited<ReturnType<typeof setup>>, name: string) {
  const { button, select, requests, local } = flow
  const before = [...requests]
  await holdDigest(page, select, button)
  await capture(page, name + '-pending')
  await expect(button('Cancel')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Enter')
  await expect(button('Choose copy')).toBeFocused()
  await expect(button('Choose copy')).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => window.dispatchEvent(new Event('release-hash')))
  await expect(page.locator('body')).toHaveAttribute('data-held', 'false')
  await expect(local.getByRole('status')).toHaveText('Comparison cancelled.')
  await expect(button('Choose copy')).toBeFocused()
  expect(requests).toEqual(before)
}
for (const width of [320, 768, 1440]) {
  test('focused cancel stays visible at ' + width, async ({ page, colorScheme }) => {
    await page.setViewportSize({ width, height: 844 })
    const flow = await setup(page, colorScheme ?? undefined)
    await checkCancel(page, flow, String(width))
  })
}
test('completion respects focus moved to manual comparison', async ({ page, colorScheme }) => {
  const { section, select, button, local, requests } = await setup(page, colorScheme ?? undefined)
  await holdDigest(page, select, button)
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(section.getByRole('textbox')).toBeFocused()
  await page.evaluate(() => window.dispatchEvent(new Event('release-hash')))
  await expect(local.getByRole('status')).toContainText('Copy matches')
  await expect(section.getByRole('textbox')).toBeFocused()
  expect(requests).toEqual(['GET /api/apps/files/integrity'])
})
for (const change of ['size', 'modifiedAt']) {
  test(
    'late digest discarded after same-path ' + change + ' update',
    async ({ page, colorScheme }) => {
      await page.clock.install()
      const { section, local, button, requests, select } = await setup(
        page,
        colorScheme ?? undefined,
      )
      await holdDigest(page, select, button)
      if (change === 'size') await refreshNotes(page, 4097, '2023-12-01T00:00:00Z')
      else await refreshNotes(page)
      await expect(section.getByRole('button')).toHaveText('Check file')
      await expect(local).toHaveCount(0)
      await page.evaluate(() => window.dispatchEvent(new Event('release-hash')))
      await expect(page.locator('body')).toHaveAttribute('data-held', 'false')
      await expect(local).toHaveCount(0)
      await expect(section.locator('code')).toHaveCount(0)
      expect(requests.filter((r) => r.includes('/integrity'))).toEqual([
        'GET /api/apps/files/integrity',
      ])
    },
  )
}
test('late digest cannot cross a close or file switch', async ({ page, colorScheme }) => {
  const { local, button, requests, select } = await setup(page, colorScheme ?? undefined)
  await holdDigest(page, select, button)
  if (page.viewportSize()!.width > 1000)
    await page.getByRole('button', { name: 'Image.svg', exact: true }).press('Enter')
  else {
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Actions for Image.svg', exact: true }).press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  }
  await expect(local).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('release-hash')))
  await expect(page.locator('body')).toHaveAttribute('data-held', 'false')
  await expect(page.getByRole('button', { name: 'Check file' })).toBeVisible()
  await expect(page.getByText(filename)).toHaveCount(0)
  await expect(local).toHaveCount(0)
  expect(requests).toEqual(['GET /api/apps/files/integrity'])
})
test('cancel digest, then discard on recheck and denial', async ({ page, colorScheme }) => {
  const { section, local, button, requests, select } = await setup(page, colorScheme ?? undefined)
  await holdDigest(page, select, button)
  await button('Cancel').press('Enter')
  await expect(button('Choose copy')).toBeFocused()
  await page.evaluate(() => window.dispatchEvent(new Event('release-hash')))
  await expect(page.locator('body')).toHaveAttribute('data-held', 'false')
  await expect(local.getByRole('status')).toHaveText('Comparison cancelled.')
  await expect(local.getByText(filename)).toHaveCount(0)
  await page.route(endpoint, (r) => r.fulfill({ status: 403, json: {} }))
  await section.getByRole('button').press('Enter')
  await expect(section.getByText('Access denied.')).toBeVisible()
  await expect(local).toHaveCount(0)
  expect(requests).toEqual(Array(2).fill('GET /api/apps/files/integrity'))
})
test('no crypto gives an explanation with manual digest still available', async ({
  page,
  colorScheme,
}) => {
  await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }))
  const { section, local, requests } = await setup(page, colorScheme ?? undefined)
  await expect(local.getByText(/needs Web Crypto/)).toBeVisible()
  await expect(local.getByRole('button')).toHaveCount(0)
  await section.getByRole('textbox').fill(receipt)
  await expect(section.getByText('Hashes match')).toBeVisible()
  expect(requests).toHaveLength(1)
})
for (const mode of ['root', 'zoom']) {
  test('local comparison at 320 ' + mode, async ({ baseURL, colorScheme }) => {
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
      const flow = await setup(page, colorScheme ?? undefined)
      const { local, button, requests, select } = flow
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'zoom' ? 160 : 320)
      await select()
      await button('Compare').focus()
      await capture(page, mode + '-selected')
      await page.keyboard.press('Enter')
      await expect(local.getByRole('status')).toContainText('Copy matches')
      await expect(button('Change copy')).toBeFocused()
      await expect(button('Change copy')).toBeInViewport({ ratio: 1 })
      await expect(local.getByRole('status')).toBeInViewport({ ratio: 1 })
      await capture(page, mode + '-match')
      expect(requests).toEqual(['GET /api/apps/files/integrity'])
      await accessible(page)
      await page.emulateMedia({ forcedColors: 'active' })
      await capture(page, mode + '-forced')
      await checkCancel(page, flow, mode)
    } finally {
      await ctx.close()
    }
  })
}
