import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const MODIFIED = '2024-01-02T00:00:00Z'
const item = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const actions = (page: Page, name: string) => item(page, 'Actions for ' + name)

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
    const requested = url.searchParams.get('path')
    if (
      url.pathname.endsWith('/content') &&
      (requested === 'Landscape.png' || requested === 'Invalid.png')
    ) {
      fetched.push(requested)
      return route.fulfill({
        body: requested === 'Landscape.png' ? png : 'not a PNG image',
        headers: {
          'content-type': 'application/octet-stream',
          'content-disposition': 'attachment',
        },
      })
    }
    return route.fulfill({ status: 404 })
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
    .include('usecloud-files-v0-3-0')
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
