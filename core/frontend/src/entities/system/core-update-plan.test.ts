import { describe, expect, it } from 'vitest'

import { parseCoreUpdatePlan } from './core-update-plan'

const stepIds = [
  'verify-target',
  'check-compatibility',
  'prepare-recovery',
  'install-core',
  'restart-core',
  'verify-running-build',
]
const fixture = {
  running: { version: 'dev', commit: 'unknown', build_time: 'unknown' },
  target: null,
  status: 'unavailable',
  applicability: 'unknown',
  compatibility: 'unknown',
  restart: { required_after_install: true, pending: 'unknown' },
  blocker: { code: 'TRUSTED_CORE_CHANNEL_UNAVAILABLE', message: 'Fixture channel unavailable' },
  steps: stepIds.map((id) => ({ id, description: 'Fixture ' + id, status: 'blocked' })),
}

describe('Core update plan contract', () => {
  it('accepts only the current truthful unavailable contract', () => {
    const result = parseCoreUpdatePlan(fixture)
    expect(result.running).toEqual({ version: 'dev', commit: null, buildTime: null })
    expect(result.steps).toEqual(stepIds.map((id) => ({ id, description: 'Fixture ' + id })))
  })

  it('rejects malformed or future status instead of inferring a target or readiness', () => {
    for (const value of [
      null,
      { ...fixture, running: null },
      { ...fixture, target: { version: 'fixture' } },
      { ...fixture, status: 'ready' },
      { ...fixture, blocker: { code: 'OTHER' } },
      { ...fixture, applicability: 'applicable' },
      { ...fixture, compatibility: 'compatible' },
      { ...fixture, restart: { required_after_install: true, pending: 'yes' } },
      { ...fixture, steps: fixture.steps.slice(1) },
      { ...fixture, steps: fixture.steps.map((step) => ({ ...step, status: 'ready' })) },
      { ...fixture, steps: fixture.steps.map((step) => ({ ...step, id: 'verify-target' })) },
    ])
      expect(() => parseCoreUpdatePlan(value)).toThrow()
  })
})
