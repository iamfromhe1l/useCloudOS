/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { CopySession } from '@/features/restore-copy'

import type { Report } from './diffReport'
import { copyVersion, DiffResults } from './DiffResults'
const pair = {
  plan: 'family',
  source: 'Documents',
  from: 'a',
  to: 'b',
  fromRevision: 'a'.repeat(64),
  toRevision: 'b'.repeat(64),
}
const changed = { path: 'Notes/file.txt', status: 'changed', fromSize: 3, toSize: 3 } as const
const max = 8 * 1024 * 1024
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('pins each version independently even at equal size', () => {
  for (const side of ['from', 'to'] as const) {
    expect(copyVersion(pair, changed, side)).toEqual({
      plan: 'family',
      snapshot: pair[side],
      source: 'Documents/Notes/file.txt',
      file: {
        entry: changed.path,
        directory: pair.source,
        size: 3,
        revision: side === 'from' ? pair.fromRevision : pair.toRevision,
      },
    })
  }
})
it('only offers the file side and preserves zero and 8 MiB', () => {
  const rows: Report['changes'] = [
    { path: 'a', status: 'added', toSize: 0, toKind: 'file' },
    { path: 'b', status: 'removed', fromSize: max, fromKind: 'file' },
    {
      path: 'c',
      status: 'typeChanged',
      fromKind: 'directory',
      fromSize: 0,
      toKind: 'file',
      toSize: 2,
    },
    {
      path: 'd',
      status: 'typeChanged',
      fromKind: 'file',
      fromSize: 9,
      toKind: 'directory',
      toSize: 0,
    },
    { path: 'e', status: 'added', toKind: 'directory', toSize: 0 },
    { ...changed, fromSize: max + 1 },
  ]
  expect(
    rows.map((r) => [
      copyVersion(pair, r, 'from')?.file.size,
      copyVersion(pair, r, 'to')?.file.size,
    ]),
  ).toEqual([
    [undefined, 0],
    [max, undefined],
    [undefined, 2],
    [9, undefined],
    [undefined, undefined],
    [undefined, 3],
  ])
})
it('checks the full joined path and exact size before offering an editor', () => {
  for (const path of ['../bad', 'a//x', '.upload-temp', Array(17).fill('x'.repeat(240)).join('/')])
    expect(copyVersion(pair, { ...changed, path }, 'from')).toBeUndefined()
  for (const fromSize of [-1, 1.5, NaN, Infinity, max + 1])
    expect(copyVersion(pair, { ...changed, fromSize }, 'from')).toBeUndefined()
})
it('offers no insecure copy and no other editor while one is active', () => {
  const report = {
    summary: { added: 0, removed: 0, changed: 1, typeChanged: 0, unchanged: 0 },
    changes: [changed],
  }
  const view = () => (
    <AppContextProvider
      context={{ permissions: ['storage.shared.read', 'background.run'] } as HostContext}
    >
      <CopySession>
        <DiffResults
          pair={pair}
          report={report}
          times={{ from: '2026-03-01T01:02:03Z', to: '2026-04-01T01:02:03Z' }}
        />
      </CopySession>
    </AppContextProvider>
  )
  vi.stubGlobal('crypto', {})
  const root = render(view())
  expect(screen.queryAllByRole('button')).toHaveLength(0)
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn() } })
  root.rerender(view())
  fireEvent.click(screen.getByText('From version'))
  expect((screen.getByText('To version').closest('button') as HTMLButtonElement).disabled).toBe(
    true,
  )
  fireEvent.click(screen.getByText('Close copy review'))
  expect(document.activeElement).toBe(screen.getByText('From version').closest('button'))
})
