import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'
import { checkPlanFocus } from './store-guided-focus'

for (const theme of ['light', 'dark'])
  for (const mode of ['normal', 'small', 'root', 'zoom']) {
    test('guided setup ' + theme + ' ' + mode, async ({ baseURL }, info) => {
      test.skip(mode !== 'normal' && info.project.name !== 'compact')
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        headless: true,
        baseURL,
        viewport: mode === 'normal' ? info.project.use.viewport! : { width: 320, height: 844 },
        reducedMotion: 'reduce',
        locale: 'en-US',
      })
      try {
        const page = ctx.pages()[0]!
        if (mode === 'zoom') {
          await page.goto('chrome://settings/appearance')
          await page
            .locator('select')
            .filter({ has: page.locator('option', { hasText: '200%' }) })
            .first()
            .selectOption({ label: '200%' })
        }
        const checkPoll = mode === 'normal' || mode === 'zoom'
        if (checkPoll) await page.clock.install()
        await preparePage(page, theme)
        const offers = await Promise.all(
          ['files', 'backup'].map(async (id, i) => ({
            manifest: parse(
              await readFile(
                new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
                'utf8',
              ),
            ),
            digest: (i ? 'b' : 'a').repeat(64),
            trust: 'unsigned',
            sizeBytes: 4000,
          })),
        )
        const files = {
          ...offers[0]!,
          status: 'ready',
          grants: offers[0]!.manifest.permissions,
          updateSnapshot: 'd'.repeat(64),
        }
        const writes: string[] = []
        page.on('request', (r) => {
          if (r.method() !== 'GET') writes.push(new URL(r.url()).pathname)
        })
        let registered = false
        let denied = false
        await page.route('**/api/v1/catalog', (r) =>
          r.fulfill({ json: { source: 'local', applications: offers } }),
        )
        await page.route('**/api/v1/apps', (r) =>
          denied
            ? r.fulfill({ status: 403, json: { error: { message: 'Denied' } } })
            : r.fulfill({
                json: {
                  systemApplications: [
                    {
                      id: 'store',
                      name: 'Store',
                      icon: 'apps',
                      route: '/store',
                      dock: true,
                      desktop: true,
                      colorRole: 'primary',
                    },
                  ],
                  applications: registered ? [files] : [],
                },
              }),
        )
        await page.route('**/api/v1/catalog/files/install?*', (r) => {
          expect(new URL(r.request().url()).searchParams.get('confirm')).toBe('1')
          registered = true
          return r.fulfill({ json: files })
        })
        await page.goto('/store')
        if (mode === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        if (mode === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        const button = (name: string) => page.getByRole('button', { name, exact: true })
        await button('Plan my setup').press('Enter')
        await page.getByRole('radio', { name: 'Family' }).press('Space')
        const panel = page.getByRole('region', { name: 'Setup plan' })
        for (const name of ['Files', 'Backup']) {
          const toggle = panel.getByRole('switch', { name: 'Include ' + name })
          await expect(toggle).not.toBeChecked()
          await toggle.press('Space')
        }
        await button('Review plan').press('Enter')
        await expect(panel.getByText('Next up · Files')).toBeVisible()
        const shot = async (stage: string) => {
          expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
          await page.screenshot({
            path: info.outputPath(mode + '-' + theme + '-' + stage + '.png'),
            animations: 'disabled',
          })
        }
        await shot('review')
        const result = await new AxeBuilder({ page })
          .include('[data-app-window]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze()
        expect(
          result.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious'),
        ).toEqual([])
        if (checkPoll) await checkPlanFocus(page, writes, shot)
        await button('Do later').press('Enter')
        await expect(button('Review Backup in Store')).toBeFocused()
        await button('Do later').press('Enter')
        await expect(button('Review Files in Store')).toBeFocused()
        await page.keyboard.press('Enter')
        await button('Install').press('Enter')
        await button('Cancel').press('Enter')
        expect(writes).toEqual([])
        await button('Install').press('Enter')
        await button('Confirm and grant requested permissions').press('Enter')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await button('Back to setup plan').press('Enter')
        await expect(panel.getByText('Next up · Backup')).toBeVisible()
        await expect(panel.getByRole('status')).toHaveText('1 of 2 installed · 1 not installed')
        await expect(button('Review Files in Store')).toBeFocused()
        await button('Review Backup in Store').focus()
        await shot('next')
        await page.emulateMedia({ forcedColors: 'active' })
        await shot('forced')
        denied = true
        await button('Refresh installed apps').press('Enter')
        await expect(panel.getByText('Installed status unknown', { exact: true })).toHaveCount(2)
        await expect(button('Review Backup in Store')).toBeDisabled()
        expect(writes).toEqual(['/api/v1/catalog/files/install'])
      } finally {
        await ctx.close()
      }
    })
  }

test('a denied catalog leaves only public suggestions and no review action', async ({ page }) => {
  await preparePage(page, 'dark')
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.url())
  })
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: 'member', role: 'user', username: 'member' } }),
  )
  await page.route('**/api/v1/catalog', (r) =>
    r.fulfill({ status: 403, json: { error: { message: 'Denied' } } }),
  )
  await page.goto('/store')
  await page.getByRole('button', { name: 'Setup profiles' }).press('Enter')
  await page.getByRole('radio', { name: 'Family' }).press('Space')
  await page.getByRole('switch', { name: 'Include Files' }).press('Space')
  await page.getByRole('button', { name: 'Review plan' }).press('Enter')
  const panel = page.getByRole('region', { name: 'Setup plan' })
  await expect(panel.getByText('Catalog availability unknown.')).toBeVisible()
  await expect(panel.getByRole('button', { name: /Review Files/ })).toHaveCount(0)
  expect(writes).toEqual([])
})

