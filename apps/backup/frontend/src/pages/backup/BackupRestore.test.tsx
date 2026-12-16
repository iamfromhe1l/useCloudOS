/**
 * @vitest-environment jsdom
 */
import { cleanup, render as renderToDom, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import { type BackupState, type Job, type TrialAttempt } from '@/shared/api'

import { BackupRestore } from './BackupRestore'
import { succeeded } from './testHelpers'

const surface = 'rounded-2xl bg-surface p-4'

function render(overrides: {
  state?: BackupState
  snapshots?: Job[]
  blocked?: string
  selected?: string
}) {
  return renderToStaticMarkup(
    <BackupRestore
      planId="plan-1"
      state={overrides.state ?? { source: 'documents', sourceKind: 'file', jobs: [] }}
      snapshots={overrides.snapshots ?? []}
      repositoryBlockedReason={overrides.blocked ?? ''}
      selected={overrides.selected ?? ''}
      setSelected={() => {}}
      surface={surface}
    />,
  )
}

const point = succeeded('2026-12-01T10:00:00Z', 'snap-1')

const passedTrial: TrialAttempt = {
  snapshot: 'snap-1',
  status: 'succeeded',
  time: '2026-12-02T10:00:00Z',
  result: { bytes: 13, folder: false, files: 0, directories: 0 },
}

function renderDom(overrides: {
  state?: BackupState
  snapshots?: Job[]
  blocked?: string
  selected?: string
}) {
  return renderToDom(
    <BackupRestore
      planId="plan-1"
      state={overrides.state ?? { source: 'documents', sourceKind: 'file', jobs: [] }}
      snapshots={overrides.snapshots ?? []}
      repositoryBlockedReason={overrides.blocked ?? ''}
      selected={overrides.selected ?? ''}
      setSelected={() => {}}
      surface={surface}
    />,
  )
}

afterEach(cleanup)

describe('Backup restore tab', () => {
  it('explains the empty restore state and where to create the first restore point', () => {
    const markup = render({})
    expect(markup).toContain('Run a backup to create your first restore point.')
    expect(markup).toContain(
      'A restore point is a saved version of your files that you can restore later.',
    )
    expect(markup).toContain('Create one from the Overview tab.')
    expect(markup).toContain('Create a backup before exporting recovery instructions.')
    expect(markup).not.toContain('Choose a restore point')
    expect(markup).not.toContain('Download recovery instructions')
    expect(markup).not.toContain('recovery-kit?')
    expect(markup).not.toContain('Repository copy')
    expect(markup).not.toContain('Recovery password')
  })

  it.each([
    'Wait for Backup to confirm the repository is available.',
    'Wait for the current operation to finish.',
    'Wait for the current request to finish.',
  ])('does not suggest creating a backup when the empty history is blocked: %s', (reason) => {
    const markup = render({ blocked: reason })
    expect(markup).toContain('No restore points are listed in the last known history.')
    expect(markup).toContain(reason)
    expect(markup).toContain(
      'Recovery instructions will be available after a restore point is confirmed.',
    )
    expect(markup).not.toContain('Run a backup to create your first restore point.')
    expect(markup).not.toContain('Create one from the Overview tab.')
    expect(markup).not.toContain('Create a backup before exporting recovery instructions.')
    expect(markup).not.toContain('Choose a restore point')
    expect(markup).not.toContain('Download recovery instructions')
    expect(markup).not.toContain('recovery-kit?')
    expect(markup).not.toContain('Repository copy')
    expect(markup).not.toContain('Recovery password')
  })

  it('explains that a trial restore is optional and does not gate downloads', () => {
    const markup = render({ snapshots: [point], selected: 'snap-1' })
    expect(markup).toContain('This version has not been tested.')
    expect(markup).toContain(
      'A trial restore is an optional check. Downloading a copy does not require one.',
    )
    expect(markup).toContain('Reads the selected file')
    expect(markup).toContain('The source stays in place.')
    expect(markup).toContain('Download restored file')
  })

  it('labels the trial timestamp as the attempt start', () => {
    const trials: TrialAttempt[] = [
      {
        snapshot: 'snap-1',
        status: 'succeeded',
        time: '2026-12-02T10:00:00Z',
        result: { bytes: 13, folder: false, files: 0, directories: 0 },
      },
    ]
    const markup = render({
      state: { source: 'documents', sourceKind: 'file', jobs: [], trials },
      snapshots: [point],
      selected: 'snap-1',
    })
    const text = markup.replace(/<!-- -->/g, '')
    expect(text).toContain('Latest trial for this version: Passed · Started')
    expect(text).toContain('dateTime="2026-12-02T10:00:00Z"')
    expect(text).toContain('Trial restore passed. Read 13 bytes')
    expect(text).toContain('Results apply to this server.')
  })

  it('keeps the blocked warning and hides download actions while blocked', () => {
    const markup = render({
      snapshots: [point],
      blocked: 'Wait for the current operation to finish.',
      selected: 'snap-1',
    })
    expect(markup).toContain('Wait for the current operation to finish.')
    expect(markup).not.toContain('Download restored file')
    expect(markup).not.toContain('Download folder archive')
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Run trial restore<\/button>/)
    expect(markup).toContain('Download recovery instructions')
  })

  it('states that the download is instructions, not files', () => {
    const markup = render({ snapshots: [point], selected: 'snap-1' })
    expect(markup).toContain('The download exports recovery instructions for the selected date')
    expect(markup).toContain('not your files')
    expect(markup).toContain('Download recovery instructions')
  })

  it('lists the repository copy and recovery password as separate requirements', () => {
    const markup = render({ snapshots: [point], selected: 'snap-1' })
    expect(markup).toContain('restore on another computer')
    expect(markup).toContain('stored separately from this guide')
    expect(markup).toContain('Repository copy')
    expect(markup).toContain('Keep a complete copy of the backup repository outside this NAS.')
    expect(markup).toContain('do not include a copy and do not verify one on another computer')
    expect(markup).toContain('Recovery password')
    expect(markup).toContain('Backup repository explains where the repository is stored')
    expect(markup).toContain('provides the recovery password')
    expect(markup).toContain('It does not export the repository.')
  })

  it('keeps the recovery-kit download href on the selected snapshot', () => {
    const markup = render({ snapshots: [point], selected: 'snap-1' })
    expect(markup).toContain('href="/api/apps/backup/recovery-kit?snapshot=snap-1&amp;plan=plan-1"')
  })

  it('asks for a backup date without offering the instructions download', () => {
    const markup = render({ snapshots: [point] })
    expect(markup).toContain('Choose a backup date to export its instructions.')
    expect(markup).not.toContain('Download recovery instructions')
    expect(markup).not.toContain('recovery-kit?')
  })

  it('explains the folder trial and keeps the snapshot browser', () => {
    const markup = render({
      state: { source: 'folder', sourceKind: 'directory', jobs: [] },
      snapshots: [point],
      selected: 'snap-1',
    })
    expect(markup).toContain('Reads and checks the folder archive')
    expect(markup).toContain(
      'A trial restore is an optional check. Downloading a copy does not require one.',
    )
    expect(markup).toContain('Snapshot contents')
    expect(markup).toContain('Download folder archive')
  })

  it('offers the recovery-kit handoff only after a passed trial and keeps the kit focusable', () => {
    const markup = render({
      state: { source: 'documents', sourceKind: 'file', jobs: [], trials: [passedTrial] },
      snapshots: [point],
      selected: 'snap-1',
    })
    expect(markup).toContain('Go to recovery kit for this snapshot')
    expect(markup).toMatch(/<button[^>]*>Go to recovery kit for this snapshot<\/button>/)
    expect(markup).toMatch(/<section[^>]*tabindex="-1"[^>]*aria-label="Recovery kit"/)
  })

  it.each(['failed', 'interrupted', 'running'] as const)(
    'does not offer the recovery-kit handoff for a %s trial',
    (status) => {
      const markup = render({
        state: {
          source: 'documents',
          sourceKind: 'file',
          jobs: [],
          trials: [{ snapshot: 'snap-1', status, time: '2026-12-02T10:00:00Z' }],
        },
        snapshots: [point],
        selected: 'snap-1',
      })
      expect(markup).not.toContain('Go to recovery kit for this snapshot')
    },
  )

  it('does not offer the recovery-kit handoff while the kit is blocked', () => {
    const markup = render({
      state: { source: 'documents', sourceKind: 'file', jobs: [], trials: [passedTrial] },
      snapshots: [point],
      blocked: 'Wait for the current operation to finish.',
      selected: 'snap-1',
    })
    expect(markup).not.toContain('Go to recovery kit for this snapshot')
  })

  it('does not offer the recovery-kit handoff without a selected snapshot', () => {
    const markup = render({
      state: { source: 'documents', sourceKind: 'file', jobs: [], trials: [passedTrial] },
      snapshots: [point],
    })
    expect(markup).not.toContain('Go to recovery kit for this snapshot')
  })

  it('moves keyboard focus to the recovery kit for the selected snapshot on activation', async () => {
    renderDom({
      state: { source: 'documents', sourceKind: 'file', jobs: [], trials: [passedTrial] },
      snapshots: [point],
      selected: 'snap-1',
    })
    const action = screen.getByRole('button', { name: 'Go to recovery kit for this snapshot' })
    action.focus()
    await userEvent.keyboard('{Enter}')
    const kit = screen.getByRole('region', { name: 'Recovery kit' })
    expect(kit).not.toBeNull()
    expect(document.activeElement).toBe(kit)
    expect(kit?.getAttribute('aria-label')).toBe('Recovery kit')
    expect(screen.getByRole('link', { name: 'Download restored file' }).getAttribute('href')).toBe(
      '/api/apps/backup/restore?snapshot=snap-1&plan=plan-1',
    )
  })

  it('keeps the kit guidance and download untouched by the handoff action', async () => {
    renderDom({
      state: { source: 'documents', sourceKind: 'file', jobs: [], trials: [passedTrial] },
      snapshots: [point],
      selected: 'snap-1',
    })
    await userEvent.click(
      screen.getByRole('button', { name: 'Go to recovery kit for this snapshot' }),
    )
    expect(screen.getByText('Repository copy')).toBeTruthy()
    expect(screen.getByText('Recovery password')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Download recovery instructions' }).getAttribute('href'),
    ).toBe('/api/apps/backup/recovery-kit?snapshot=snap-1&plan=plan-1')
  })
})
