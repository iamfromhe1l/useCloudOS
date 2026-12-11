import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const deps = process.env.DS3_DEPS || path.resolve('node_modules')
const { chromium } = await import(
  pathToFileURL(path.join(deps, 'playwright/index.mjs'))
)
const input = path.resolve(process.argv[2] || '/tmp/ds3-premium')
const output = path.resolve(
  process.argv[3] || 'docs/design/evidence/design-3-premium',
)
fs.mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.DS3_CHROMIUM || '/usr/bin/chromium',
  headless: true,
})
try {
  for (const name of [
    'home-configured',
    'home-control',
    'files-desktop',
    'home-clean',
    'files-compact',
    'backup-dark',
  ]) {
    const width = name === 'files-compact' ? 390 : 1440,
      height = name === 'files-compact' ? 844 : 900
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: 1,
    })
    const errors = [],
      requests = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url())
    })
    await page.setContent(
      fs.readFileSync(path.join(input, name + '.html'), 'utf8'),
    )
    await page.evaluate(() => document.fonts.ready)
    if (name === 'home-control') {
      const trigger = page.getByRole('button', {
        name: 'Control Center',
        exact: true,
      })
      await trigger.focus()
      await page.keyboard.press('Enter')
      if (
        !(await page
          .getByRole('button', { name: 'Close Control Center' })
          .evaluate((e) => e === document.activeElement))
      )
        throw Error('Control focus')
      await page.keyboard.press('Escape')
      if (!(await trigger.evaluate((e) => e === document.activeElement)))
        throw Error('Return focus')
      await page.keyboard.press('Enter')
    }
    const fit = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      font: document.fonts.check('400 15px "Roboto Flex"'),
    }))
    if (
      fit.width > width ||
      fit.height > height ||
      !fit.font ||
      errors.length ||
      requests.length
    )
      throw Error(name + ' ' + JSON.stringify({ fit, errors, requests }))
    // Axe rules apply to rendered concept, with all product operations deliberately inert.
    const axe = path.join(deps, 'axe-core/axe.min.js')
    if (fs.existsSync(axe)) {
      await page.addScriptTag({ path: axe })
      const violations = await page.evaluate(async () =>
        (await window.axe.run()).violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      )
      if (violations.length)
        throw Error(name + ' ' + JSON.stringify(violations))
    }
    await page.screenshot({ path: path.join(output, name + '.png') })
    console.log(name, width, height, 'PASS')
    await page.close()
  }
  console.log('Chromium', browser.version())
} finally {
  await browser.close()
}
