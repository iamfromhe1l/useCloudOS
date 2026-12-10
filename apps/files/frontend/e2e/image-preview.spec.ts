import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const MODIFIED = '2024-01-02T00:00:00Z'
const PNG_SAMPLE =
  'iVBORw0KGgoAAAANSUhEUgAAAMAAAAB4CAIAAAArJ2pIAAABmElEQVR42u3dQQ3CQBRF0W8FE5XCGg9IwgUmWOMACewgQUADpE3735zkKng5i1l0OjUdTtLflQkEkAASQAJIAkgACSABJAEkgASQAJIAEkACSABJAAkgASSABJAEkADautv1+X3mAuhnNDABtDCdkRkVOmsEEDoYAbSpnkEMFT0MAbRTOiMwKnoYAqiBnlRDRQ9DAAEE0Bh68gwVPQwB1ExPkiGAAAKooZ4YQwABBFBPPRmGAAIIoLZ6AgwBBBBAAAEEEED0jGgIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACyPdAAAEEEEAAAQQQQO6FAQQQQAy5Gw8QQAC1MpQxNUAAAdTQUMzOsYAmf2kFKNJQ2MIAAQRQH0N58+YDmrzWA1CAodRhRwG0IaPsSZcHdD5etOcAEkACCCCAAAIIIAEkgAACCCCAABJAAmi2x/2l9QJIAAEEkDOQMxBAAkgACSCAAAJIACkfkIYKIAEkgASQAJIAEkACSABJAAkgASSAJIAEkAASQNKnN5zQdvNWc72PAAAAAElFTkSuQmCC'
const item = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const actions = (page: Page, name: string) => item(page, 'Actions for ' + name)

type StubEntry = { name: string; path: string; kind: string; size: number; modifiedAt: string }

async function stubFilesApi(
  page: Page,
  entries: StubEntry[],
  content: (path: string) => Buffer | string | null,
) {
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET') return route.fulfill({ status: 405 })
    if (url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: false,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (url.pathname.endsWith('/entries'))
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    if (url.pathname.endsWith('/content')) {
      const body = content(url.searchParams.get('path') ?? '')
      if (body)
        return route.fulfill({
          body,
          headers: {
            'content-type': 'application/octet-stream',
            'content-disposition': 'attachment',
          },
        })
    }
    return route.fulfill({ status: 404 })
  })
}

test('previews a small static PNG and releases its temporary URL when closed', async ({
  page,
  colorScheme,
}) => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAMAAAAB4CAIAAAArJ2pIAAABmElEQVR42u3dQQ3CQBRF0W8FE5XCGg9IwgUmWOMACewgQUADpE3735zkKng5i1l0OjUdTtLflQkEkAASQAJIAkgACSABJAEkgASQAJIAEkACSABJAAkgASSABJAEkADautv1+X3mAuhnNDABtDCdkRkVOmsEEDoYAbSpnkEMFT0MAbRTOiMwKnoYAqiBnlRDRQ9DAAEE0Bh68gwVPQwB1ExPkiGAAAKooZ4YQwABBFBPPRmGAAIIoLZ6AgwBBBBAAAEEEED0jGgIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACyPdAAAEEEEAAAQQQQO6FAQQQQAy5Gw8QQAC1MpQxNUAAAdTQUMzOsYAmf2kFKNJQ2MIAAQRQH0N58+YDmrzWA1CAodRhRwG0IaPsSZcHdD5etOcAEkACCCCAAAIIIAEkgAACCCCAABJAAmi2x/2l9QJIAAEEkDOQMxBAAkgACSCAAAJIACkfkIYKIAEkgASQAJIAEkACSABJAAkgASSAJIAEkAASQNKnN5zQdvNWc72PAAAAAElFTkSuQmCC',
    'base64',
  )
  const entries = [
    {
      name: 'Landscape.png',
      path: 'Landscape.png',
      kind: 'file',
      size: png.length,
      modifiedAt: MODIFIED,
    },
    { name: 'Invalid.png', path: 'Invalid.png', kind: 'file', size: 15, modifiedAt: MODIFIED },
    { name: 'Vector.svg', path: 'Vector.svg', kind: 'file', size: 15, modifiedAt: MODIFIED },
  ]
  const fetched: string[] = []
  await stubFilesApi(page, entries, (requested) => {
    if (requested !== 'Landscape.png' && requested !== 'Invalid.png') return null
    fetched.push(requested)
    return requested === 'Landscape.png' ? png : 'not a PNG image'
  })
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const previewItem = page.getByRole('menuitem', { name: 'Preview image', exact: true })
  await actions(page, 'Vector.svg').click()
  await expect(previewItem).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(actions(page, 'Vector.svg')).toBeFocused()

  await actions(page, 'Landscape.png').focus()
  await expect(actions(page, 'Landscape.png')).toBeFocused()
  await page.keyboard.press('Enter')
  await previewItem.click()
  const dialog = page.getByRole('dialog', { name: 'Image preview', exact: true })
  const image = dialog.getByRole('img', { name: 'Landscape.png', exact: true })
  await expect(image).toHaveJSProperty('naturalWidth', 192)
  await expect(image).toHaveJSProperty('naturalHeight', 120)
  const localURL = await image.getAttribute('src')
  expect(localURL).toMatch(/^blob:/)
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-4-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(actions(page, 'Landscape.png')).toBeFocused()
  expect(
    await page.evaluate(async (url) => {
      try {
        await fetch(url!)
        return true
      } catch {
        return false
      }
    }, localURL),
  ).toBe(false)

  await item(page, 'Invalid.png').click({ button: 'right' })
  await previewItem.click()
  await expect(dialog.getByRole('alert')).toHaveText(/Unable to preview image/)
  await expect(dialog.getByRole('img')).toHaveCount(0)
  expect(fetched).toEqual(['Landscape.png', 'Invalid.png'])
})

