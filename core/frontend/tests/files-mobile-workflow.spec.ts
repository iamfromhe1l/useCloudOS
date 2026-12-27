import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { createFamilyHousehold, familySpaceFixture } from './family-space-fixture'
import { filesFixture } from './files-fixture'
import { assertShellGeometry } from './helpers'

const entry = (path: string, kind: 'directory' | 'file') => ({
  path,
  name: path.split('/').at(-1),
  kind,
  size: 128,
  modifiedAt: '2026-10-14T12:00:00Z',
})

async function isFocused(locator: Locator) {
  return locator.evaluate(
    (element) => (element.getRootNode() as Document | ShadowRoot).activeElement === element,
  )
}

async function visibleKeyboardFocus(locator: Locator) {
  await expect(locator).toBeFocused()
  await expect(locator).toBeInViewport()
  expect(
    await locator.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      const root = element.getRootNode() as Document | ShadowRoot
      const hit = root.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      const style = getComputedStyle(element)
      return {
        visible: element.contains(hit),
        keyboard: element.matches(':focus-visible'),
        outline: style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2,
      }
    }),
  ).toEqual({ visible: true, keyboard: true, outline: true })
}

async function tabTo(page: Page, locator: Locator, checkRows = false) {
  for (let step = 0; step < 70 && !(await isFocused(locator)); step++) {
    await page.keyboard.press('Tab')
    if (checkRows) {
      expect(
        await page.evaluate(() => {
          let active = document.activeElement
          while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
          if (!active?.closest('.files-list-item')) return true
          const rect = active.getBoundingClientRect()
          const root = active.getRootNode() as Document | ShadowRoot
          return active.contains(
            root.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
          )
        }),
      ).toBe(true)
    }
  }
  await visibleKeyboardFocus(locator)
}

async function walkCommands(page: Page, section: Locator, writable: boolean, fromDone = false) {
  const names = [
    /Select all .* visible items/,
    'Clear selection',
    /Copy .* selected .* to clipboard/,
    'Download ZIP',
    ...(writable ? ['Move to…', 'Duplicate files'] : []),
    'Done and clear selection',
  ]
  const commands = names.map((name) =>
    section.getByRole('button', { name, exact: typeof name === 'string' }),
  )
  if (!fromDone) {
    await tabTo(page, commands[0], true)
    for (const command of commands.slice(1)) {
      await page.keyboard.press('Tab')
      await visibleKeyboardFocus(command)
    }
  }
  for (const command of commands.slice(0, -1).reverse()) {
    await page.keyboard.press('Shift+Tab')
    await visibleKeyboardFocus(command)
  }
  for (const command of commands.slice(1)) {
    await page.keyboard.press('Tab')
    await visibleKeyboardFocus(command)
  }
}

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
              entry('Documents/Notes.txt', 'file'),
              entry('Documents/Plans.txt', 'file'),
              ...Array.from({ length: 8 }, (_, index) =>
                entry('Documents/Z-extra-' + String(index).padStart(2, '0') + '.txt', 'file'),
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
    await notes.focus()
    await page.keyboard.press('Space')
    await expect(notes).toHaveAttribute('aria-pressed', 'true')
    const section = page.getByRole('region', { name: 'File selection' })
    await expect(section.getByRole('status')).toContainText('1 item selected')
    await plans.focus()
    await page.keyboard.press('Space')
    await expect(plans).toHaveAttribute('aria-pressed', 'true')
    await expect(section.getByRole('status')).toContainText('2 items selected')
    await expect(section.getByRole('button', { name: 'Download ZIP' })).toBeEnabled()
    await expect(section.getByRole('button', { name: 'Download ZIP' })).toBeInViewport()
    await expect(section.getByRole('button', { name: 'Duplicate files' })).toBeEnabled()
    await expect(section.getByRole('button', { name: 'Done and clear selection' })).toBeVisible()
    await assertShellGeometry(page)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
    await page.screenshot({ path: info.outputPath('selection.png'), animations: 'disabled' })
    await walkCommands(page, section, true)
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
  await expect(section.getByRole('button', { name: 'Move to…' })).toHaveCount(0)
  await expect(section.getByRole('button', { name: 'Duplicate files' })).toHaveCount(0)
  const done = section.getByRole('button', { name: 'Done and clear selection' })
  await walkCommands(page, section, false)
  await expect(done).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(select).toBeFocused()
  await assertShellGeometry(page)
})

test('Files selection adapts to actual Family workspace height and enlarged text', async ({
  page,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'compact')
  const fixture = await familySpaceFixture(page, baseURL, 'dark', createFamilyHousehold(), 'river')
  await page.goto('/apps/files')
  const area = page.getByRole('group', { name: 'File area' })
  const select = page.getByRole('button', { name: 'Select items' })
  await tabTo(page, select)
  await page.keyboard.press('Enter')
  const photo = page
    .getByRole('list', { name: 'Files and folders' })
    .getByRole('button', { name: 'photo.jpg', exact: true })
  await tabTo(page, photo)
  await page.keyboard.press('Space')
  const section = page.getByRole('region', { name: 'File selection' })
  const frame = page.locator('.files-layout')
  await expect(frame).toHaveAttribute('data-sticky-selection', '')
  const original = await section.elementHandle()
  await walkCommands(page, section, false)
  await page.setViewportSize({ width: 390, height: 520 })
  await expect(frame).not.toHaveAttribute('data-sticky-selection')
  await visibleKeyboardFocus(section.getByRole('button', { name: 'Done and clear selection' }))
  await expect(photo).toHaveAttribute('aria-pressed', 'true')
  await walkCommands(page, section, false, true)
  await page.setViewportSize({ width: 768, height: 844 })
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await expect(frame).not.toHaveAttribute('data-sticky-selection')
  await expect(photo).toHaveAttribute('aria-pressed', 'true')
  await expect(section.getByRole('status')).toContainText('1 item selected')
  expect(await section.evaluate((current, previous) => current === previous, original)).toBe(true)
  await walkCommands(page, section, false, true)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('font-size')
  })
  await expect(frame).toHaveAttribute('data-sticky-selection', '')
  await visibleKeyboardFocus(section.getByRole('button', { name: 'Done and clear selection' }))
  await page.keyboard.press('Enter')
  await expect(select).toBeFocused()
  await tabTo(page, area.getByRole('button', { name: 'My files' }))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Family files' })).toBeVisible()
  await tabTo(page, area.getByRole('button', { name: 'Shared storage' }))
  await page.keyboard.press('Enter')
  await expect(select).toBeVisible()
  await expect(section).toHaveCount(0)
  expect(fixture.unexpected).toEqual([])
})
