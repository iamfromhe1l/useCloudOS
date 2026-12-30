import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('synthetic personal folder, nested entry, and recipient content journey', async ({
  page,
  baseURL,
}, info) => {
  const unexpected: string[] = []
  await page.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === baseURL && request.method() === 'GET' && !url.pathname.startsWith('/api/'))
      return route.continue()
    unexpected.push(request.method() + ' ' + url.pathname)
    return route.abort()
  })
  await page.goto(
    '/e2e/family-space/fixture.html?theme=' +
      (info.project.name.endsWith('light') ? 'light' : 'dark'),
  )
  const region = page.getByRole('region', { name: 'Family files' })
  const capture = async (name: string) => {
    await page.evaluate(() => document.fonts.ready)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true)
    const { violations } = await new AxeBuilder({ page })
      .include('[aria-label="Family files"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations).toEqual([])
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
  }
  const name = region.getByRole('textbox', { name: 'Folder name' })
  await expect(name).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('radio', { name: 'Ready' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(region.getByRole('radio', { name: 'My files' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(name).toBeFocused()
  await name.fill('Example archive')
  await page.keyboard.press('Tab')
  await expect(region.getByRole('button', { name: 'Create folder' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region.getByText('Fictional personal folder confirmed.')).toBeVisible()
  const root = region.getByRole('button', { name: 'Example archive' })
  await expect(root).toBeVisible()
  await root.scrollIntoViewIfNeeded()
  await capture('personal-created')
  await root.click()
  await expect(region.getByRole('heading', { name: 'Example archive' })).toBeFocused()
  await expect(region.getByText('This folder is empty')).toBeVisible()
  await name.fill('Documents')
  await region.getByRole('button', { name: 'Create folder' }).click()
  const documents = region.getByRole('button', { name: 'Open folder Documents' })
  await expect(documents).toBeVisible()
  await documents.click()
  await expect(region.getByText('Location: Example archive / Documents')).toBeVisible()
  await expect(region.getByRole('heading', { name: 'Example archive' })).toBeFocused()
  const file = region.getByLabel('Choose a new file')
  await file.setInputFiles({
    name: 'Fictional note.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Fictional content only'),
  })
  await expect(region.getByRole('button', { name: 'Download Fictional note.txt' })).toHaveCount(0)
  await region.getByRole('button', { name: 'Upload new file' }).click()
  const document = region.getByRole('button', { name: 'Download Fictional note.txt' })
  await expect(document).toBeVisible()
  await document.scrollIntoViewIfNeeded()
  await capture('nested-upload')
  await document.click()
  await expect(region.getByText(/Fictional download requested: Fictional note.txt/)).toBeVisible()
  await region.getByRole('button', { name: 'Up one folder' }).click()
  await expect(documents).toBeVisible()
  await region.getByRole('button', { name: 'My files' }).click()
  await expect(root).toBeFocused()
  await region.getByRole('radio', { name: 'Shared with me' }).click()
  await region.getByRole('button', { name: 'Summer photos' }).click()
  await expect(region.getByText('View only')).toBeVisible()
  await expect(region.getByRole('button', { name: 'Create folder' })).toHaveCount(0)
  await expect(region.getByRole('button', { name: 'Upload new file' })).toHaveCount(0)
  await expect(region.getByRole('button', { name: 'Manage sharing' })).toHaveCount(0)
  const open = region.getByRole('button', { name: 'Download Example document.pdf' })
  await page.keyboard.press('Tab')
  await expect(open).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region.getByText(/No real file saved/)).toBeVisible()
  await capture('recipient-view')
  await region.getByRole('button', { name: 'Shared with me' }).click()
  await region.getByRole('button', { name: 'Recipe ideas' }).click()
  await expect(region.getByText('Can edit', { exact: true })).toBeVisible()
  await expect(region.getByRole('button', { name: 'Manage sharing' })).toHaveCount(0)
  await name.fill('Example recipes')
  await page.getByRole('radio', { name: 'Change error' }).click()
  await region.getByRole('button', { name: 'Create folder' }).click()
  await expect(region.getByRole('alert')).toContainText('Change not confirmed')
  await expect(region.getByRole('button', { name: 'Open folder Example recipes' })).toHaveCount(0)
  await capture('addition-failed')
  await page.getByRole('radio', { name: 'Ready' }).click()
  await region.getByRole('button', { name: 'Create folder' }).click()
  await expect(region.getByRole('button', { name: 'Open folder Example recipes' })).toBeVisible()
  await capture('recipient-edit')
  await page.getByRole('radio', { name: 'Unavailable' }).click()
  await expect(region.getByRole('alert')).toContainText('Folder contents unavailable')
  await expect(region.getByRole('button', { name: 'Upload new file' })).toHaveCount(0)
  await expect(region.getByText('This folder is empty')).toHaveCount(0)
  await capture('contents-unavailable')
  await region.getByRole('button', { name: 'Retry' }).click()
  await expect(region.getByRole('button', { name: 'Open folder Example recipes' })).toBeVisible()
  expect(unexpected).toEqual([])
})

test('folder search restores lost keyboard focus without overriding a later choice', async ({
  page,
  colorScheme,
}) => {
  const folder = {
    id: 'trips',
    name: 'Trips',
    owned: false,
    capabilities: { view: true, edit: false, share: false, delete: false },
  }
  await page.route('**/api/apps/files/root', (r) =>
    r.fulfill({ json: { name: 'Shared', writable: false } }),
  )
  await page.route('**/api/apps/files/entries**', (r) =>
    r.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } }),
  )
  await page.route('**/family/folders', (r) =>
    r.fulfill({ json: { myFolders: [], sharedWithMe: [folder] } }),
  )
  let delayPage = false
  let startOld!: () => void, releaseOld!: () => void, finishOld!: () => void
  const oldStarted = new Promise<void>((r) => {
      startOld = r
    }),
    oldWait = new Promise<void>((r) => {
      releaseOld = r
    }),
    oldFinished = new Promise<void>((r) => {
      finishOld = r
    })
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/family/entries?**', async (r) => {
    const params = new URL(r.request().url()).searchParams
    const q = params.get('q'),
      offset = Number(params.get('offset'))
    if (q === 'deny') return r.fulfill({ status: 403, json: {} })
    if (q === 'old') {
      startOld()
      await oldWait
      await r.fulfill({ status: 403, json: {} })
      finishOld()
      return
    }
    if (delayPage && offset === 0) await delayed
    const entries = Array.from({ length: offset ? 3 : 100 }, (_, i) => {
      const name = 'Фото ' + (i + 1 + offset) + '.jpg'
      return { name, path: name, kind: 'file', size: 10 }
    })
    return r.fulfill({
      json: { entries, total: 103, offset, limit: 100, q, sort: params.get('sort') },
    })
  })
  await page.goto('/e2e/fixture.html?family=1&theme=' + colorScheme)
  const app = page.locator('usecloud-files-v0-7-0')
  const button = (name: string) => app.getByRole('button', { name, exact: true })
  await button('Shared with me').click()
  await button('Trips').press('Enter')
  const input = app.getByLabel('Search this folder')
  const search = async (q: string) => {
    await input.fill(q)
    await input.press('Enter')
  }
  await search('Фото')
  await expect(app.getByText(/103 items for/)).toBeVisible()
  await button('Next page').press('Enter')
  await expect(app.getByText('Showing 101–103 of 103')).toBeVisible()
  await expect.soft(app.getByRole('heading', { name: 'Folder contents' })).toBeFocused()
  delayPage = true
  await button('Previous page').press('Enter')
  await expect(button('Previous page')).toHaveCount(0)
  await input.press('Tab')
  release()
  await expect(button('Next page')).toBeVisible()
  await expect(app.getByLabel('Sort by')).toBeFocused()
  await search('old')
  await oldStarted
  await search('Фото')
  await expect(button('Next page')).toBeVisible()
  releaseOld()
  await oldFinished
  await expect(input).toBeFocused()
  await search('deny')
  await expect(button('Refresh folders')).toBeFocused()
  await expect(app.getByText('Фото 1.jpg')).toHaveCount(0)
})
