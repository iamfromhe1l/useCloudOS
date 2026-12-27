import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import type { TrialResult } from '@/shared/api'

import { BackupTrialRestore } from './BackupTrialRestore'

it.each([true, false, undefined, 'true', null])(
  'qualifies content evidence for %s',
  (contentVerified) => {
    const result = {
      bytes: 13,
      folder: false,
      files: 0,
      directories: 0,
      contentVerified,
    } as TrialResult
    const text = renderToStaticMarkup(
      <BackupTrialRestore
        planId="fixture"
        snapshot="snap"
        folder={false}
        disabled={false}
        attempt={{ snapshot: 'snap', status: 'succeeded', time: '2026-12-02T10:00:00Z', result }}
        onOpenRecoveryKit={() => {}}
      />,
    )
    expect(text.includes('SHA-256 matches')).toBe(contentVerified === true)
    expect(text.includes('SHA-256 not checked')).toBe(
      contentVerified === false || contentVerified === undefined,
    )
    if (contentVerified === null || typeof contentVerified === 'string') {
      expect(text).toContain('Result not confirmed')
      expect(text).not.toContain('Trial restore passed')
      expect(text).not.toContain('Go to recovery kit')
    }
  },
)

it.each([true, false, undefined])(
  'keeps only historical evidence during a failed read (%s)',
  (contentVerified) => {
    const text = renderToStaticMarkup(
      <BackupTrialRestore
        planId="fixture"
        snapshot="snap"
        folder={false}
        disabled={true}
        stateUnconfirmed
        attempt={{
          snapshot: 'snap',
          status: 'succeeded',
          time: '2026-12-02T10:00:00Z',
          result: { bytes: 13, folder: false, files: 0, directories: 0, contentVerified },
        }}
        onOpenRecoveryKit={() => {}}
      />,
    )
    expect(text).toContain('Last known trial for this version: Passed')
    expect(text.includes('SHA-256 matched at that time')).toBe(contentVerified === true)
    expect(text).not.toMatch(/Latest trial|Trial restore passed|SHA-256 matches|Go to recovery kit/)
  },
)
