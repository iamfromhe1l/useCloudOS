import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { openReport } from './open-report'

test('Only confirmed grants are grouped locally. Return to the same member and folder after review', async ({
  page,
  colorScheme,
}) => {
  const { area, button, history, edit, refresh, state } = await openReport(page, colorScheme!)
  const reads = ['GET folders', 'GET grants plans', 'GET grants photos', 'GET members']
  expect(history).toEqual(reads)
  await expect(area.getByRole('listitem')).toHaveCount(3)
  const review = button('Review access for Weekend · Alex · 1')
  await expect(button('Review access for Weekend · Alex · 2')).toBeVisible()
  await edit.press('Enter')
  await expect(area.getByRole('listitem')).toHaveCount(1)
  await expect(area.getByText('Alex · 2')).toHaveCount(0)
  await area.getByText('By folder', { exact: true }).press('Enter')
  await expect(area.getByRole('listitem')).toHaveCount(3)
  await area.getByText('By member', { exact: true }).press('Enter')
  await expect(edit).toHaveAttribute('aria-pressed', 'true')
  expect(history).toEqual(reads)
  let foldersReady!: () => void
  let grantsReady!: () => void
  state.foldersHold = new Promise<void>((r) => {
    foldersReady = r
  })
  state.hold = new Promise<void>((r) => {
    grantsReady = r
  })
  const hidden = async () => {
    await expect(area.getByText('Checking folder access…')).toBeVisible()
    await expect(area).not.toContainText(/Alex|Weekend|Edit only|Review access/)
    await expect(area.getByRole('listitem')).toHaveCount(0)
  }
  await refresh.evaluate((el) => {
    el.addEventListener(
      'click',
      () =>
        requestAnimationFrame(() => {
          el.dataset.frame = el.closest('section')!.innerText
        }),
      { once: true },
    )
  })
  await refresh.press('Enter')
  await expect.poll(() => history).toEqual([...reads, 'GET folders'])
  await hidden()
  await expect(refresh).toHaveAttribute('data-frame', /Checking folder access/)
  expect(await refresh.getAttribute('data-frame')).not.toMatch(
    /Alex|Weekend|Edit only|Review access/,
  )
  foldersReady()
  await expect.poll(() => history).toEqual([...reads, ...reads.slice(0, 3)])
  await hidden()
  grantsReady()
  await expect.poll(() => history).toEqual([...reads, ...reads])
  await expect(review).toBeVisible()
  await expect(refresh).toBeFocused()
  expect(history).toEqual([...reads, ...reads])
  await review.press('Enter')
  const back = button('Back to shared by me')
  await expect(button('Remove access for Alex · 1')).toBeVisible()
  await back.press('Enter')
  await expect(review).toBeFocused()
  await expect(edit).toHaveAttribute('aria-pressed', 'true')
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await review.press('Enter')
  await button('Remove access for Alex · 1').press('Enter')
  await expect(button('Cancel')).toBeFocused()
  const writes = () => history.filter((item) => !item.startsWith('GET '))
  expect(writes()).toEqual([])
  await button('Confirm removal').press('Enter')
  await expect(area.getByText('Access removed for Alex · 1.')).toBeVisible()
  await back.press('Enter')
  await expect(area.getByText('No members have Edit access.')).toBeVisible()
  await expect(area.getByRole('heading', { name: 'Shared by me' })).toBeFocused()
  await button('Edit only (0)').press('Enter')
  await expect(area.getByRole('listitem')).toHaveCount(2)
  await expect(area).not.toContainText('Alex · 1')
  expect(writes()).toEqual(['DELETE grants plans first'])
  expect(history.some((item) => item.includes('entries'))).toBe(false)
})

test('Incomplete, denied, offline and replaced folder reports never reuse names or counts', async ({
  page,
  colorScheme,
  context,
}) => {
  const { area, state, refresh, edit } = await openReport(page, colorScheme!)
  const hidden = async () => {
    await expect(area).not.toContainText(
      /Alex|Weekend|Edit only|Summer photos|No personal folders|No members/,
    )
    await expect(area.getByRole('listitem')).toHaveCount(0)
  }
  let resume!: () => void
  state.hold = new Promise<void>((r) => {
    resume = r
  })
  await refresh.press('Enter')
  await expect(area.getByText('Checking folder access…')).toBeVisible()
  await hidden()
  state.denial = 403
  resume()
  await expect(area.getByRole('alert')).toContainText('unavailable')
  await hidden()
  state.denial = 0
  state.missing = true
  const incomplete = page.waitForResponse('**/family/members')
  await refresh.press('Enter')
  await incomplete
  await expect(area.getByRole('alert')).toContainText('unavailable')
  await hidden()
  state.missing = false
  await refresh.press('Enter')
  await expect(edit).toBeVisible()
  await context.setOffline(true)
  await refresh.press('Enter')
  await expect(area.getByRole('alert')).toContainText('paused')
  await hidden()
  state.folder = 'replacement'
  await context.setOffline(false)
  await expect(area.getByText('Summer photos')).toBeVisible()
  await expect(area).not.toContainText(/Weekend|Alex · 1/)
  await expect(area.getByText('Edit only (0)')).toBeVisible()
})

