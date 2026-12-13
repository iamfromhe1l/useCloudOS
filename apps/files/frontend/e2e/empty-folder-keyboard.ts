import { expect, type Locator, type Page } from '@playwright/test'

// The read-only empty-folder explanation, shared by the regression and evidence.
export const EMPTY_MESSAGE = 'Shared storage is read-only, so files cannot be added here.'

// Count complete rendered text fragments, including the heading, in reading order.
// An element bounding box alone can intersect the scrollport with only its tail.
export async function readEmptyLines(
  page: Page,
  capture?: (page: Page, name: string) => Promise<void>,
) {
  const region = page.getByRole('region', { name: 'Files content' })
  await expect(region.locator('h2 + p')).toHaveText(EMPTY_MESSAGE)
  let covered = 0
  for (let step = 0; step < 32; step++) {
    await expect(region).toBeFocused()
    const { top, lines } = await region.evaluate((el) => {
      const clip = el.getBoundingClientRect()
      const lines = ['h2', 'h2 + p'].flatMap((selector) => {
        const text = el.querySelector(selector)!
        const range = document.createRange()
        range.selectNodeContents(text)
        const rects = [...range.getClientRects()].filter((r) => r.width && r.height)
        if (!rects.length) throw new Error('Missing empty-state text')
        return rects.map(
          (r) =>
            r.top >= Math.max(0, clip.top + el.clientTop + 3) &&
            r.bottom <= Math.min(innerHeight, clip.top + el.clientTop + el.clientHeight - 3) &&
            r.left >= Math.max(0, clip.left + el.clientLeft) &&
            r.right <= Math.min(innerWidth, clip.left + el.clientLeft + el.clientWidth),
        )
      })
      return { top: el.scrollTop, lines }
    })
    const before = covered
    while (lines[covered]) covered++
    if (covered > before && capture)
      await capture(page, 'empty-200-compact-through-line-' + covered)
    if (covered === lines.length) return
    await page.keyboard.press('ArrowDown')
    await expect
      .poll(
        () =>
          region.evaluate(async (el) => {
            const pos = el.scrollTop
            await new Promise(requestAnimationFrame)
            return pos === el.scrollTop ? pos : -1
          }),
        { message: 'Keyboard scroll stalled before line ' + (covered + 1) },
      )
      .toBeGreaterThan(top)
  }
  throw new Error('Incomplete empty-state keyboard traversal')
}

// True when keyboard focus rests on the named, keyboard-focusable scroll region.
export async function focusedScrollRegion(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    let el: Element | null = document.activeElement
    while (el && el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
    return (
      el?.getAttribute('role') === 'region' &&
      el.getAttribute('aria-label') === 'Files content' &&
      el.hasAttribute('tabindex')
    )
  })
}

export async function resetScroll(page: Page) {
  await page.evaluate(() => {
    const root = document.querySelector('usecloud-files-v0-6-0')!.shadowRoot!
    const area = root.querySelector('[role=region][aria-label="Files content"]')
    if (area) area.scrollTop = 0
  })
}

// True when the explanation lies within the scroll region's visible window. The
// region clips its own content, so viewport bounds alone cannot prove the text is
// readable — the message must intersect the region's box. At compact 200% the
// explanation is taller than the window, so it is read across scroll positions;
// this proves keyboard scrolling brings it into view, not single-frame visibility.
export async function messageInRegionView(page: Page, locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox()
  const region = await page.evaluate(() => {
    const root = document.querySelector('usecloud-files-v0-6-0')!.shadowRoot!
    const r = root
      .querySelector('[role=region][aria-label="Files content"]')
      ?.getBoundingClientRect()
    return r ? { top: Math.max(0, r.top), bottom: Math.min(innerHeight, r.bottom) } : null
  })
  if (!box || !region) return false
  return box.y + box.height > region.top && box.y < region.bottom
}
