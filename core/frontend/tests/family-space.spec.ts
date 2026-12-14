import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { checkPendingAreaUpload, familySpaceFixture } from './family-space-fixture'
import { assertShellGeometry } from './helpers'

async function focused(locator: Locator) {
  return locator.evaluate(
    (element) => (element.getRootNode() as Document | ShadowRoot).activeElement === element,
  )
}

async function expectFocused(locator: Locator) {
  await expect.poll(() => focused(locator)).toBe(true)
}

async function expectVisibleKeyboardFocus(locator: Locator) {
  await expectFocused(locator)
  await expect(locator).toBeInViewport({ ratio: 1 })
  const focusStyle = await locator.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      focusVisible: element.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: parseFloat(style.outlineWidth),
    }
  })
  expect(focusStyle.focusVisible, JSON.stringify(focusStyle)).toBe(true)
  expect(focusStyle.outlineStyle, JSON.stringify(focusStyle)).not.toBe('none')
  expect(focusStyle.outlineWidth, JSON.stringify(focusStyle)).toBeGreaterThanOrEqual(2)
}

async function tabTo(page: Page, locator: Locator) {
  for (let step = 0; step < 40; step++) {
    if (await focused(locator)) break
    await page.keyboard.press('Tab')
  }
  await expectVisibleKeyboardFocus(locator)
}