test('Discard the report when the Family permission disappears during refresh', async ({
  page,
  colorScheme,
}) => {
  const { area, state, refresh, history } = await openReport(page, colorScheme!)
  let release!: () => void
  state.hold = new Promise<void>((r) => {
    release = r
  })
  const reads = history.length
  await refresh.press('Enter')
  await expect.poll(() => history.length).toBe(reads + 3)
  await page.locator('usecloud-files-v0-7-0').evaluate((host) => {
    const app = host as import('@usecloud/app-sdk').ApplicationElement
    app.host = { ...app.host, permissions: ['storage.shared.read'] }
  })
  await expect(area).toHaveCount(0)
  release()
  await expect(page.getByRole('button', { name: 'My files', exact: true })).toHaveCount(0)
  await expect(page.getByText(/Alex|Edit only|Summer photos/)).toHaveCount(0)
  expect(history.slice(reads)).toEqual(['GET folders', 'GET grants plans', 'GET grants photos'])
})

test('A long folder remains identifiable across resize and disappears on session loss', async ({
  page,
  colorScheme,
}) => {
  const { area, state, refresh, edit, button, history } = await openReport(page, colorScheme!)
  state.name = 'Weekend' + 'Archive'.repeat(20) + '最終'
  await refresh.press('Enter')
  const review = button('Review access for ' + state.name + ' · Alex · 1')
  await expect(review).toBeVisible()
  const calls = history.slice()
  await edit.press('Enter')
  await review.focus()
  await page.setViewportSize({ width: 320, height: 844 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await expect(review).toBeFocused()
  await expect(area.getByText(state.name, { exact: true })).toBeVisible()
  expect(await area.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  expect(history).toEqual(calls)
  state.denial = 401
  await refresh.press('Enter')
  await expect(area.getByRole('alert')).toContainText('unavailable')
  await expect(area).not.toContainText(/Alex|Weekend|Edit only|Summer photos/)
  expect(history.slice(calls.length)).toEqual([
    'GET folders',
    'GET grants plans',
    'GET grants photos',
  ])
})

test('Duplicate folder names stay distinct through review, invalidation and exact removal', async ({
  page,
  colorScheme,
}, info) => {
  const { area, state, refresh, button, history } = await openReport(page, colorScheme!)
  state.twins = true
  history.length = 0
  await refresh.press('Enter')
  await expect(button('Edit only (2)')).toBeVisible()
  const shot = async (name: string) => {
    await page.screenshot({ path: info.outputPath(name + '.png') })
  }
  await shot('members')
  const action = (n: number) => button('Review access for Weekend plans · ' + n + ' · Alex · 1')
  await expect(action(2)).toBeVisible()
  await area.getByText('By folder', { exact: true }).press('Enter')
  await expect(button('Review access for Weekend plans · 1')).toBeVisible()
  await expect(button('Review access for Weekend plans · 2')).toBeVisible()
  await shot('folders')
  expect(history).toEqual(['GET folders', 'GET grants plans', 'GET grants photos', 'GET members'])
  state.reverse = true
  await refresh.press('Enter')
  await area.getByText('By member', { exact: true }).press('Enter')
  await action(2).press('Enter')
  const title = (n: number) =>
    area.getByRole('heading', { name: 'Weekend plans · ' + n, exact: true })
  await expect(title(2)).toBeFocused()
  await button('Remove access for Alex · 1').press('Enter')
  await expect(button('Cancel')).toBeFocused()
  const confirm = button('Confirm removal')
  await expect(confirm).toBeVisible()
  state.collision = true
  await page.context().setOffline(true)
  await page.context().setOffline(false)
  await expect(title(3)).toBeVisible()
  await expect(confirm).toHaveCount(0)
  await expect(title(3)).toBeFocused()
  await button('Remove access for Alex · 1').press('Enter')
  await expect(
    area.getByRole('heading', { name: 'Remove access for Alex · 1 from Weekend plans · 3?' }),
  ).toBeVisible()
  await button('Cancel').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect(confirm).toHaveAccessibleDescription(
    'Remove access for Alex · 1 from Weekend plans · 3?',
  )
  await expect(button('Save choice')).toHaveAccessibleDescription('Folder: Weekend plans · 3')
  await shot('confirm')
  const writes = () => history.filter((x) => !x.startsWith('GET '))
  expect(writes()).toEqual([])
  await confirm.press('Enter')
  await expect(area.getByText('Access removed for Alex · 1.')).toBeVisible()
  await expect(area.locator('[aria-live=polite]')).toContainText('Weekend plans · 3')
  expect(writes()).toEqual(['DELETE grants plans first'])
  await button('Back to shared by me').press('Enter')
  await expect(area.getByRole('heading', { name: 'Shared by me' })).toBeFocused()
  await expect(action(2)).toBeVisible()
  await expect(action(3)).toHaveCount(0)
})
