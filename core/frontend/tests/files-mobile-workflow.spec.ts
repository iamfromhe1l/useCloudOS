import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { filesFixture } from './files-fixture'
import { assertShellGeometry } from './helpers'

const entry = (path: string, kind: 'directory' | 'file') => ({
  path,
  name: path.split('/').at(-1),
  kind,
  size: 128,
  modifiedAt: '2026-10-14T12:00:00Z',
})

for (const theme of ['light', 'dark']) {
  test('Files mobile navigation and selection ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    const unexpected: string[] = []
    page.on('request', (request) => {
      if (request.method() !== 'GET') unexpected.push(request.method() + ' ' + request.url())
    })
    await filesFixture(page, theme, false, () => ['storage.shared.read', 'storage.shared.write'])
    await page.route('**/api/apps/files/entries?*', (route) => {
      const path = new URL(route.request().url()).searchParams.get('path')
      const entries =
        path === 'Documents'
          ? [
              entry('Documents/Plans.txt', 'file'),
              entry('Documents/Notes.txt', 'file'),
              ...Array.from({ length: 18 }, (_, index) =>
                entry('Documents/Extra-' + index + '.txt', 'file'),
              ),
            ]
          : [
              entry('Documents', 'directory'),
              entry('Photo.jpg', 'file'),
              entry('Recipe.txt', 'file'),
            ]
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    })
    await page.goto('/apps/files')
    const list = page.getByRole('list', { name: 'Files and folders' })
    const location = page.getByRole('navigation', { name: 'Storage path' })
    const folder = list.getByRole('button', { name: 'Documents', exact: true })
    await folder.focus()
    await page.keyboard.press('Enter')
    await expect(list.getByRole('button', { name: 'Plans.txt', exact: true })).toBeVisible()
    await expect(location.getByRole('button', { name: 'Documents' })).toBeFocused()
    const back = page.getByRole('button', { name: 'Back', exact: true })
    await back.focus()
    await page.keyboard.press('Enter')
    await expect(folder).toBeVisible()
    await expect(back).toBeDisabled()
    // A disabled boundary control must not strand keyboard focus.
    await expect(location.getByRole('button', { name: 'Shared storage' })).toBeFocused()
    const forward = page.getByRole('button', { name: 'Forward', exact: true })
    await forward.focus()
    await page.keyboard.press('Enter')
    await expect(list.getByRole('button', { name: 'Plans.txt', exact: true })).toBeVisible()
    await expect(forward).toBeDisabled()
    await expect(location.getByRole('button', { name: 'Documents' })).toBeFocused()
    const select = page.getByRole('button', { name: 'Select items' })
    await select.focus()
    await page.keyboard.press('Enter')
    await expect(select).toHaveAttribute('aria-pressed', 'true')
    const plans = list.getByRole('button', { name: 'Plans.txt', exact: true })
    const notes = list.getByRole('button', { name: 'Notes.txt', exact: true })
    await plans.focus()
    await page.keyboard.press('Space')
    await expect(plans).toHaveAttribute('aria-pressed', 'true')
    const section = page.getByRole('region', { name: 'File selection' })
    await expect(section.getByRole('status')).toContainText('1 item selected')
    await notes.focus()
    await page.keyboard.press('Space')
    await expect(notes).toHaveAttribute('aria-pressed', 'true')
    await expect(section.getByRole('status')).toContainText('2 items selected')
    await expect(section.getByRole('button', { name: 'Download ZIP' })).toBeEnabled()
    await expect(section.getByRole('button', { name: 'Download ZIP' })).toBeInViewport()
    await expect(section.getByRole('button', { name: 'Duplicate files' })).toBeEnabled()
    await expect(section.getByRole('button', { name: 'Done and clear selection' })).toBeVisible()
    await assertShellGeometry(page)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
    await page.screenshot({ path: info.outputPath('selection.png'), animations: 'disabled' })
    if (info.project.name === 'compact') {
      // Continue through rows below the initially visible list, using Tab.
      for (let index = 0; index < 8; index++) {
        await page.keyboard.press('Tab')
        const unobscured = await page.evaluate(() => {
          const focused = pageFocus(document.activeElement)
          function pageFocus(element: Element | null): Element | null {
            return element?.shadowRoot?.activeElement
              ? pageFocus(element.shadowRoot.activeElement)
              : element
          }
          if (!focused) return false
          const rect = focused.getBoundingClientRect()
          const root = focused.getRootNode() as Document | ShadowRoot
          const hit = root.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          return {
            clear: focused.contains(hit),
            label: focused.textContent,
            hit: hit?.textContent?.slice(0, 80),
            y: rect.y,
          }
        })
        expect(unobscured).toMatchObject({ clear: true })
      }
    }
    await section.getByRole('button', { name: 'Done and clear selection' }).focus()
    await page.keyboard.press('Enter')
    await expect(section).toHaveCount(0)
    await expect(select).toBeFocused()
    await expect(plans).toHaveAttribute('aria-pressed', 'false')
    await expect(notes).toHaveAttribute('aria-pressed', 'false')
    const up = page.getByRole('button', { name: 'Up one folder' })
    await up.focus()
    await page.keyboard.press('Enter')
    await expect(up).toBeDisabled()
    await expect(folder).toBeVisible()
    await expect(location.getByRole('button', { name: 'Shared storage' })).toBeFocused()
    expect(unexpected).toEqual([])
  })
}

test('Files compact read-only selection at enlarged root text', async ({ page }, info) => {
  test.skip(info.project.name !== 'compact')
  await filesFixture(page, 'dark', false, () => ['storage.shared.read'])
  await page.goto('/apps/files')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const select = page.getByRole('button', { name: 'Select items' })
  await expect(page.getByRole('button', { name: 'Upload files' })).toBeDisabled()
  await select.focus()
  await page.keyboard.press('Enter')
  const file = page
    .getByRole('list', { name: 'Files and folders' })
    .getByRole('button', { name: 'photo.jpg', exact: true })
  await file.focus()
  await page.keyboard.press('Space')
  const section = page.getByRole('region', { name: 'File selection' })
  await expect(section.getByRole('button', { name: 'Download ZIP' })).toBeEnabled()
  await expect(section.getByRole('button', { name: 'Duplicate files' })).toHaveCount(0)
  const done = section.getByRole('button', { name: 'Done and clear selection' })
  await done.focus()
  await expect(done).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(select).toBeFocused()
  await assertShellGeometry(page)
})
