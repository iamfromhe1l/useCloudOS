import { pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
const deps = process.env.DS3_DEPS || path.resolve('node_modules')
const { chromium } = await import(pathToFileURL(path.join(deps, 'playwright/index.mjs')))
const input = path.resolve(process.argv[2] || '/tmp/usecloud-ds3')
const output = path.resolve(process.argv[3] || 'docs/design/evidence/design-3-concepts')
fs.mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.DS3_CHROMIUM || '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox'],
})
try {
  for (const [name, width, height, action, nav] of [
    ['home-moss', 1440, 900, 'Explore Store', 'home-store-preview'],
    ['home-lavender', 1440, 900],
    ['files-compact', 390, 844, 'Actions for House insurance.pdf', 'files-actions-preview'],
    ['backup-dark', 1440, 900, 'Review recovery', 'backup-recovery-preview'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.setContent(fs.readFileSync(path.join(input, name + '.html'), 'utf8'), {
      waitUntil: 'load',
    })
    await page.evaluate(() => document.fonts.ready)
    if (!(await page.evaluate(() => document.fonts.check('400 15px "Roboto Flex"'))))
      throw new Error('Font missing')
    const fit = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth,
      h: document.documentElement.scrollHeight,
    }))
    if (fit.w > width || fit.h > height || errors.length)
      throw new Error(name + ' ' + JSON.stringify({ fit, errors }))
    await page.screenshot({ path: path.join(output, name + '.png') })
    if (action) {
      const trigger = page.getByRole('button', { name: action, exact: true })
      await trigger.focus()
      await page.keyboard.press('Enter')
      await page.locator('dialog[open]').waitFor()
      await page.screenshot({ path: path.join(output, nav + '.png') })
      await page.keyboard.press('Escape')
      if (await page.locator('dialog[open]').count()) throw new Error('Dialog did not close')
      if (!(await trigger.evaluate((e) => document.activeElement === e)))
        throw new Error('Focus did not return')
    }
    await page.close()
  }
  console.log(
    'Chromium ' +
      browser.version() +
      ': four layouts, three concept overlays, keyboard close/focus return PASS',
  )
} finally {
  await browser.close()
}
