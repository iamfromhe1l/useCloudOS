import { readFileSync } from 'node:fs'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

export const app = (id: string, status = 'running') => {
  const manifest = parse(
    readFileSync(
      new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
      'utf8',
    ),
  )
  return { manifest, status, grants: manifest.permissions, trust: 'verified', digest: 'fixture' }
}
const systemApplications = ['home', 'settings', 'store'].map((id) => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  route: id === 'home' ? '/' : '/' + id,
  icon: id === 'store' ? 'apps' : id,
  desktop: id !== 'home',
  dock: true,
  colorRole: 'primary',
}))
export async function fixture(page: Page, theme: string) {
  await preparePage(page, theme)
  const state = {
    apps: [] as ReturnType<typeof app>[],
    failed: false,
    hold: undefined as Promise<void> | undefined,
  }
  await page.route('**/api/v1/apps', async (route) => {
    await state.hold
    return state.failed
      ? route.fulfill({ status: 503, body: 'unavailable' })
      : route.fulfill({ json: { systemApplications, applications: state.apps } })
  })
  return state
}
export async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
  await assertShellGeometry(page)
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    ),
  ).toEqual([])
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}
