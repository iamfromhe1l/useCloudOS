import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'
import { registerHomeAppFindTests } from './home-app-find'
import { assertTextFits } from './household-accessibility-geometry'

const names = [
  'Household Notes',
  'Family Media Archive',
  'Shared Reading List',
  'Garden Journal',
  'Family Calendar',
  'Photo Collection',
  'Document Archive',
]

export async function prepareLaunchers(page: Page, theme: string, labels = names, assetIndex = -1) {
  await preparePage(page, theme)
  await page.route('**/api/v1/apps', (route) =>
    route.fulfill({
      json: {
        systemApplications: [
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
        ],
        applications: labels.map((name, index) => ({
          manifest: {
            apiVersion: 'usecloud.io/v1',
            kind: 'App',
            metadata: {
              id: 'fixture-' + index,
              name,
              version: '1.0.0',
              description: 'Synthetic launcher',
              author: 'Fixture',
            },
            platform: { minVersion: '0.1.0', hostVersion: 1 },
            runtime: { type: 'native' },
            frontend: {
              type: 'web-component',
              entry: 'frontend/index.js',
              element: 'usecloud-fixture-' + index,
            },
            navigation: {
              desktop: true,
              dock: false,
              icon: index === assetIndex ? 'assets/icon.svg' : 'apps',
              colorRole: 'primary',
            },
            permissions: [],
          },
          status: 'running',
          trust: 'unsigned',
          grants: [],
          installedAt: '2026-10-14T00:00:00Z',
          updatedAt: '2026-10-14T00:00:00Z',
          digest: 'fixture-' + index,
        })),
      },
    }),
  )
}

async function tabTo(page: Page, target: Locator) {
  for (let attempt = 0; attempt < 50; attempt++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate((element) => element === document.activeElement)) return
  }
  throw new Error('Could not reach launcher with Tab')
}

async function capture(page: Page, project: string, theme: string, state: string) {
  if (!process.env.USECLOUD_HOME_REFLOW_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: resolve(
      process.env.USECLOUD_HOME_REFLOW_EVIDENCE,
      state + '-' + project + '-' + theme + '.png',
    ),
    animations: 'disabled',
  })
}

export function registerHomeLauncherReflowTests() {
  registerHomeAppFindTests(prepareLaunchers)
  for (const theme of ['light', 'dark']) {
    test('Home multiple launcher reflow at 200% text ' + theme, async ({ page }, info) => {
      test.skip(!['compact', 'medium', 'desktop'].includes(info.project.name))
      await prepareLaunchers(page, theme)
      await page.goto('/')
      const nav = page.getByRole('navigation', { name: 'Desktop applications' })
      await expect(nav.getByRole('link', { name: names[0] })).toBeVisible()
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      await page.evaluate(() => document.fonts.ready)
      await capture(page, info.project.name, theme, 'initial')
      await assertShellGeometry(page)
      const tiles = nav.getByRole('link')
      expect(await tiles.count()).toBe(names.length + 2)
      const workspace = await page.locator('[data-workspace]').boundingBox()
      const dock = (await page.locator('[data-dock]').count())
        ? await page.locator('[data-dock]').boundingBox()
        : null
      expect(Boolean(dock)).toBe((page.viewportSize()?.width ?? 1440) >= 600)
      for (const name of [...names, 'Settings', 'Store']) {
        const launcher = nav.getByRole('link', { name, exact: true })
        await tabTo(page, launcher)
        await expect(launcher).toBeFocused()
        expect(await launcher.evaluate((element) => element.matches(':focus-visible'))).toBe(true)
        expect(
          await launcher.evaluate((element) => getComputedStyle(element).outlineStyle),
        ).not.toBe('none')
        await expect(launcher).toBeInViewport({ ratio: 1 })
        await assertTextFits(launcher.locator(':scope > span').last())
        const box = await launcher.boundingBox()
        expect(box!.x).toBeGreaterThanOrEqual(workspace!.x)
        expect(box!.x + box!.width).toBeLessThanOrEqual(workspace!.x + workspace!.width + 1)
        expect(box!.y).toBeGreaterThanOrEqual(workspace!.y)
        expect(box!.y + box!.height).toBeLessThanOrEqual(dock?.y ?? page.viewportSize()!.height)
        if (name === names[names.length - 1])
          await capture(page, info.project.name, theme, 'focused-launcher')
        const actions = nav.getByRole('button', { name: 'Actions for ' + name })
        await page.keyboard.press('Tab')
        await expect(actions).toBeFocused()
        await expect(actions).toBeInViewport({ ratio: 1 })
        const actionBox = await actions.boundingBox()
        expect(actionBox!.y).toBeGreaterThanOrEqual(workspace!.y)
        expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(
          dock?.y ?? page.viewportSize()!.height,
        )
        if (name === names[names.length - 1]) {
          await page.keyboard.press('Enter')
          await expect(page.getByRole('menuitem', { name: 'Open', exact: true })).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(actions).toBeFocused()
        }
      }
      await capture(page, info.project.name, theme, 'last-launcher')
      const details = page.getByText('Technical details', { exact: true })
      await tabTo(page, details)
      await expect(details).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('region', { name: 'System widgets' })).toBeHidden()
      expect(
        (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
          ['serious', 'critical'].includes(v.impact ?? ''),
        ),
      ).toEqual([])
    })
  }
}
