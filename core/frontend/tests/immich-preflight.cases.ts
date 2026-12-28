import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

export function registerImmichPreflight(accessible: (page: Page) => Promise<void>) {
  for (const theme of ['light', 'dark'] as const) {
    test('Immich offline preflight in ' + theme, async ({ page }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      await preparePage(page, theme)
      await page.goto('/apps/containers')
      await page.getByRole('link', { name: 'Compose preview' }).click()
      const input = page.getByLabel('Choose local Compose file')
      const preview = page.getByRole('button', { name: 'Preview', exact: true })
      const report = page.getByRole('region', { name: 'Immich requirements' })
      const requests: string[] = []
      page.on('request', (req) => {
        if (
          new URL(req.url()).pathname.startsWith('/api/apps/containers/') ||
          req.method() !== 'GET'
        )
          requests.push(req.method())
      })
      await page.getByRole('button', { name: 'Review Immich v3.4.2' }).press('Enter')
      await expect(page.getByRole('region', { name: 'Compose preview', exact: true })).toBeFocused()
      await expect(report.getByText(/Built-in release profile/)).toBeVisible()
      await expect(report.getByText('Publisher and readiness')).toBeVisible()
      await expect(report.getByText(/does not enable home access/)).toBeVisible()
      await expect(page.getByRole('button', { name: /^(Install|Open)$/ })).toHaveCount(0)
      await report.getByRole('button', { name: 'Linux arm64' }).press('Enter')
      await expect(report.getByText(/Incompatible/)).toBeVisible()
      await report.getByRole('button', { name: 'Shared with media' }).press('Enter')
      await expect(report.getByText(/Storage conflict/)).toBeVisible()
      await expect(report.getByText('Conflict', { exact: true })).toHaveCount(2)
      await expect(report.getByText('4 unresolved')).toBeVisible()
      const enlarged = await page.addStyleTag({ content: 'html {font-size:200%}' })
      expect(await report.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await enlarged.evaluate((node) => (node as HTMLElement).remove())
      await accessible(page)
      if (process.env.USECLOUD_COMPOSE_EVIDENCE)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_COMPOSE_EVIDENCE,
            'built-in-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
      await page.getByRole('button', { name: 'Clear', exact: true }).press('Enter')
      await expect(report).toHaveCount(0)
      const candidate = new URL(
        '../../backend/internal/apppackage/testdata/immich-v3.4.2/candidate.yaml',
        import.meta.url,
      )
      await input.setInputFiles(fileURLToPath(candidate))
      await expect(preview).toBeEnabled()
      await preview.press('Enter')
      await expect(report.getByText('Installation blocked')).toBeVisible()
      await expect(report.getByText(/Target unknown/)).toBeVisible()
      await expect(report.getByText('Database credential')).toBeVisible()
      await expect(report.getByText('Local address')).toBeVisible()
      await expect(report.getByText('Private network')).toBeVisible()
      await expect(report.getByText('Volume ownership')).toBeVisible()
      await expect(report.locator('ol li')).toHaveText([
        /database.*\/var\/lib\/postgresql\/data/,
        /immich-machine-learning.*\/cache/,
        /redis.*No volume/,
        /immich-server.*\/data/,
      ])
      await accessible(page)
      if (process.env.USECLOUD_COMPOSE_EVIDENCE)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_COMPOSE_EVIDENCE,
            'preflight-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
      await report.getByText('Database credential').scrollIntoViewIfNeeded()
      if (process.env.USECLOUD_COMPOSE_EVIDENCE)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_COMPOSE_EVIDENCE,
            'requirements-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
      await report.getByRole('button', { name: 'Linux arm64' }).press('Enter')
      await expect(report.getByText(/Incompatible/)).toBeVisible()
      await report.getByRole('button', { name: 'Shared with media' }).click()
      await expect(report.getByText(/Storage conflict/)).toBeVisible()
      await report.getByRole('button', { name: 'Network share' }).click()
      await expect(report.getByText(/Unsupported database/)).toBeVisible()
      await report.getByRole('button', { name: 'Linux amd64' }).click()
      await report.getByRole('button', { name: 'Separate local volume' }).click()
      await expect(report.getByText('Conflict', { exact: true })).toHaveCount(0)
      await expect(report.getByText('Hardware unverified')).toBeVisible()
      await expect(report.getByText('Volume unverified')).toBeVisible()
      await expect(report.getByText(/x86-64-v2/)).toBeVisible()
      await expect(report.getByText('Installation blocked')).toBeVisible()
      const clear = page.getByRole('button', { name: 'Clear', exact: true })
      await clear.click()
      await input.setInputFiles(fileURLToPath(candidate))
      await expect(preview).toBeEnabled()
      // Delay the real digest so keyboard navigation wins the race deterministically.
      await page.evaluate(() => {
        const original = crypto.subtle.digest.bind(crypto.subtle)
        const gate = new Promise<void>((resolve) => {
          window.addEventListener('finish-comparison', () => resolve(), { once: true })
        })
        crypto.subtle.digest = async (...args: Parameters<SubtleCrypto['digest']>) => {
          crypto.subtle.digest = original
          await gate
          return original(...args)
        }
      })
      await preview.press('Enter')
      await page.keyboard.press('Tab')
      await expect(clear).toBeFocused()
      await page.evaluate(() => window.dispatchEvent(new Event('finish-comparison')))
      await expect(report).toBeVisible()
      await expect(clear).toBeFocused()
      if (info.project.name === 'compact') {
        // Equivalent CSS width to a 390px phone at 200% browser zoom.
        const viewport = page.viewportSize()!
        await page.setViewportSize({ width: 195, height: 422 })
        await page.evaluate(() => document.fonts.ready)
        await expect(report.locator('dt')).toHaveCount(4)
        await expect(report.locator('dd')).toHaveCount(4)
        const splitWords = await report.evaluate((node) => {
          const words: string[] = []
          const range = document.createRange()
          for (const element of node.querySelectorAll('h4, dt, dd, .status-chip')) {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
            while (walker.nextNode()) {
              const text = walker.currentNode
              for (const match of (text.textContent ?? '').matchAll(/[a-z]+/gi)) {
                range.setStart(text, match.index)
                range.setEnd(text, match.index + match[0].length)
                if (new Set(Array.from(range.getClientRects(), (rect) => rect.top)).size > 1)
                  words.push(match[0])
              }
            }
          }
          return words
        })
        expect(splitWords).toEqual([])
        await page.setViewportSize(viewport)
      }
      const source = page.getByRole('textbox', { name: 'Compose YAML' })
      await source.fill((await source.inputValue()).replace('3.4.2', '3.4.3'))
      await expect(report).toHaveCount(0)
      await preview.click()
      await expect(page.getByText(/does not match the reviewed/)).toBeVisible()
      if (process.env.IMMICH_COMPOSE_ASSET) {
        await input.setInputFiles(process.env.IMMICH_COMPOSE_ASSET)
        await expect(preview).toBeEnabled()
        await preview.click()
        await expect(report.getByText(/Release Compose text matches/)).toBeVisible()
        await expect(report.getByText(/Target unknown/)).toBeVisible()
        await expect(page.getByRole('region', { name: 'Static import plan' })).toBeVisible()
        await page.getByRole('button', { name: 'Clear', exact: true }).click()
        await expect(report).toHaveCount(0)
      }
      expect(requests).toEqual([])
    })
  }
}
