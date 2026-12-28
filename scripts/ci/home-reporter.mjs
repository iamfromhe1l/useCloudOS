// Sidecar for the existing strict Home run. Never serialize errors, URLs or traces.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { chromium } from 'playwright'

export default class HomeReporter {
  rows = []

  screenshots = new Map()
  onStepEnd(test, result, step) {
    if (result.retry || step.category !== 'expect' || !step.title.includes('toHaveScreenshot('))
      return
    const names = this.screenshots.get(test.id) ?? []
    names.push({ file: step.params?.expected, status: step.error ? 'failed' : 'passed' })
    this.screenshots.set(test.id, names)
  }
  onTestEnd(test, result) {
    if (result.retry !== 0) return
    const project = test.parent.project()
    this.launchOptions = project.use.launchOptions
    this.output = project.outputDir
    this.rows.push({
      project: project.name,
      viewport: project.use.viewport,
      title: test.title,
      status: result.status,
      screenshots: this.screenshots.get(test.id) ?? [],
    })
  }

  async onEnd() {
    if (!this.rows.length) return
    const browser = await chromium.launch(this.launchOptions)
    const chromiumVersion = browser.version()
    await browser.close()

    mkdirSync(this.output, { recursive: true })
    writeFileSync(
      resolve(this.output, 'home-first.json'),
      JSON.stringify({ chromiumVersion, rows: this.rows }),
      { flag: 'wx' },
    )
  }
}
