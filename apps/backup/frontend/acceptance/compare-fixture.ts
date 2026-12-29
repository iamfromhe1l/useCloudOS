import { expect, type Page } from '@playwright/test'

import { openSnapshot } from './nested-fixture'

export async function compareFixture(page: Page, theme: 'dark' | 'light', sameSize = false) {
  const calls: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('compare=1')) calls.push(req.url())
  })
  const { point } = await openSnapshot(page, theme)
  const entries = [
    { name: 'Receipt.pdf', directory: false, size: 3 },
    { name: 'Video.mp4', directory: false, size: 9000000 },
  ]
  const identity = { plan: 'family', folder: 'Scans', after: '', source: 'Documents', ...point }
  const files = [
    {
      name: 'Receipt.pdf',
      status: sameSize ? 'same_size' : 'size_changed',
      currentSize: sameSize ? 3 : 125,
    },
    { name: 'Video.mp4', status: 'same_size', currentSize: 9000000 },
  ]
  const flow = { mode: 'success' }
  let release = () => {}
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/apps/backup/restore?*compare=1*', async (route) => {
    const req = route.request()
    expect(req.method()).toBe('GET')
    expect(Object.fromEntries(new URL(req.url()).searchParams)).toEqual({
      ...identity,
      browse: '1',
      compare: '1',
    })
    if (flow.mode === 'denied') return route.fulfill({ status: 403 })
    if (flow.mode === 'legacy') return route.fulfill({ json: { entries } })
    if (flow.mode === 'hold') await hold
    return route.fulfill({ json: { entries, comparison: { ...identity, files } } })
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const trigger = button('Compare with Shared')
  await expect(trigger).toBeVisible()
  expect(calls).toHaveLength(0)
  return { identity, button, calls, flow, release, trigger }
}
