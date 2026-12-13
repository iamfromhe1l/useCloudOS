import { expect, test } from '@playwright/test'

import { filesFixture } from './files-fixture'

test('window glass plane preserves viewport-relative Files operation portal', async ({
  page,
}, info) => {
  test.skip(!['desktop', 'compact'].includes(info.project.name))
  await filesFixture(page, 'dark')
  const mutations: string[] = []
  await page.route('**/api/apps/files/entries?*', async (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    mutations.push(route.request().method())
    await route.abort()
  })
  await page.goto('/apps/files')
  const frame = page.locator('[data-app-window]')
  const open = async () => {
    const action = page.getByRole('button', { name: 'Actions for photo.jpg' })
    await action.click()
    await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
    return page.getByRole('dialog', { name: 'Rename entry' })
  }
  for (const scale of info.project.name === 'compact' ? [100, 200] : [100]) {
    if (scale === 200) {
      await page.addStyleTag({ content: 'html {font-size:200% !important}' })
      await expect(page.locator('html')).toHaveCSS('font-size', '32px')
    }
    const dialog = await open()
    await expect(dialog).toBeVisible()
    const geometry = await dialog.evaluate((el) => {
      const r = el.getBoundingClientRect()
      // The actual overlay is rendered into the same portal root as the dialog.
      const overlay = el.previousElementSibling!
      const o = overlay.getBoundingClientRect()
      return {
        centerError: [
          Math.abs((r.left + r.right) / 2 - innerWidth / 2),
          Math.abs((r.top + r.bottom) / 2 - innerHeight / 2),
        ],
        width: innerWidth,
        height: innerHeight,
        overlay: { x: o.x, y: o.y, width: o.width, height: o.height },
        dialog: { x: r.x, y: r.y, width: r.width, height: r.height },
      }
    })
    expect(geometry.centerError[0]).toBeLessThanOrEqual(1)
    expect(geometry.centerError[1]).toBeLessThanOrEqual(1)
    expect(geometry.overlay).toEqual({ x: 0, y: 0, width: geometry.width, height: geometry.height })
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeInViewport({ ratio: 1 })
    await expect(frame).toHaveCSS('backdrop-filter', 'none')
    expect(await frame.evaluate((el) => getComputedStyle(el, '::before').backdropFilter)).toBe(
      'blur(28px)',
    )
    await page.screenshot({
      path: info.outputPath('rename-' + scale + '.png'),
      animations: 'disabled',
    })
    console.log(JSON.stringify({ project: info.project.name, scale, ...geometry }))
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
  }
  await page.evaluate(() => localStorage.setItem('usecloudos-reduce-transparency', 'true'))
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-reduce-transparency', 'true')
  expect(await frame.evaluate((el) => getComputedStyle(el, '::before').backdropFilter)).toBe('none')
  expect(mutations).toEqual([])
})
