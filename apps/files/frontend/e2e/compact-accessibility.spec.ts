import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, type Locator, type Page, test } from '@playwright/test'

import { mockApi } from './files-fixtures'

// 200% zoom simulation: rem-based Tailwind scales while the viewport stays fixed.
async function zoom200(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await page.evaluate(() => document.fonts.ready)
}

// The read-only empty-folder explanation, shared by the regression and evidence.
const EMPTY_MESSAGE = 'Shared storage is read-only, so files cannot be added here.'

async function overflow(page: Page) {
  return page.evaluate(() => {
    const doc = document.documentElement.scrollWidth - window.innerWidth
    const root = document.querySelector('usecloud-files-v0-4-0')?.shadowRoot ?? document
    const list = root.querySelector('ul[aria-label="Files and folders"]')
    const scroll = root.querySelector('[aria-busy]')
    return {
      doc,
      list: list ? list.scrollWidth - list.clientWidth : 0,
      scroll: scroll ? scroll.scrollWidth - scroll.clientWidth : 0,
    }
  })
}

// Intersection area (px^2) between the search field and the breadcrumb rail.
// At desktop 200% the toolbar's max-content can exceed the header row; without
// a minimum the breadcrumb collapses and its scroll rail paints over search.
async function searchNavOverlap(page: Page): Promise<number> {
  return page.evaluate(() => {
    const root = document.querySelector('usecloud-files-v0-4-0')?.shadowRoot ?? document
    const search = root.querySelector('form[aria-label="Search this folder"]')
    const nav = root.querySelector('nav[aria-label="Storage path"]')
    if (!search || !nav) return 0
    const a = search.getBoundingClientRect()
    const b = nav.getBoundingClientRect()
    const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
    return Math.round(ox * oy)
  })
}

// Focus can live inside the open shadow root; walk down to the real element.
async function focusedAriaLabel(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    let el: Element | null = document.activeElement
    while (el && el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
    return el?.getAttribute('aria-label')
  })
}

async function resetScroll(page: Page) {
  await page.evaluate(() => {
    const root = document.querySelector('usecloud-files-v0-4-0')?.shadowRoot ?? document
    const area = root.querySelector('[aria-busy]')
    if (area) area.scrollTop = 0
  })
}

// True when the explanation lies within the scroll region's visible window. The
// region clips its own content, so viewport bounds alone cannot prove the text is
// readable — the message must intersect the region's box. At compact 200% the
// explanation is taller than the window, so it is read across scroll positions;
// this proves keyboard scrolling brings it into view, not single-frame visibility.
async function messageInRegionView(page: Page, locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox()
  const region = await page.evaluate(() => {
    const root = document.querySelector('usecloud-files-v0-4-0')?.shadowRoot ?? document
    const r = root.querySelector('[aria-busy]')?.getBoundingClientRect()
    return r ? { top: r.top, bottom: r.bottom } : null
  })
  if (!box || !region) return false
  return box.y + box.height > region.top && box.y < region.bottom
}

// True when keyboard focus rests on the named, keyboard-focusable scroll region.
async function focusedScrollRegion(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    let el: Element | null = document.activeElement
    while (el && el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
    return el?.getAttribute('role') === 'region' && el.hasAttribute('tabindex')
  })
}

// Tab from the document start until the predicate holds, bounded so a missing
// target fails instead of hanging. Keeps keyboard traversal genuine and shared.
async function tabUntil(page: Page, reached: (page: Page) => Promise<boolean>, max: number) {
  for (let press = 0; press < max; press++) {
    if (await reached(page)) return true
    await page.keyboard.press('Tab')
  }
  return false
}

async function measureRows(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('usecloud-files-v0-4-0')?.shadowRoot ?? document
    const list = root.querySelector('ul[aria-label="Files and folders"]')
    const items = list ? [...list.querySelectorAll(':scope > li')] : []
    return items.map((li) => {
      const button = li.querySelector('button')
      const name = button?.querySelector('.truncate')
      const menu = li.querySelector('button[aria-label^="Actions for"]')
      const box = menu?.getBoundingClientRect()
      return {
        name: name?.textContent ?? '',
        title: name?.getAttribute('title') ?? '',
        ariaLabel: button?.getAttribute('aria-label') ?? '',
        clipped: name ? name.scrollWidth > name.clientWidth : false,
        menuW: box ? Math.round(box.width) : 0,
        menuH: box ? Math.round(box.height) : 0,
      }
    })
  })
}

