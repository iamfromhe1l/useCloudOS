import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

export function registerRecipeSourceTests() {
  for (const theme of ['dark', 'light']) {
    test('Documented tool source in ' + theme, async ({ page, baseURL }, info) => {
      test.skip(!['desktop', 'compact'].includes(info.project.name))
      const calls: string[] = []
      const unexpected: string[] = []
      const endpoint = '/api/v1/catalog/github/preview'
      page.on('request', (r) => {
        const url = new URL(r.url())
        if (url.origin !== baseURL || (r.method() !== 'GET' && url.pathname !== endpoint))
          unexpected.push(url.pathname)
      })
      await preparePage(page, theme)
      let mode = 'exact'
      let release!: () => void
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**' + endpoint, async (route) => {
        expect(route.request().method()).toBe('POST')
        calls.push(route.request().postDataJSON())
        if (mode === 'denied')
          return route.fulfill({ status: 403, json: { error: { code: 'PERMISSION_DENIED' } } })
        if (mode === 'slow') await gate
        return route.fulfill({
          json: {
            full_name: mode === 'mismatch' ? 'example/other' : 'restic/restic',
            default_branch: 'fixture-branch',
            archived: false,
            fork: false,
          },
        })
      })
      await page.goto('/store')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await button('Recipes').press('Enter')
      await button('Shared files and recovery').press('Enter')
      const toggle = button('Review Restic 0.20.0 source')
      await toggle.press('Enter')
      const region = page.getByRole('region', { name: 'Requirement source review' })
      const repo = region.getByRole('textbox', { name: 'Repository to compare' })
      const tag = region.getByRole('textbox', { name: 'Release tag to compare' })
      const check = button('Check GitHub')
      const result = region.getByText('fixture-branch')
      async function capture(name: string) {
        await page.evaluate(() => document.fonts.ready)
        await assertShellGeometry(page)
        const { violations } = await new AxeBuilder({ page })
          .include('[data-app-window]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        expect(violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual(
          [],
        )
        await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
      }
      await page.keyboard.press('Tab')
      await expect(repo).toBeFocused()
      await expect(region.getByText('Release tag not compared')).toBeVisible()
      await repo.fill('example/other')
      await tag.fill('v0.20.1')
      await expect(region.getByText('Repository name differs from the README')).toBeVisible()
      await expect(region.getByText('Release tag differs from the README')).toBeVisible()
      await expect(check).toBeDisabled()
      await region.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await capture('different')
      await repo.fill('Restic/Restic')
      await tag.fill('v0.20.0')
      await tag.press('Enter')
      await expect(region.getByText('Exact tag label matches the README')).toBeVisible()
      expect(calls).toEqual([])
      await page.keyboard.press('Tab')
      await expect(check).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(result).toBeVisible()
      await expect(region.getByText(/Release existence/)).toBeVisible()
      await check.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await capture('checked')
      await tag.fill('V0.20.0')
      await expect(result).toHaveCount(0)
      await expect(region.getByText('Release tag differs from the README')).toBeVisible()
      mode = 'mismatch'
      await check.press('Enter')
      await expect(region.getByText('Unsupported GitHub response')).toBeVisible()
      mode = 'denied'
      await check.press('Enter')
      await expect(region.getByText('Administrator access required')).toBeVisible()
      mode = 'slow'
      await check.press('Enter')
      await expect.poll(() => calls.length).toBe(4)
      await button('Cancel check').press('Enter')
      await expect(button('Clear result')).toBeFocused()
      release()
      await expect(region.getByText('Public repository identity unconfirmed.')).toBeVisible()
      await toggle.press('Space')
      await expect(region).toHaveCount(0)
      await toggle.press('Space')
      await expect(repo).toHaveValue('')
      await expect(tag).toHaveValue('')
      await expect(result).toHaveCount(0)
      expect(calls).toEqual(Array(4).fill('restic/restic'))
      expect(unexpected).toEqual([])
    })
  }
}