for (const theme of ['light', 'dark'] as const) {
  test('unified synthetic household family space ' + theme, async ({ page, baseURL }, info) => {
    test.setTimeout(75_000)
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    const { state, calls, unexpected } = await familySpaceFixture(page, baseURL, theme)
    const region = page.getByRole('region', { name: 'Family files' })
    const area = page.getByRole('group', { name: 'File area' })
    const my = area.getByRole('button', { name: 'My files', exact: true })
    const shared = area.getByRole('button', { name: 'Shared with me', exact: true })
    const storage = area.getByRole('button', { name: 'Shared storage', exact: true })
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await assertShellGeometry(page)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(
        violations.filter((item) => ['critical', 'serious'].includes(item.impact ?? '')),
      ).toEqual([])
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
      expect(unexpected).toEqual([])
    }
    const settings = async (member: boolean) => {
      state.actor = 'admin'
      await page.goto('/settings')
      await page.getByRole('tab', { name: 'Account & trust', exact: true }).click()
      await page.getByRole('link', { name: 'Manage family' }).click()
      const action = page.getByRole('button', {
        name: (member ? 'Exclude' : 'Enroll') + ' Sam Example',
      })
      await action.click()
      await expectFocused(page.getByRole('button', { name: 'Cancel' }))
      await page.keyboard.press('Tab')
      await expect(
        page.getByRole('button', { name: member ? 'Confirm exclusion' : 'Confirm enrollment' }),
      ).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(
        page.getByRole('button', { name: (member ? 'Enroll' : 'Exclude') + ' Sam Example' }),
      ).toBeVisible()
    }
    const files = async (actor: 'sam' | 'river' | 'replacement') => {
      state.actor = actor
      await page.goto('/apps/files')
      await expect(page.getByRole('list', { name: 'Files and folders' })).toBeVisible()
    }
    const openPersonal = async () => {
      await my.click()
      await region.getByRole('button', { name: 'Recipe archive' }).click()
      await expectFocused(region.getByRole('heading', { name: 'Recipe archive' }))
    }
    await settings(false)
    await files('sam')
    await expect(storage).toHaveAttribute('aria-pressed', 'true')
    await tabTo(page, storage)
    await page.keyboard.press('Tab')
    await expectVisibleKeyboardFocus(my)
    await page.keyboard.press('Space')
    await expect(my).toHaveAttribute('aria-pressed', 'true')
    await expect(region.getByText('No personal folders yet')).toBeVisible()
    await expectVisibleKeyboardFocus(my)
    await page.keyboard.press('Tab')
    await expectVisibleKeyboardFocus(shared)
    await page.keyboard.press('Enter')
    await expect(shared).toHaveAttribute('aria-pressed', 'true')
    await expect(region.getByRole('button', { name: 'River shared' })).toBeVisible()
    await page.keyboard.press('Shift+Tab')
    await expectVisibleKeyboardFocus(my)
    await page.keyboard.press('Space')
    await expect(my).toHaveAttribute('aria-pressed', 'true')
    await expect(region.getByText('No personal folders yet')).toBeVisible()
    await expectVisibleKeyboardFocus(my)
    await capture('area-keyboard-focus')
    const folderName = region.getByRole('textbox', { name: 'Folder name' })
    await page.keyboard.press('Tab')
    await expectVisibleKeyboardFocus(shared)
    await page.keyboard.press('Tab')
    await expectFocused(page.getByRole('region', { name: 'Family content' }))
    await page.keyboard.press('Tab')
    await expectFocused(folderName)
    await folderName.fill('Recipe archive')
    await page.keyboard.press('Tab')
    await expectFocused(region.getByRole('button', { name: 'Create folder' }))
    await page.keyboard.press('Enter')
    await expect(region.getByRole('button', { name: 'Recipe archive' })).toBeVisible()
    await capture('personal-created')
    await region.getByRole('button', { name: 'Recipe archive' }).click()
    await expect(region.getByText('This folder is empty')).toBeVisible()
    await folderName.fill('Documents')
    await region.getByRole('button', { name: 'Create folder' }).click()
    await region.getByRole('button', { name: 'Open folder Documents' }).click()
    await expect(region.getByText('Location: Recipe archive / Documents')).toBeVisible()
    await region.getByLabel('Choose a new file').setInputFiles({
      name: 'Fictional.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Fictional content only'),
    })
    if (info.project.name === 'compact' && theme === 'light')
      await checkPendingAreaUpload(page, region, state, capture)
    else await region.getByRole('button', { name: 'Upload new file' }).click()
    const open = region.getByRole('button', { name: 'Download Fictional.txt' })
    await expect(open).toBeVisible()
    await open.scrollIntoViewIfNeeded()
    await capture('member-upload')
    const attachment = page.waitForEvent('download')
    await open.click()
    const opened = await attachment
    expect(await opened.failure()).toBeNull()
    expect(await readFile(await opened.path(), 'utf8')).toBe('Fictional content only')
    await region.getByRole('button', { name: 'Up one folder' }).click()
    await region.getByRole('button', { name: 'Manage sharing' }).click()
    const sharing = region.getByRole('region', { name: 'Folder sharing' })
    await sharing.getByRole('combobox').selectOption('picker-river')
    await sharing.getByRole('button', { name: 'Save choice' }).click()
    await expect(sharing.getByText('Can view')).toBeVisible()
    await files('river')
    await shared.click()
    await region.getByRole('button', { name: 'Recipe archive' }).click()
    await expect(region.getByText('View only')).toBeVisible()
    await expect(region.getByRole('button', { name: 'Create folder' })).toHaveCount(0)
    await expect(region.getByRole('button', { name: 'Manage sharing' })).toHaveCount(0)
    await region.getByRole('button', { name: 'Open folder Documents' }).click()
    await expect(region.getByRole('button', { name: 'Download Fictional.txt' })).toBeVisible()
    const download = page.waitForEvent('download')
    await region.getByRole('button', { name: 'Download Fictional.txt' }).click()
    const downloaded = await download
    expect(await downloaded.failure()).toBeNull()
    expect(await readFile(await downloaded.path(), 'utf8')).toBe('Fictional content only')
    await capture('recipient-view')
    await files('sam')
    await openPersonal()
    await region.getByRole('button', { name: 'Manage sharing' }).click()
    await sharing.getByRole('button', { name: 'Change access for River Example' }).click()
    await sharing.getByRole('radio', { name: 'Edit' }).click()
    await sharing.getByRole('button', { name: 'Save choice' }).click()
    await expect(sharing.getByText('Can edit')).toBeVisible()
    await files('river')
    await shared.click()
    await region.getByRole('button', { name: 'Recipe archive' }).click()
    await expect(region.getByText('Can edit', { exact: true })).toBeVisible()
    await expect(region.getByRole('button', { name: 'Manage sharing' })).toHaveCount(0)
    await folderName.fill('Recipe ideas')
    await region.getByRole('button', { name: 'Create folder' }).click()
    await expect(region.getByRole('button', { name: 'Open folder Recipe ideas' })).toBeVisible()
    await capture('recipient-edit')
    await files('sam')
    await openPersonal()
    await region.getByRole('button', { name: 'Manage sharing' }).click()
    await sharing.getByRole('button', { name: 'Remove access for River Example' }).click()
    await expectFocused(sharing.getByRole('button', { name: 'Cancel' }))
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(sharing.getByText('No members selected')).toBeVisible()
    await files('river')
    await shared.click()
    await expect(region.getByText('No folders shared with you')).toBeVisible()
    // Explicit renewed share before membership lifecycle; the fixture later supplies inactive grants.
    await files('sam')
    await openPersonal()
    await region.getByRole('button', { name: 'Manage sharing' }).click()
    await sharing.getByRole('combobox').selectOption('picker-river')
    await sharing.getByRole('button', { name: 'Save choice' }).click()
    await expect(sharing.getByText('Can view')).toBeVisible()
    await shared.click()
    await expect(region.getByRole('button', { name: 'River shared' })).toBeVisible()
    await settings(true)
    await files('sam')
    await expect(my).toHaveCount(0)
    await expect(page.getByRole('list', { name: 'Files and folders' })).toBeVisible()
    await settings(false)
    await files('sam')
    await openPersonal()
    await region.getByRole('button', { name: 'Open folder Documents' }).click()
    await expect(region.getByRole('button', { name: 'Download Fictional.txt' })).toBeVisible()
    await capture('rejoin-own')
    await region.getByRole('button', { name: 'Manage sharing' }).click()
    await expect(sharing.getByText(/Previously inactive sharing entries/)).toBeVisible()
    await expect(sharing.getByText('No members selected')).toBeVisible()
    await shared.click()
    await expect(region.getByText('No folders shared with you')).toBeVisible()
    await capture('rejoin-shared-empty')
    await files('river')
    await shared.click()
    await expect(region.getByText('No folders shared with you')).toBeVisible()
    await files('replacement')
    await my.click()
    await expect(region.getByText('No personal folders yet')).toBeVisible()
    state.unavailable = true
    await files('sam')
    await my.click()
    await expect(region.getByRole('alert')).toContainText('Could not read folders')
    await expect(region.getByText('No personal folders yet')).toHaveCount(0)
    await expect(region.getByRole('button', { name: 'Create folder' })).toHaveCount(0)
    await capture('unavailable')
    state.unavailable = false
    await region.getByRole('button', { name: 'Retry' }).click()
    await expect(region.getByRole('button', { name: 'Recipe archive' })).toBeVisible()
    await tabTo(page, storage)
    await page.keyboard.press('Enter')
    await expect(storage).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('list', { name: 'Files and folders' })).toBeVisible()
    await expectVisibleKeyboardFocus(storage)
    expect(calls.some((call) => call === 'sam PUT content')).toBe(true)
    expect(unexpected).toEqual([])
  })
}
