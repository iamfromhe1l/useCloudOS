// Run against a local Storybook build. Use a fresh profile so zoom preferences
// never touch the user's browser. No API or service fixture is required.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'
import { chromium } from 'playwright'

const base = new URL(process.env.DS3_STORYBOOK_URL ?? 'http://127.0.0.1:8767')
const out = process.argv[2]
if (out) await mkdir(out, { recursive: true })
for (const zoom of [1, 2]) {
  const profile = await mkdtemp(path.join(tmpdir(), 'uc-fields-'))
  try {
    const level = Math.log(zoom) / Math.log(1.2)
    await mkdir(path.join(profile, 'Default'))
    await writeFile(
      path.join(profile, 'Default', 'Preferences'),
      JSON.stringify({
        partition: { per_host_zoom_levels: { x: { [base.hostname]: { zoom_level: level } } } },
      }),
    )
    const context = await chromium.launchPersistentContext(profile, {
      executablePath: process.env.DS3_CHROMIUM ?? '/usr/bin/chromium',
      viewport: null,
      args: ['--window-size=1440,900'],
      reducedMotion: 'reduce',
    })
    try {
      for (const theme of ['dark', 'light']) {
        for (const width of zoom === 1 ? [390, 1440] : [1440]) {
          const page = await context.newPage()
          if (zoom === 1) await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
          await page.goto(
            new URL(
              '/iframe.html?id=controls-fields--native&viewMode=story&globals=theme:' + theme,
              base,
            ).href,
          )
          const select = page.getByRole('combobox', { name: 'Location' })
          await expect(select).toBeVisible()
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
          await page.evaluate(() => globalThis.document.fonts.ready)
          const verify = async (state) => {
            const metrics = await page.evaluate(() => [
              globalThis.innerWidth,
              globalThis.document.documentElement.scrollWidth,
              globalThis.devicePixelRatio,
            ])
            expect(metrics).toEqual([width / zoom, width / zoom, zoom])
            // Storybook's a11y addon can own axe briefly after a render.
            // Retry only that busy signal, never a violation.
            let violations
            await expect
              .poll(async () => {
                try {
                  const audit = await new AxeBuilder({ page })
                    .include(state === 'dialog' ? '[role="dialog"]' : '#storybook-root')
                    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
                    .analyze()
                  violations = audit.violations
                  return true
                } catch (error) {
                  if (!String(error).includes('Axe is already running')) throw error
                  return false
                }
              })
              .toBe(true)
            expect(violations).toEqual([])
            if (out) {
              // Capture the physical viewport. Playwright's implicit CSS clip
              // otherwise crops the right and bottom halves at browser zoom.
              const session = await context.newCDPSession(page)
              const { data } = await session.send('Page.captureScreenshot', { format: 'png' })
              await session.detach()
              await writeFile(
                path.join(out, [state, width, theme, zoom].join('-') + '.png'),
                Buffer.from(data, 'base64'),
              )
            }
          }
          await verify('fields')
          await select.focus()
          await page.keyboard.press('ArrowDown')
          await expect(select).toHaveValue('shared')
          await expect(select).toHaveCSS('transition-duration', '0s')
          expect(await select.evaluate((el) => el.labels[0].offsetHeight)).toBeGreaterThanOrEqual(
            44,
          )
          const trigger = page.getByRole('button', { name: 'Review' })
          await page.keyboard.press('Tab')
          await expect(page.getByLabel('Folder')).toBeFocused()
          await page.keyboard.press('Tab')
          await expect(trigger).toBeFocused()
          await page.keyboard.press('Enter')
          const dialog = page.getByRole('dialog', { name: 'Review changes' })
          await expect(dialog).toBeVisible()
          await expect(dialog.getByRole('textbox')).toBeFocused()
          await verify('dialog')
          await page.keyboard.press('Escape')
          await expect(trigger).toBeFocused()
          await page.emulateMedia({ forcedColors: 'active' })
          await expect(page.getByLabel('Folder').locator('..')).toHaveCSS(
            'border-top-style',
            'dashed',
          )
          await page.emulateMedia({ forcedColors: 'none' })
          await page.goto(
            new URL(
              '/iframe.html?id=controls-fields--outlined&viewMode=story&globals=theme:' + theme,
              base,
            ).href,
          )
          const name = page.getByLabel('Team name')
          await expect(name).toBeVisible()
          await name.fill('Archive')
          await name.blur()
          await expect(name).toHaveValue('Archive')
          await verify('outlined')
          await page.close()
          console.log('Passed', theme, width, zoom)
        }
      }
    } finally {
      await context.close()
    }
  } finally {
    await rm(profile, { recursive: true, force: true })
  }
}
