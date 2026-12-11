import { expect, test } from '@playwright/test'

import { preparePage } from './helpers'

test('glass tokens are actually opaque under system or explicit reduced transparency', async ({
  page,
}) => {
  await preparePage(page, 'dark')
  await page.goto('/')
  const client = await page.context().newCDPSession(page)
  const media = (features: { name: string; value: string }[]) =>
    client.send('Emulation.setEmulatedMedia', { features })
  const read = () =>
    page.evaluate(() => {
      const probe = document.createElement('div')
      probe.style.forcedColorAdjust = 'none'
      probe.style.backdropFilter = 'var(--uc-glass-blur)'
      document.body.append(probe)
      const context = document.createElement('canvas').getContext('2d')!
      const alpha = (token: string) => {
        probe.style.backgroundColor = 'var(' + token + ')'
        context.clearRect(0, 0, 1, 1)
        context.fillStyle = getComputedStyle(probe).backgroundColor
        context.fillRect(0, 0, 1, 1)
        return context.getImageData(0, 0, 1, 1).data[3]
      }
      const result = {
        fill: alpha('--uc-glass-fill'),
        pane: alpha('--uc-glass-pane'),
        blur: getComputedStyle(probe).backdropFilter,
      }
      probe.remove()
      return result
    })
  for (const theme of ['dark', 'light']) {
    await media([])
    await page.evaluate((mode) => {
      localStorage.setItem('usecloudos-theme-mode', mode)
      localStorage.removeItem('usecloudos-reduce-transparency')
    }, theme)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const normal = await read()
    expect(normal.fill).toBeLessThan(255)
    expect(normal.pane).toBeLessThan(255)
    expect(normal.blur).toBe('blur(28px)')
    await media([{ name: 'prefers-reduced-transparency', value: 'reduce' }])
    expect(
      await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches),
    ).toBe(true)
    const os = await read()
    expect(os).toEqual({ fill: 255, pane: 255, blur: 'none' })
    await media([{ name: 'forced-colors', value: 'active' }])
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true)
    const forced = await read()
    expect(forced).toEqual({ fill: 255, pane: 255, blur: 'none' })
    await media([])
    await page.evaluate(() => localStorage.setItem('usecloudos-reduce-transparency', 'true'))
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-reduce-transparency', 'true')
    const explicit = await read()
    expect(explicit).toEqual({ fill: 255, pane: 255, blur: 'none' })
    console.log(JSON.stringify({ theme, normal, os, forced, explicit }))
  }
})
