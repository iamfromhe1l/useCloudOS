import { describe, expect, it, vi } from 'vitest'

import profile from './profiles/immich-v3.4.2.json'
import { locations, releaseRequirements, reviewInput, targets } from './releaseRequirements'

describe('Immich release comparison', () => {
  it('keeps network, origin, mount and secret gaps for every manual combination', () => {
    for (const target of targets)
      for (const location of locations) {
        const result = releaseRequirements(profile, target, location)
        expect(result.architectureConflict).toBe(['Linux arm64', 'Other'].includes(target))
        expect(result.storageConflict).toBe(
          ['Shared with media', 'Network share'].includes(location),
        )
        expect(result.issues.map((issue) => issue.field)).toEqual([
          'Publisher and readiness',
          'Private network',
          'Local address',
          'Database credential',
        ])
        if (target === 'Linux arm64' || target === 'Other')
          expect(result.platform).toContain('Incompatible')
        if (location === 'Network share') expect(result.storage).toContain('Unsupported')
        if (location === 'Shared with media') expect(result.storage).toContain('conflict')
      }
  })
  it('keeps an unrelated Compose plan available without Web Crypto', async () => {
    vi.stubGlobal('crypto', {})
    try {
      expect(
        await reviewInput('services:\n  immich-server:\n    image: example/server:1'),
      ).toMatchObject({ kind: 'ready' })
      expect(await reviewInput('runtime: managed-oci-group\nname: immich-server')).toMatchObject({
        kind: 'error',
        message: expect.stringContaining('secure browser'),
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('does not identify a release by its service name', async () => {
    expect(
      (await reviewInput('services:\n  immich-server:\n    image: example/server:1')).kind,
    ).toBe('ready')
  })
})
