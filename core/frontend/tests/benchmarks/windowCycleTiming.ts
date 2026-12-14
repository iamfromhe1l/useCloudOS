import { performance } from 'node:perf_hooks'

import type { Locator, Page } from '@playwright/test'

type View = 'home' | 'store' | 'files' | 'backup'
export type CycleStatus = 'success' | 'timeout' | 'failure' | 'skipped-prerequisite'

export async function ready(page: Page, view: View, started: number, timeout: number) {
  const targets: Locator[] =
    view === 'home'
      ? [
          page.getByRole('heading', { name: 'Home', exact: true }),
          page
            .getByRole('navigation', { name: 'Desktop applications' })
            .getByRole('link', { name: 'Files' }),
        ]
      : view === 'store'
        ? [page.locator('[data-catalog-app="files"]'), page.locator('[data-catalog-app="backup"]')]
        : view === 'files'
          ? [page.getByRole('button', { name: 'pilot-note.txt', exact: true })]
          : [page.getByRole('heading', { name: 'Restore point available' })]
  for (const target of targets)
    await target.waitFor({
      state: 'visible',
      timeout: Math.max(1, timeout - (performance.now() - started)),
    })
}

export async function measurePhase(
  page: Page,
  view: View,
  action: () => Promise<unknown>,
  timeout: number,
): Promise<{ status: CycleStatus; elapsedMs: number }> {
  const started = performance.now()
  let status: CycleStatus = 'success'
  try {
    await action()
    await ready(page, view, started, timeout)
    if (performance.now() - started > timeout) status = 'timeout'
  } catch (error) {
    status =
      (error instanceof Error && error.name === 'TimeoutError') ||
      performance.now() - started >= timeout
        ? 'timeout'
        : 'failure'
  }
  return { status, elapsedMs: Math.round((performance.now() - started) * 10) / 10 }
}
