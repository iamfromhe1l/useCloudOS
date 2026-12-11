import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

async function recordRecipeContrast(page: Page) {
  await page.addInitScript(() => {
    const frames: { theme: string; foreground: string; background: string; contrast: number }[] = []
    Object.assign(window, { recipeContrastFrames: frames })
    const luminance = (color: string) => {
      const channels =
        color
          .match(/\d+(?:\.\d+)?/g)
          ?.slice(0, 3)
          .map(Number) ?? []
      return channels.reduce((sum, channel, index) => {
        const value = channel / 255
        return (
          sum +
          [0.2126, 0.7152, 0.0722][index]! *
            (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        )
      }, 0)
    }
    const sample = () => {
      const button = document.querySelector('#storybook-root .pill-button')
      if (button?.checkVisibility() && button.getBoundingClientRect().width > 0) {
        let surface: Element | null = button
        while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') {
          surface = surface.parentElement
        }
        if (surface) {
          const foreground = getComputedStyle(button).color
          const background = getComputedStyle(surface).backgroundColor
          const fg = luminance(foreground)
          const bg = luminance(background)
          frames.push({
            theme: document.documentElement.dataset.theme ?? 'initial',
            foreground,
            background,
            contrast: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
          })
        }
      }
      if (frames.length < 120) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
}

for (const theme of ['light', 'dark']) {
  for (const state of ['empty', 'invalid']) {
    test('Store recipes ' + state + ' source in ' + theme, async ({ page }, info) => {
      test.skip(
        !process.env.USECLOUD_RECIPE_STORYBOOK ||
          !['compact', 'desktop'].includes(info.project.name),
      )
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.origin === 'http://127.0.0.1:6006' && !url.pathname.startsWith('/api/'))
          return route.continue()
        unexpected.push(url.pathname)
        return route.abort()
      })
      const checkInitialContrast =
        theme === 'light' && state === 'empty' && info.project.name === 'desktop'
      if (checkInitialContrast) await recordRecipeContrast(page)
      await page.goto(
        '/iframe.html?id=catalog-store-recipes-states--' +
          state +
          '&globals=theme:' +
          theme +
          ';a11y.manual:true&viewMode=story',
      )
      if (state === 'empty') await expect(page.getByText('No local recipes')).toBeVisible()
      else {
        await page.getByRole('button', { name: 'Sample collection' }).click()
        await expect(page.getByRole('alert')).toContainText('Recipe not available')
      }
      const { violations } = await new AxeBuilder({ page })
        .include('#storybook-root')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
      ).toEqual([])
      if (checkInitialContrast) {
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
        // Include the first post-application frame; the axe scan above is unchanged.
        await page.evaluate(
          () =>
            new Promise<void>((done) =>
              requestAnimationFrame(() => requestAnimationFrame(() => done())),
            ),
        )
        const frames = await page.evaluate(
          () =>
            (window as unknown as { recipeContrastFrames: { theme: string; contrast: number }[] })
              .recipeContrastFrames,
        )
        await info.attach('recipe-visible-frame-contrast', {
          body: JSON.stringify(frames),
          contentType: 'application/json',
        })
        expect(frames.length).toBeGreaterThan(0)
        expect(frames.at(-1)?.theme).toBe('light')
        expect(Math.min(...frames.map(({ contrast }) => contrast))).toBeGreaterThanOrEqual(4.5)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      expect(unexpected).toEqual([])
      if (process.env.USECLOUD_STORE_RECIPES_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_STORE_RECIPES_EVIDENCE,
            'source-' + state + '-' + info.project.name + '-' + theme + '.png',
          ),
          fullPage: true,
          animations: 'disabled',
        })
      }
    })
  }
}
