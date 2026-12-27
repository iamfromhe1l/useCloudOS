import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { preparePage } from './helpers'

for (const theme of ['light', 'dark'] as const) {
  test('Review public GitHub metadata from Store in ' + theme, async ({ page, baseURL }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    const unexpected: string[] = []
    const calls: string[] = []
    const endpoint = '/api/v1/catalog/github/preview'
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (url.origin !== baseURL || (req.method() !== 'GET' && url.pathname !== endpoint))
        unexpected.push(url.pathname)
    })
    await preparePage(page, theme)
    const errors = [
      [404, 'GITHUB_NOT_FOUND', 'Public repository not found'],
      [429, 'GITHUB_BUSY', 'Two checks in progress'],
      [429, 'GITHUB_LIMIT', 'GitHub rate limit reached'],
      [503, 'GITHUB_UNAVAILABLE', 'GitHub metadata unavailable'],
      [422, 'GITHUB_UNSUPPORTED', 'Unsupported GitHub response'],
      [403, 'PERMISSION_DENIED', 'Administrator access required'],
    ] as const
    let failure: (typeof errors)[number] | undefined
    await page.route('**' + endpoint, (route) => {
      const req = route.request()
      expect(req.method()).toBe('POST')
      calls.push(req.postDataJSON())
      if (failure)
        return route.fulfill({ status: failure[0], json: { error: { code: failure[1] } } })
      return route.fulfill({
        json: { full_name: 'Example/Library', default_branch: 'main', archived: true, fork: true },
      })
    })
    await page.goto('/store')
    const options = page.getByRole('button', { name: 'Store options' })
    await options.press('Enter')
    await page.getByRole('menuitem', { name: 'Review GitHub repository' }).press('Enter')
    const back = page.getByRole('button', { name: 'All applications' })
    await expect(back).toBeFocused()
    const region = page.getByRole('region', { name: 'GitHub repository review' })
    const field = region.getByRole('textbox')
    await page.keyboard.press('Tab')
    await expect(field).toBeFocused()
    await field.fill('https://other.example/demo')
    await field.press('Enter')
    await expect(region.getByText('Unsupported repository reference')).toBeVisible()
    await field.fill('https://github.com/Example/Library/')
    expect(calls).toEqual([])
    await field.press('Enter')
    await expect(region.getByText('Example/Library')).toBeVisible()
    await expect(region.getByText(/Pause here/)).toBeVisible()
    await expect(region.getByText(/Check the fork/)).toBeVisible()
    await expect(region.locator('a')).toHaveCount(0)
    await expect(region.getByRole('button', { name: /install/i })).toHaveCount(0)
    expect(calls).toEqual(['example/library'])
    async function evidence(state: string) {
      const axe = await new AxeBuilder({ page })
        .include('[aria-label="GitHub repository review"]')
        .analyze()
      expect(axe.violations).toEqual([])
      expect(await region.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      if (process.env.GITHUB_REVIEW_EVIDENCE)
        await page.screenshot({
          path: resolve(
            process.env.GITHUB_REVIEW_EVIDENCE,
            state + '-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
    }
    await evidence('plan')
    await field.fill('example/another')
    await expect(region.getByText('Review plan')).toHaveCount(0)
    for (const error of errors) {
      failure = error
      await field.press('Enter')
      await expect(region.getByText(error[2])).toBeVisible()
      if (error[1] === 'GITHUB_LIMIT') await evidence('limited')
    }
    expect(calls).toHaveLength(1 + errors.length)
    await region.getByRole('button', { name: 'Clear' }).press('Enter')
    await expect(field).toHaveValue('')
    await expect(field).toBeFocused()
    await back.press('Enter')
    await expect(options).toBeFocused()
    expect(unexpected).toEqual([])
  })
}