test('installed app with newer offer has a separate version review, never an automatic update', async ({
  page,
}, info) => {
  await preparePage(page, 'light')
  const manifest = parse(
    await readFile(new URL('../../../apps/files/manifest/manifest.yaml', import.meta.url), 'utf8'),
  )
  const current = {
    manifest,
    trust: 'unsigned',
    digest: 'a'.repeat(64),
    updateSnapshot: 'b'.repeat(64),
    grants: manifest.permissions,
    status: 'running',
  }
  const offer = {
    manifest: { ...manifest, metadata: { ...manifest.metadata, version: '9.1.0' } },
    trust: 'unsigned',
    digest: 'c'.repeat(64),
    sizeBytes: 512,
  }
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') writes.push(r.url())
  })
  await page.route('**/api/v1/catalog', (r) =>
    r.fulfill({ json: { source: 'local', applications: [offer] } }),
  )
  await page.route('**/api/v1/apps', (r) =>
    r.fulfill({
      json: {
        systemApplications: [
          {
            id: 'store',
            name: 'Store',
            icon: 'apps',
            route: '/store',
            dock: true,
            desktop: true,
            colorRole: 'primary',
          },
        ],
        applications: [current],
      },
    }),
  )
  await page.goto('/store')
  await page.getByRole('button', { name: 'Setup profiles' }).press('Enter')
  await page.getByRole('radio', { name: 'Home Server' }).press('Space')
  await page.getByRole('switch', { name: 'Include Files' }).press('Space')
  await page.getByRole('button', { name: 'Review plan' }).press('Enter')
  await expect(page.getByText('Next · Review update')).toBeVisible()
  await expect(
    page.getByText('Newer in catalog · ' + manifest.metadata.version + ' → 9.1.0'),
  ).toBeVisible()
  await page.screenshot({ path: info.outputPath('update.png'), animations: 'disabled' })
  await page.getByRole('button', { name: 'Review Files in Store' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Back to setup plan' }).press('Enter')
  await expect(page.getByText('Next · Review update')).toBeVisible()
  const review = page.getByRole('button', { name: 'Review Files in Store' })
  for (const [version, note] of [
    ['0.0.1', 'Older in catalog'],
    [manifest.metadata.version + '+other', 'No newer version listed'],
    ['bad', 'Package unavailable'],
  ] as const) {
    offer.manifest.metadata.version = version
    await page.getByRole('button', { name: 'Refresh catalog' }).press('Enter')
    await expect(page.getByText(note, { exact: true })).toBeVisible()
    await expect(review).toHaveCount(0)
    await expect(page.getByText('Next · Review update')).toHaveCount(0)
  }
  offer.manifest.metadata.version = '9.1.0'
  current.updateSnapshot = ''
  await page.getByRole('button', { name: 'Refresh installed apps' }).press('Enter')
  await page.getByRole('button', { name: 'Refresh catalog' }).press('Enter')
  await expect(page.getByText('Version comparison unavailable')).toBeVisible()
  await expect(review).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('unconfirmed.png'), animations: 'disabled' })
  expect(writes).toEqual([])
})