test.describe('ordinary Files UI at 200% zoom', () => {
  test('list rows keep names readable, targets tappable and menus keyboard reachable', async ({
    page,
    colorScheme,
  }) => {
    await mockApi(page)
    await page.goto(
      '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
    )
    await expect(page.getByRole('button', { name: 'Notes.md', exact: true })).toBeVisible()
    await zoom200(page)

    expect(await overflow(page)).toEqual({ doc: 0, list: 0, scroll: 0 })
    // The breadcrumb rail must never paint over the search field at any zoom.
    expect(await searchNavOverlap(page)).toBe(0)

    const rows = await measureRows(page)
    expect(rows.map((row) => row.name)).toEqual([
      'Projects',
      'Image.svg',
      'Notes.md',
      'Shortcut.txt',
    ])
    for (const row of rows) {
      // Truncation contract: the full name stays available to assistive tech.
      expect(row.title).toBe(row.name)
      expect(row.ariaLabel).toBe(row.name)
      // 44px touch target doubled by 200% zoom.
      expect(row.menuW).toBeGreaterThanOrEqual(88)
      expect(row.menuH).toBeGreaterThanOrEqual(88)
    }
    // Short names render in full; only the 12-char fixture name may truncate.
    const shortNames = rows.filter((row) => row.name !== 'Shortcut.txt')
    expect(shortNames.every((row) => !row.clipped)).toBe(true)

    // At compact 200% the toolbar fills most of the viewport; document that
    // the list stays reachable by scrolling the content area.
    if ((page.viewportSize()?.width ?? 0) < 600) {
      const last = page.getByRole('button', { name: 'Shortcut.txt', exact: true })
      await last.scrollIntoViewIfNeeded()
      await expect(last).toBeInViewport()
    }

    // Keyboard traversal: Tab from the document start must reach the row's
    // Actions button without programmatic focus.
    const trigger = page.getByRole('button', { name: 'Actions for Projects', exact: true })
    const onActions = async () => (await focusedAriaLabel(page))?.startsWith('Actions for') === true
    expect(await tabUntil(page, onActions, 60)).toBe(true)
    await expect(trigger).toBeFocused()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await expect(menu).toContainText('Projects')
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()

    // Truncation contract: a row may clip its label, but the full name stays
    // discoverable — the object menu always carries the complete name.
    await page.getByRole('button', { name: 'Actions for Shortcut.txt', exact: true }).click()
    const shortcutMenu = page.getByRole('menu')
    await expect(shortcutMenu).toBeVisible()
    await expect(shortcutMenu).toContainText('Shortcut.txt')
    await page.keyboard.press('Escape')
    await expect(shortcutMenu).toBeHidden()
  })

  test('empty folder stays readable without horizontal overflow', async ({ page, colorScheme }) => {
    await mockApi(page, {}, true)
    await page.goto(
      '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
    )
    await expect(page.getByRole('heading', { name: 'No files here' })).toBeVisible()
    await expect(page.getByText(EMPTY_MESSAGE)).toBeVisible()
    await zoom200(page)

    expect(await overflow(page)).toEqual({ doc: 0, list: 0, scroll: 0 })
    expect(await searchNavOverlap(page)).toBe(0)
    const heading = await page.getByRole('heading', { name: 'No files here' }).boundingBox()
    expect(heading).not.toBeNull()
    expect(heading!.x).toBeGreaterThanOrEqual(0)
    expect(heading!.x + heading!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  })

  test('empty-folder explanation scrolls by keyboard and the last actions menu restores focus', async ({
    page,
    colorScheme,
  }) => {
    const theme = colorScheme === 'light' ? 'light' : 'dark'
    const compact = (page.viewportSize()?.width ?? 0) < 600

    // The read-only empty folder. At compact 200% zoom the toolbar leaves a short
    // content region and the explanation sits below the fold; it must be reachable
    // by keyboard alone — Tab into the named scroll region, then scroll with the
    // keyboard. No scrollIntoView and no programmatic scrollTop, so the scroll is
    // genuine keyboard reachability. Desktop shows the explanation in full.
    await mockApi(page, {}, true)
    await page.goto('/e2e/fixture.html?readonly=1&theme=' + theme)
    await expect(page.getByRole('heading', { name: 'No files here' })).toBeVisible()
    await zoom200(page)

    const message = page.getByText(EMPTY_MESSAGE)
    // Only the compact viewport pushes the explanation below the fold.
    if (compact) expect(await messageInRegionView(page, message)).toBe(false)

    expect(await tabUntil(page, focusedScrollRegion, 60)).toBe(true)
    // Keyboard-scroll to the end of the region. The explanation is taller than the
    // compact 200% window, so it is read across scroll positions rather than in a
    // single frame; End brings its end into the region's visible window. Poll so the
    // check waits for the scroll to settle instead of racing the keypress.
    await page.keyboard.press('End')
    await expect.poll(() => messageInRegionView(page, message)).toBe(true)

    // The file list: sequential Tab must reach the LAST row's actions menu, and
    // Escape must restore focus to that trigger.
    await page.unroute('**/api/apps/files/**')
    await mockApi(page)
    await page.goto('/e2e/fixture.html?readonly=1&theme=' + theme)
    await expect(page.getByRole('button', { name: 'Shortcut.txt', exact: true })).toBeVisible()
    await zoom200(page)

    const onLastMenu = async () => (await focusedAriaLabel(page)) === 'Actions for Shortcut.txt'
    expect(await tabUntil(page, onLastMenu, 80)).toBe(true)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
    // Radix restores focus to the trigger on the frame after the menu unmounts,
    // so poll for the restoration instead of racing the close.
    await expect.poll(() => focusedAriaLabel(page)).toBe('Actions for Shortcut.txt')
  })
})

// Opt-in evidence capture: writes real Chromium PNGs to docs/design/evidence.
// Skipped in normal runs unless USECLOUD_FILES_EVIDENCE=1.
const evidenceEnabled = process.env.USECLOUD_FILES_EVIDENCE === '1'
const evidenceDir = fileURLToPath(
  new URL('../../../../docs/design/evidence/files-compact-accessibility/', import.meta.url),
)

// Compact profiles capture the real 390x844 frame at initial scroll and with
// the file list scrolled into view, plus a 1600px-tall review frame: at 200%
// zoom the toolbar dominates the real viewport and the list sits below the
// fold. Desktop profiles use the real 1440x900 frame.
const variants = [
  { viewport: 'compact', width: 390, height: 844, theme: 'light' },
  { viewport: 'compact', width: 390, height: 844, theme: 'dark' },
  { viewport: 'desktop', width: 1440, height: 900, theme: 'light' },
  { viewport: 'desktop', width: 1440, height: 900, theme: 'dark' },
] as const

async function capture(page: Page, name: string) {
  await mkdir(evidenceDir, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(evidenceDir, `${name}.png`), animations: 'disabled' })
}

