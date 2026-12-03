import { expect, type Locator, test } from '@playwright/test'

async function dispatchDrag(
  target: Locator,
  event: 'dragenter' | 'dragover' | 'drop',
  mode: 'file' | 'folder' | 'url',
) {
  return target.evaluate(
    (element, { event, mode }) => {
      const dataTransfer = new DataTransfer()
      if (mode === 'url') dataTransfer.setData('text/uri-list', 'https://example.test/no-drop')
      else dataTransfer.items.add(new File(['drop bytes'], 'Dropped.txt'))
      // Scripted drags have no local OS entry. Supply only the missing kind metadata.
      const prototype = DataTransferItem.prototype
      const descriptor = Object.getOwnPropertyDescriptor(prototype, 'webkitGetAsEntry')
      Object.defineProperty(prototype, 'webkitGetAsEntry', {
        configurable: true,
        value: () => ({ isFile: mode === 'file', isDirectory: mode === 'folder' }),
      })
      const drag = new DragEvent(event, {
        bubbles: true,
        composed: true,
        cancelable: true,
        dataTransfer,
      })
      try {
        element.dispatchEvent(drag)
      } finally {
        if (descriptor) Object.defineProperty(prototype, 'webkitGetAsEntry', descriptor)
        else Reflect.deleteProperty(prototype, 'webkitGetAsEntry')
      }
      return { prevented: drag.defaultPrevented, effect: dataTransfer.dropEffect }
    },
    { event, mode },
  )
}

test('drops regular files into the open folder and rejects folder and read-only drops', async ({
  page,
  colorScheme,
}) => {
  const writes: { path: string; bytes: string }[] = []
  const entry = (path: string, kind: string) => ({
    name: path.split('/').at(-1),
    path,
    kind,
    size: 10,
    modifiedAt: '2024-01-02T00:00:00Z',
  })
  const entries = [entry('Projects/Notes.txt', 'file')]
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    if (method === 'GET' && url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (method === 'GET' && url.pathname.endsWith('/entries')) {
      const data =
        url.searchParams.get('path') === 'Projects' ? entries : [entry('Projects', 'directory')]
      return route.fulfill({ json: { entries: data, total: data.length, offset: 0, limit: 100 } })
    }
    if (method !== 'PUT' || !url.pathname.endsWith('/content'))
      return route.fulfill({ status: 405 })
    const path = url.searchParams.get('path') ?? ''
    writes.push({ path, bytes: route.request().postData() ?? '' })
    entries.push(entry(path, 'file'))
    return route.fulfill({ status: 204 })
  })
  const fixture = '/e2e/fixture.html?theme=' + (colorScheme === 'light' ? 'light' : 'dark')
  await page.goto(fixture)
  const folder = page.getByRole('list', { name: 'Files and folders' })
  await folder.getByRole('button', { name: 'Projects', exact: true }).click()
  const file = folder.getByRole('button', { name: 'Notes.txt', exact: true })
  await expect(file).toBeVisible()
  expect(await dispatchDrag(file, 'dragover', 'url')).toEqual({ prevented: false, effect: 'none' })
  expect(await dispatchDrag(file, 'dragenter', 'file')).toMatchObject({ prevented: true })
  const highlight = page.getByText('Drop files to upload', { exact: true })
  await expect(highlight).toBeVisible()
  expect(await dispatchDrag(file, 'drop', 'folder')).toMatchObject({ prevented: true })
  await expect(highlight).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Folders cannot be uploaded')
  expect(writes).toEqual([])
  expect(await dispatchDrag(file, 'drop', 'file')).toMatchObject({ prevented: true })
  const modal = page.getByRole('dialog', { name: 'Upload files' })
  await expect(modal.getByRole('status')).toHaveText('1 of 1 uploaded')
  expect(writes).toEqual([{ path: 'Projects/Dropped.txt', bytes: 'drop bytes' }])
  const backdrop = page.locator('usecloud-files-v0-4-0 [data-state="open"].fixed.inset-0')
  for (const surface of [modal, backdrop]) {
    expect(await dispatchDrag(surface, 'dragover', 'file')).toMatchObject({ prevented: true })
    expect(await dispatchDrag(surface, 'drop', 'file')).toMatchObject({ prevented: true })
    expect(await dispatchDrag(surface, 'drop', 'url')).toMatchObject({ prevented: false })
  }
  expect(writes).toHaveLength(1)
  await modal.getByRole('button', { name: 'Close' }).click()
  await expect(folder.getByRole('button', { name: 'Dropped.txt', exact: true })).toBeVisible()

  await page.goto(fixture + '&readonly=1')
  const rootItem = folder.getByRole('button', { name: 'Projects', exact: true })
  await expect(rootItem).toBeVisible()
  expect(await dispatchDrag(rootItem, 'dragenter', 'file')).toMatchObject({ prevented: true })
  await expect(highlight).toHaveCount(0)
  expect(await dispatchDrag(rootItem, 'drop', 'file')).toMatchObject({ prevented: true })
  await expect(modal).toHaveCount(0)
  expect(writes).toHaveLength(1)
})
