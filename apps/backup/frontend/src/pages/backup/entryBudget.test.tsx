/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { CopySession } from '@/features/restore-copy'

import { copyVersion, DiffResults } from './DiffResults'
import { SnapshotEntries } from './SnapshotEntries'

vi.mock('@usecloud/app-sdk/react', () => ({ usePermission: () => true }))
const pair = {
  plan: 'default',
  source: 'Shared + 文',
  from: 'old',
  to: 'new',
  fromRevision: 'a'.repeat(64),
  toRevision: 'b'.repeat(64),
}
const folder = ('界'.repeat(80) + '/').repeat(11).slice(0, -1)
function query(path: string) {
  return new URLSearchParams({
    snapshot: pair.to,
    source: pair.source,
    copy: 'entry',
    file: '.',
    entry: path,
    size: '0',
    revision: pair.toRevision,
    plan: pair.plan,
  }).toString()
}
const last = 'x'.repeat(8192 - query(folder + '/').length)
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it.each(['plain.txt', 'a + 文.txt', folder + '/' + last])(
  'accepts normal names and the inclusive query boundary',
  (path) => {
    expect(
      copyVersion(pair, { path, status: 'added', toSize: 0, toKind: 'file' }, 'to')?.file.entry,
    ).toBe(path)
  },
)
it('honors the exact query budget on both entry points before any transfer', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn() } })
  const path = folder + '/' + last + 'x'
  expect(query(path)).toContain('Shared+%2B+%E6%96%87')
  expect(query(path)).toHaveLength(8193)
  expect(query(path.slice(0, -1))).toHaveLength(8192)
  const times = { from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' }
  const open = vi.fn()
  render(
    <CopySession>
      <DiffResults
        pair={pair}
        times={times}
        report={{
          summary: { added: 1, removed: 0, changed: 0, typeChanged: 0, unchanged: 0 },
          changes: [{ status: 'added', path, toKind: 'file', toSize: 0 }],
        }}
      />
      <SnapshotEntries
        planId={pair.plan}
        snapshot={pair.to}
        folder={folder}
        entries={[last, last + 'x'].map((name) => ({ name, directory: false, size: 0 }))}
        files={new Map()}
        toggle={vi.fn()}
        navigate={vi.fn()}
        open={open}
        copy={{ name: 'Plans', time: times.to, source: pair.source, revision: pair.toRevision }}
      />
    </CopySession>,
  )
  expect(screen.queryByText('To version')).toBeNull()
  expect(screen.getAllByRole('button', { name: /Restore as a copy/ })).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Restore as a copy: ' + last })).toBeTruthy()
  expect(open).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})