test.describe('compact accessibility evidence at 200% zoom', () => {
  test.skip(!evidenceEnabled, 'set USECLOUD_FILES_EVIDENCE=1 to capture evidence')

  for (const variant of variants) {
    test(`captures ${variant.viewport}-${variant.theme}`, async ({ page }) => {
      await page.setViewportSize({ width: variant.width, height: variant.height })
      await page.emulateMedia({ colorScheme: variant.theme })

      await mockApi(page)
      await page.goto(`/e2e/fixture.html?readonly=1&theme=${variant.theme}`)
      await expect(page.getByRole('button', { name: 'Notes.md', exact: true })).toBeVisible()
      await zoom200(page)
      expect(await overflow(page)).toEqual({ doc: 0, list: 0, scroll: 0 })

      if (variant.viewport === 'compact') {
        // Real 390x844 frame at initial scroll: toolbar dominates, list below fold.
        await capture(page, `list-200-compact-${variant.theme}-initial`)
        // Same frame with the file list scrolled into view (real reachability).
        const first = page.getByRole('button', { name: 'Projects', exact: true })
        await first.scrollIntoViewIfNeeded()
        await expect(first).toBeInViewport()
        await capture(page, `list-200-compact-${variant.theme}-list`)
        // Tall review frame keeps the whole content area in one image.
        await page.setViewportSize({ width: 390, height: 1600 })
        await resetScroll(page)
      }
      await capture(page, `list-200-${variant.viewport}-${variant.theme}`)

      await page.unroute('**/api/apps/files/**')
      await mockApi(page, {}, true)
      await page.goto(`/e2e/fixture.html?readonly=1&theme=${variant.theme}`)
      await expect(page.getByRole('heading', { name: 'No files here' })).toBeVisible()
      await zoom200(page)
      expect(await overflow(page)).toEqual({ doc: 0, list: 0, scroll: 0 })
      if (variant.viewport === 'compact') {
        // Real 390x844 frame: the 200% toolbar dominates the viewport, so the
        // explanation sits below the fold. Reach it by keyboard alone — Tab into
        // the named scroll region, then End — and capture the true regression
        // viewport, then keep a tall review frame.
        await page.setViewportSize({ width: 390, height: 844 })
        const message = page.getByText(EMPTY_MESSAGE)
        expect(await tabUntil(page, focusedScrollRegion, 60)).toBe(true)
        await page.keyboard.press('End')
        await expect.poll(() => messageInRegionView(page, message)).toBe(true)
        await capture(page, `empty-200-compact-${variant.theme}`)
        await page.setViewportSize({ width: 390, height: 1600 })
        await resetScroll(page)
        await capture(page, `empty-200-compact-${variant.theme}-tall`)
      } else {
        await capture(page, `empty-200-${variant.viewport}-${variant.theme}`)
      }
    })
  }
})
