import { readFile } from 'node:fs/promises'

import { expect } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from '../../../../core/frontend/tests/helpers'

const manifest = parse(
  await readFile(new URL('../../manifest/manifest.yaml', import.meta.url), 'utf8'),
)
const plan = { id: 'family', name: 'Family documents', source: 'Documents' }
const snapshot = 'fixture-snapshot'
const time = '2026-11-01T09:00:00Z'

export async function prepareBackup(
  page: import('@playwright/test').Page,
  theme: 'light' | 'dark',
) {
  await preparePage(page, theme)
  await page.route('**/api/v1/apps', (route) =>
    route.fulfill({
      json: {
        systemApplications: [],
        applications: [
          {
            manifest,
            status: 'running',
            trust: 'unsigned',
            grants: manifest.permissions,
            installedAt: time,
            updatedAt: time,
            digest: 'fixture',
          },
        ],
      },
    }),
  )
  await page.route('**/app-assets/backup/0.16.0/frontend/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!
    return route.fulfill({ path: new URL('../dist/' + name, import.meta.url).pathname })
  })
}

export async function openSnapshot(
  page: import('@playwright/test').Page,
  theme: 'light' | 'dark',
  eligible = true,
  anotherPlan = false,
  filename = 'Receipt.pdf',
  planId = plan.id,
) {
  await prepareBackup(page, theme)
  const selected = { ...plan, id: planId }
  const point = { snapshot, revision: 'a'.repeat(64) }
  const other = { ...plan, id: 'other', name: 'Other documents', source: 'Other' }
  const calls: string[] = []
  await page.route('**/api/apps/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'GET' && url.pathname === '/api/apps/backup/state')
      return route.fulfill({
        json: url.searchParams.has('plans')
          ? { plans: anotherPlan ? [selected, other] : [selected], mediaConfigured: true }
          : {
              ...(url.searchParams.get('plan') === 'other' ? other : selected),
              entryCopyPoints: eligible ? [point] : undefined,
              sourceKind: 'directory',
              destination: 'media',
              jobs: [{ kind: 'backup', status: 'succeeded', snapshot, time }],
            },
      })
    if (
      req.method() === 'GET' &&
      url.pathname === '/api/apps/backup/restore' &&
      url.searchParams.get('browse') === '1'
    )
      return route.fulfill({
        json: {
          entries:
            url.searchParams.get('folder') === 'Scans'
              ? [
                  { name: filename, size: 3, directory: false },
                  { name: 'Video.mp4', size: 9000000, directory: false },
                ]
              : [{ name: 'Scans', size: 0, directory: true }],
        },
      })
    calls.push(req.method() + ' ' + url.pathname)
    return route.abort()
  })
  await page.goto('/apps/backup')
  await page
    .getByRole('navigation', { name: 'Backup sections' })
    .getByRole('button', { name: 'Restore', exact: true })
    .press('Enter')
  await page.getByLabel('Backup date').selectOption(snapshot)
  await page.getByRole('button', { name: 'Scans', exact: true }).press('Enter')
  const check = page.getByRole('checkbox', { name: filename })
  await expect(check).toBeVisible()
  await check.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.evaluate(() => document.fonts.ready)
  return { calls, check, point }
}

export async function editDestination(
  page: import('@playwright/test').Page,
  theme: 'light' | 'dark',
) {
  const { calls } = await openSnapshot(page, theme)
  await page.getByRole('button', { name: 'Restore as a copy: Receipt.pdf' }).press('Enter')
  const editor = page.getByRole('region', { name: 'Restore as a copy' })
  const button = (name: string) => editor.getByRole('button', { name, exact: true })
  const folder = editor.getByLabel('Existing Shared folder')
  await expect(folder).toBeFocused()
  return {
    calls,
    editor,
    button,
    folder,
    browse: button('Browse Shared'),
    picker: editor.getByRole('region', { name: 'Choose destination' }),
  }
}
