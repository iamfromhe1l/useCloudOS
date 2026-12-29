import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('grid preserves keyboard navigation, grouped commands and pinned folders across breakpoints', async ({
  page,
  colorScheme,
}, info) => {
  const long = 'Home insurance and yearly payments for a very long filename.pdf'
  await page.route('**/api/apps/files/**', (r) => {
    const u = new URL(r.request().url()),
      path = u.searchParams.get('path') || ''
    if (r.request().method() !== 'GET') return r.abort()
    if (u.pathname.endsWith('/root'))
      return r.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          totalBytes: 4096,
          availableBytes: 1024,
          maxUploadBytes: 1024,
        },
      })
    const entries = (
      path ? ['Albums', long, 'Cove.jpg', 'Journal.md', 'Project.zip', 'Travel.png'] : ['Documents']
    ).map((name, i) => ({
      name,
      path: [path, name].filter(Boolean).join('/'),
      kind: i ? 'file' : 'directory',
      size: i * 1024,
      modifiedAt: '2026-12-04T12:00:00Z',
    }))
    return r.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
  })
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/e2e/fixture.html?family&theme=' + colorScheme)
  await btn('Documents').press('Enter')
  await expect(btn(long)).toBeVisible()
  const compact = page.viewportSize()!.width < 840
  if (compact) await page.getByText('Favorites · this session').press('Enter')
  await btn('Pin current folder').press('Enter')
  await expect(btn('Open favorite Documents')).toBeVisible()
  await page.screenshot({ path: info.outputPath('pins.png') })
  if (compact) await page.getByText('Favorites · this session').press('Enter')
  await btn('Upload files').focus()
  for (const name of ['Upload folder', 'New folder', 'Select items', 'View']) {
    await page.keyboard.press('Tab')
    await expect(btn(name)).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await page.getByRole('menuitemradio', { name: 'Grid', exact: true }).press('Enter')
  await btn(long).press('Enter')
  await expect(btn(long)).toHaveAttribute('aria-pressed', 'true')
  const measure = async () => {
    const boxes = await page.locator('.files-command-set button').evaluateAll((nodes) =>
      nodes.map((b) => {
        const { width, height, x, y } = b.getBoundingClientRect()
        return { width, height, x, y }
      }),
    )
    expect(boxes).toHaveLength(5)
    expect(
      await page.locator('.files-command-set').evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).toBe(true)
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    for (const [i, b] of boxes.entries()) {
      if (i < 2) continue
      const prev = boxes[i - 1]
      expect(b.y).toBe(prev.y)
      expect(b.x - prev.x - prev.width).toBeGreaterThanOrEqual(0)
      expect(b.x - prev.x - prev.width).toBeLessThanOrEqual(8)
    }
    if (page.viewportSize()!.width >= 390) expect(boxes[0].y).toBe(boxes[1].y)
    expect(await page.locator('.files-grid').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    )
  }
  // Exercise wider text metrics independently of the runner's installed fonts.
  const commands = page.locator('.files-command-set button')
  const widerText = async (on: boolean) =>
    commands.evaluateAll((buttons, enabled) => {
      for (const button of buttons)
        (button as HTMLElement).style.letterSpacing = enabled ? '0.09em' : ''
    }, on)
  await measure()
  await page.screenshot({ path: info.outputPath('grid.png') })
  await btn('Actions for ' + long).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const panel = page.locator('[data-entry-details]')
  await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused()
  if (!compact) await measure()
  await page.screenshot({ path: info.outputPath('grid-details.png') })
  if (!compact) {
    await widerText(true)
    await measure()
    await widerText(false)
  }
  await page.keyboard.press('Escape')
  await expect(btn('Actions for ' + long)).toBeFocused()
  for (const width of [375, 376, 377, 383, 384, 385, 390, 790, 792, 793, 794, 839, 840, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    await measure()
    if (width === 377 || width === 390) {
      await widerText(true)
      await measure()
      await widerText(false)
    }
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('usecloud-files-v0-7-0')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([])
})