test('decodes baseline and progressive JPEG from the gateway and rejects mismatched bytes', async ({
  page,
  colorScheme,
}) => {
  const fixtures = new Map([
    [
      'Baseline.jpg',
      Buffer.from(
        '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',
        'base64',
      ),
    ],
    [
      'Progressive.jpeg',
      Buffer.from(
        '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',
        'base64',
      ),
    ],
    ['Wrong.jpg', Buffer.from('not a JPEG', 'utf8')],
  ])
  const entries = Array.from(fixtures, ([name, buffer]) => ({
    name,
    path: name,
    kind: 'file',
    size: buffer.length,
    modifiedAt: MODIFIED,
  }))
  await stubFilesApi(page, entries, (path) => fixtures.get(path) ?? null)
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const preview = page.getByRole('menuitem', { name: 'Preview image', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Image preview', exact: true })
  for (const name of ['Baseline.jpg', 'Progressive.jpeg']) {
    await actions(page, name).click()
    await preview.click()
    const img = dialog.getByRole('img', { name, exact: true })
    await expect(img).toHaveJSProperty('naturalWidth', 192)
    await expect(img).toHaveJSProperty('naturalHeight', 120)
    await page.keyboard.press('Escape')
    await expect(actions(page, name)).toBeFocused()
  }
  await actions(page, 'Wrong.jpg').click()
  await preview.click()
  await expect(dialog.getByRole('alert')).toHaveText(/Unable to preview image/)
  await expect(dialog.getByRole('img')).toHaveCount(0)
})

test('zooms the image preview with toolbar controls and keyboard shortcuts', async ({
  page,
  colorScheme,
}, testInfo) => {
  const png = Buffer.from(PNG_SAMPLE, 'base64')
  const entries = [
    {
      name: 'Landscape.png',
      path: 'Landscape.png',
      kind: 'file',
      size: png.length,
      modifiedAt: MODIFIED,
    },
  ]
  await stubFilesApi(page, entries, (path) => (path === 'Landscape.png' ? png : null))
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const previewItem = page.getByRole('menuitem', { name: 'Preview image', exact: true })
  await actions(page, 'Landscape.png').click()
  await previewItem.click()
  const dialog = page.getByRole('dialog', { name: 'Image preview', exact: true })
  const image = dialog.getByRole('img', { name: 'Landscape.png', exact: true })
  await expect(image).toHaveJSProperty('naturalWidth', 192)
  const viewport = dialog.getByRole('region', { name: 'Image view area' })
  await expect(viewport).toBeVisible()
  const fit = dialog.getByRole('button', { name: 'Fit' })
  const full = dialog.getByRole('button', { name: '100%' })
  const percentage = dialog.locator('span[aria-live="polite"]')
  await expect(fit).toHaveAttribute('aria-pressed', 'true')
  const initial = (await percentage.textContent()) ?? ''
  await dialog.getByRole('button', { name: 'Zoom in' }).click()
  await expect(percentage).not.toHaveText(initial)
  await expect(fit).toHaveAttribute('aria-pressed', 'false')
  await full.click()
  await expect(full).toHaveAttribute('aria-pressed', 'true')
  await fit.click()
  await expect(fit).toHaveAttribute('aria-pressed', 'true')
  await viewport.focus()
  await page.keyboard.press('=')
  await expect(fit).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('0')
  await expect(fit).toHaveAttribute('aria-pressed', 'true')
  const screenshots = process.env.USECLOUD_FILES_PREVIEW_SCREENSHOTS
  if (screenshots) {
    await mkdir(screenshots, { recursive: true })
    await dialog.screenshot({
      path: join(screenshots, 'image-preview-zoom-' + testInfo.project.name + '.png'),
      animations: 'disabled',
    })
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})
