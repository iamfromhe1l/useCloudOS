import { expect, type Page } from '@playwright/test'

import { prepareBackup } from './nested-fixture'

const pair = {
  plan: 'family',
  source: 'Documents',
  from: 'spring',
  fromRevision: 'a'.repeat(64),
  to: 'autumn',
  toRevision: 'b'.repeat(64),
}
export const report = {
  ...pair,
  complete: true,
  summary: { added: 1, removed: 1, changed: 1, typeChanged: 1, unchanged: 7 },
  changes: [
    { path: 'Empty', status: 'added', toKind: 'directory', toSize: 0 },
    {
      path: 'Inbox',
      status: 'typeChanged',
      fromKind: 'file',
      fromSize: 4,
      toKind: 'directory',
      toSize: 0,
    },
    {
      path: 'Notes/Plan.txt',
      status: 'changed',
      fromSize: 25,
      toSize: 25,
    },
    { path: 'Old.pdf', status: 'removed', fromKind: 'file', fromSize: 300 },
  ],
}
export async function setup(page: Page, theme: 'dark' | 'light', planId = pair.plan) {
  await prepareBackup(page, theme)
  const plan = { id: planId, source: pair.source, name: 'Family documents' }
  const points = [
    { snapshot: pair.to, revision: pair.toRevision },
    { snapshot: pair.from, revision: pair.fromRevision },
  ]
  const calls: string[] = []
  let response: unknown = report
  let direction = pair
  let code = 200
  let release!: () => void
  const hold = new Promise<void>((r) => {
    release = r
  })
  await page.route('**/api/apps/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      params = url.searchParams
    expect(req.method()).toBe('GET')
    if (url.pathname === '/api/apps/backup/state')
      return route.fulfill({
        json: params.has('plans')
          ? { plans: [plan], mediaConfigured: true }
          : {
              ...plan,
              sourceKind: 'directory',
              destination: 'media',
              entryCopyPoints: points,
              jobs: points.map(({ snapshot }, i) => ({
                snapshot,
                time: i ? '2026-03-01T10:10:00Z' : '2026-10-03T10:00:00Z',
                kind: 'backup',
                status: 'succeeded',
              })),
            },
      })
    expect(url.pathname).toBe('/api/apps/backup/restore')
    if (params.has('browse'))
      return route.fulfill({ json: { entries: [{ name: 'Notes', directory: true, size: 0 }] } })
    expect(params.size).toBe(9)
    expect(Object.fromEntries(params)).toEqual({ diff: '1', ...direction, file: '.', pick: '.' })
    calls.push(req.url())
    const status = code,
      json = response
    if (!status) await hold
    return route.fulfill({ status: status || 200, json })
  })
  await page.goto('/apps/backup')
  await page
    .getByRole('navigation', { name: 'Backup sections' })
    .getByRole('button', { name: 'Restore', exact: true })
    .press('Enter')
  const date = page.getByLabel('Backup date')
  await date.selectOption(pair.to)
  await expect(page.getByRole('button', { name: 'Notes', exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const region = page.getByRole('region', { name: 'Snapshot comparison' })
  async function choose(reverse = false) {
    if (reverse) {
      direction = {
        ...pair,
        from: pair.to,
        fromRevision: pair.toRevision,
        to: pair.from,
        toRevision: pair.fromRevision,
      }
      response = {
        ...report,
        ...direction,
        changes: [
          { path: 'Empty', status: 'removed', fromKind: 'directory', fromSize: 0 },
          {
            path: 'Inbox',
            status: 'typeChanged',
            fromKind: 'directory',
            fromSize: 0,
            toKind: 'file',
            toSize: 4,
          },
          report.changes[2],
          { path: 'Old.pdf', status: 'added', toKind: 'file', toSize: 300 },
        ],
      }
      await date.selectOption(direction.to)
    }
    await button('Compare snapshots').press('Enter')
    await page.getByLabel('From snapshot').selectOption(direction.from)
    expect(calls).toHaveLength(0)
  }
  return {
    date,
    button,
    region,
    choose,
    calls,
    release,
    respond: (n: number, value: unknown = report) => {
      code = n
      response = value
    },
  }
}
