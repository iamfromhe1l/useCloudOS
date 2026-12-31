import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

const systemApplications = [
  {
    id: 'home',
    name: 'Home',
    route: '/',
    icon: 'home',
    colorRole: 'primary',
    desktop: false,
    dock: true,
  },
  {
    id: 'settings',
    name: 'Settings',
    route: '/settings',
    icon: 'settings',
    colorRole: 'secondary',
    desktop: true,
    dock: true,
  },
  {
    id: 'store',
    name: 'Store',
    route: '/store',
    icon: 'apps',
    colorRole: 'tertiary',
    desktop: true,
    dock: true,
  },
]

async function fixture(page: Page, theme: string) {
  await preparePage(page, theme)
  const manifest = parse(
    await readFile(new URL('../../../apps/files/manifest/manifest.yaml', import.meta.url), 'utf8'),
  )
  const candidate = { manifest, digest: 'synthetic-files', trust: 'unsigned' }
  const state: {
    installed: boolean
    emptyCatalog: boolean
    registryMode: 'ok' | 'hold' | 'fail'
    registryReads: number
    hold?: Promise<void>
  } = { installed: false, emptyCatalog: false, registryMode: 'ok', registryReads: 0 }
  const mutations: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/') && request.method() !== 'GET')
      mutations.push(request.method() + ' ' + new URL(request.url()).pathname)
  })
  await page.route('**/api/v1/apps', async (route) => {
    expect(route.request().method()).toBe('GET')
    state.registryReads++
    if (state.registryMode === 'hold') await state.hold
    if (state.registryMode === 'fail')
      return route.fulfill({ status: 503, json: { error: { message: 'fixture unavailable' } } })
    return route.fulfill({
      json: {
        systemApplications,
        applications: state.installed
          ? [
              {
                ...candidate,
                status: 'running',
                grants: [],
                installedAt: '2026-10-14T00:00:00Z',
                updatedAt: '2026-10-14T00:00:00Z',
                updateSnapshot: '',
              },
            ]
          : [],
      },
    })
  })
  await page.route('**/api/v1/catalog', (route) => {
    expect(route.request().method()).toBe('GET')
    return route.fulfill({
      json: { source: 'local', applications: state.emptyCatalog ? [] : [candidate] },
    })
  })
  return { state, mutations }
}

async function tabTo(page: Page, target: Locator) {
  for (let index = 0; index < 60; index++) {
    if (await target.evaluate((element) => document.activeElement === element)) break
    await page.keyboard.press('Tab')
  }
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
}

async function accessible(page: Page) {
  await assertShellGeometry(page)
  await page.evaluate(() => document.fonts.ready)
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
}

test.describe('functional', () => {
  for (const theme of ['light', 'dark']) {
    test('Home first application keyboard journey ' + theme, async ({ page }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      const { state, mutations } = await fixture(page, theme)
      await page.clock.install({ time: new Date('2026-10-14T20:43:00Z') })
      const capture = async (name: string) => {
        if (process.env.USECLOUD_FIRST_APP_EVIDENCE)
          await page.screenshot({
            path: resolve(
              process.env.USECLOUD_FIRST_APP_EVIDENCE,
              name + '-' + info.project.name + '-' + theme + '.png',
            ),
            animations: 'disabled',
          })
      }
      await page.goto('/')
      const homeLink = page.getByRole('link', { name: 'Explore the Store' })
      await expect(homeLink).toBeVisible()
      await tabTo(page, homeLink)
      await accessible(page)
      await capture('home')
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/store$/)
      const guide = page.getByRole('region', { name: 'Choose your first app' })
      await expect(guide).toBeVisible()
      await expect(guide.getByText(/Browsing does not install apps/)).toBeVisible()
      await guide.scrollIntoViewIfNeeded()
      await accessible(page)
      await capture('store')
      const confirmedReads = state.registryReads
      // Let the ordinary 5 s query TTL expire without any real re-read.
      await page.clock.runFor(6000)
      expect(state.registryReads).toBe(confirmedReads)
      await expect(guide).toBeVisible()
      const open = page.getByRole('button', { name: 'View application' })
      await tabTo(page, open)
      await page.keyboard.press('Enter')
      await expect(page.getByText('Requested access', { exact: true })).toBeVisible()
      await expect(guide).toHaveCount(0)
      const back = page.getByRole('button', { name: 'All applications', exact: true })
      await tabTo(page, back)
      await page.keyboard.press('Enter')
      await expect(open).toBeFocused()
      await expect(open).toBeInViewport()
      await expect(guide).toBeVisible()
      const search = page.getByRole('textbox', { name: 'Search applications' })
      await search.fill('Files')
      await expect(guide).toHaveCount(0)
      await page.getByRole('button', { name: 'Clear search' }).click()
      await expect(guide).toBeVisible()
      await page.getByRole('button', { name: 'Installed' }).click()
      await expect(guide).toHaveCount(0)
      await page.getByRole('button', { name: 'All apps' }).click()
      await expect(guide).toBeVisible()

      let release!: () => void
      state.hold = new Promise<void>((resolve) => {
        release = resolve
      })
      state.registryMode = 'hold'
      const reads = state.registryReads
      // Details can refresh the registry on mount. Age that read past its 5 s TTL
      // relative to the page clock, even when the keyboard journey took over 20 s.
      const now = await page.evaluate(() => Date.now())
      await page.clock.setFixedTime(new Date(now + 6000))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect.poll(() => state.registryReads).toBeGreaterThan(reads)
      await expect(guide).toHaveCount(0)
      state.registryMode = 'fail'
      release()
      await expect(page.getByText('Could not refresh installed apps')).toBeVisible({
        timeout: 15000,
      })
      await expect(guide).toHaveCount(0)
      await expect(open).toBeVisible()
      await accessible(page)
      await page.getByText('Could not refresh installed apps').scrollIntoViewIfNeeded()
      await capture('registry-error')
      state.registryMode = 'ok'
      const retry = page.getByRole('button', { name: 'Retry installed apps' })
      await tabTo(page, retry)
      await page.keyboard.press('Enter')
      await expect(guide).toBeVisible()
      await expect(search).toBeFocused()
      await expect(page.getByText('Could not refresh installed apps')).toHaveCount(0)
      expect(mutations).toEqual([])
    })

    test(
      'Home first application guide excludes installed and empty catalog ' + theme,
      async ({ page }, info) => {
        test.skip(!['compact', 'desktop'].includes(info.project.name))
        const { state, mutations } = await fixture(page, theme)
        state.installed = true
        await page.goto('/store')
        await expect(page.locator('[data-featured-app="files"]')).toBeVisible()
        const guide = page.getByRole('region', { name: 'Choose your first app' })
        await expect(guide).toHaveCount(0)
        state.installed = false
        state.emptyCatalog = true
        await page.reload()
        await expect(
          page.getByText(
            'There are no packages available in the local catalog yet. Home and Settings remain available.',
          ),
        ).toBeVisible()
        await expect(guide).toHaveCount(0)
        expect(mutations).toEqual([])
      },
    )
  }
})
