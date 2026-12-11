import { expect, type Locator, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

// Measure the actual painted backing under a rendered text range. Hiding only
// the text leaves the gradient, backdrop blur and nested glass intact.
async function textContrast(page: Page, target: Locator) {
  const reading = await target.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const box = range.getBoundingClientRect()
    return {
      x: Math.round((box.left + box.right) / 2),
      y: Math.round((box.top + box.bottom) / 2),
      color: getComputedStyle(el).color,
    }
  })
  await target.evaluate((el) => {
    el.setAttribute('data-contrast-sample', '')
    ;(el as HTMLElement).style.visibility = 'hidden'
  })
  const png = await page.screenshot({ animations: 'disabled' }).finally(async () => {
    await page.locator('[data-contrast-sample]').evaluate((el) => {
      ;(el as HTMLElement).style.removeProperty('visibility')
      el.removeAttribute('data-contrast-sample')
    })
  })
  return page.evaluate(
    async ({ reading, png }) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }),
      )
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const background = Array.from(context.getImageData(reading.x, reading.y, 1, 1).data).slice(
        0,
        3,
      )
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = reading.color
      context.fillRect(0, 0, 1, 1)
      const foreground = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
      const luminance = (rgb: number[]) =>
        rgb
          .map((v) => v / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0)
      const a = luminance(background),
        b = luminance(foreground)
      return { foreground, background, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) }
    },
    { reading, png: png.toString('base64') },
  )
}

test('actual window title and shared pane remain readable against default and synthetic high contrast wallpaper', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop')
  await preparePage(page, 'dark')
  await page.goto('/settings')
  for (const theme of ['dark', 'light']) {
    await page.evaluate((mode) => localStorage.setItem('usecloudos-theme-mode', mode), theme)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const title = page.locator('[data-app-window] h1 span').first()
    const pane = page
      .getByRole('tab', { name: 'Storage', exact: true })
      .getByText('Storage', { exact: true })
    await expect(title).toBeVisible()
    await expect(pane).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    for (const scene of ['default', 'extreme']) {
      if (scene === 'extreme') {
        await page.locator('[data-wallpaper-kind]').evaluate((el, mode) => {
          el.setAttribute('data-wallpaper-kind', 'image')
          ;(el as HTMLElement).style.backgroundImage =
            mode === 'dark'
              ? 'linear-gradient(90deg, white 0 50%, black 50% 100%)'
              : 'linear-gradient(90deg, black 0 50%, white 50% 100%)'
        }, theme)
      }
      const heading = await textContrast(page, title)
      const sidebar = await textContrast(page, pane)
      expect(heading.ratio).toBeGreaterThanOrEqual(4.5)
      expect(sidebar.ratio).toBeGreaterThanOrEqual(4.5)
      console.log(JSON.stringify({ theme, scene, heading, sidebar }))
      await page.screenshot({
        path: info.outputPath(theme + '-' + scene + '.png'),
        animations: 'disabled',
      })
    }
  }
})
