import { describe, expect, it } from 'vitest'

import type { ContainerSummary } from '@/entities/container'

import {
  type ContainerDiscovery,
  defaultDiscovery,
  discoverContainers,
  discoveryFromSearchParams,
  discoveryToSearchParams,
  hasDiscoveryConditions,
  isContainerDiscovery,
  readContainerNavigationState,
} from './discovery'

function container(overrides: Partial<ContainerSummary> & { id: string }): ContainerSummary {
  return {
    name: overrides.id,
    image: 'example/image:1',
    state: 'running',
    status: 'Up 2 hours',
    created_at: '2026-10-06T12:00:00Z',
    ...overrides,
  }
}

const alpha = container({ id: 'a1', name: 'alpha', image: 'repo/alpha:1' })
const beta = container({ id: 'b2', name: 'beta', image: 'repo/beta:1' })
const gamma = container({ id: 'c3', name: 'Gamma', image: 'repo/gamma:1', state: 'exited' })
const paused = container({ id: 'd4', name: 'delta', image: 'repo/delta:1', state: 'paused' })
const weird = container({ id: 'e5', name: 'epsilon', image: 'repo/epsilon:1', state: 'mystery' })

describe('discoverContainers', () => {
  it('returns everything for an empty query and default conditions', () => {
    expect(discoverContainers([alpha, beta, gamma], defaultDiscovery)).toEqual([alpha, beta, gamma])
  })

  it('matches case-insensitively and ignores surrounding whitespace', () => {
    const discovery: ContainerDiscovery = { ...defaultDiscovery, query: '  ALpHa  ' }
    expect(discoverContainers([alpha, beta], discovery)).toEqual([alpha])
  })

  it('matches by image name as well as container name', () => {
    const discovery: ContainerDiscovery = { ...defaultDiscovery, query: 'repo/gamma' }
    expect(discoverContainers([alpha, beta, gamma], discovery)).toEqual([gamma])
  })

  it('falls back to the id prefix when the name is empty', () => {
    const anonymous = container({ id: 'abcdef123456', name: '' })
    const discovery: ContainerDiscovery = { ...defaultDiscovery, query: 'abcdef' }
    expect(discoverContainers([anonymous], discovery)).toEqual([anonymous])
  })

  it('treats stopped as exited and groups every other state under other', () => {
    expect(
      discoverContainers([alpha, gamma, paused, weird], { ...defaultDiscovery, filter: 'stopped' }),
    ).toEqual([gamma])
    expect(
      discoverContainers([alpha, gamma, paused, weird], { ...defaultDiscovery, filter: 'other' }),
    ).toEqual([paused, weird])
    expect(discoverContainers([alpha, gamma], { ...defaultDiscovery, filter: 'running' })).toEqual([
      alpha,
    ])
  })

  it('keeps unknown states out of running and stopped', () => {
    expect(discoverContainers([weird], { ...defaultDiscovery, filter: 'running' })).toEqual([])
    expect(discoverContainers([weird], { ...defaultDiscovery, filter: 'stopped' })).toEqual([])
  })

  it('combines search, filter and sort together', () => {
    const discovery: ContainerDiscovery = { query: 'repo', filter: 'other', sort: 'name' }
    expect(discoverContainers([alpha, beta, gamma, paused, weird], discovery)).toEqual([
      paused,
      weird,
    ])
  })

  it('sorts by name case-insensitively and breaks ties by id', () => {
    const twin = container({ id: 'z9', name: 'alpha', image: 'repo/twin:1' })
    const discovery: ContainerDiscovery = { ...defaultDiscovery, sort: 'name' }
    expect(discoverContainers([twin, beta, alpha], discovery).map((item) => item.id)).toEqual([
      'a1',
      'z9',
      'b2',
    ])
  })

  it('sorts by status with active states first and deterministic ties', () => {
    const discovery: ContainerDiscovery = { ...defaultDiscovery, sort: 'status' }
    expect(
      discoverContainers([gamma, paused, alpha, weird, beta], discovery).map((item) => item.id),
    ).toEqual(['a1', 'b2', 'd4', 'c3', 'e5'])
  })

  it('preserves the source order for the default sort', () => {
    const discovery: ContainerDiscovery = { ...defaultDiscovery, sort: 'default' }
    expect(discoverContainers([gamma, alpha, beta], discovery)).toEqual([gamma, alpha, beta])
  })

  it('returns an empty list when nothing matches', () => {
    const discovery: ContainerDiscovery = { ...defaultDiscovery, query: 'missing' }
    expect(discoverContainers([alpha, beta], discovery)).toEqual([])
  })
})

describe('hasDiscoveryConditions', () => {
  it('is false only for the default conditions', () => {
    expect(hasDiscoveryConditions(defaultDiscovery)).toBe(false)
    expect(hasDiscoveryConditions({ ...defaultDiscovery, query: '   ' })).toBe(false)
    expect(hasDiscoveryConditions({ ...defaultDiscovery, query: 'x' })).toBe(true)
    expect(hasDiscoveryConditions({ ...defaultDiscovery, filter: 'running' })).toBe(true)
    expect(hasDiscoveryConditions({ ...defaultDiscovery, sort: 'name' })).toBe(true)
  })
})

describe('discovery search params', () => {
  it('writes only non-default values so the default route stays clean', () => {
    expect(discoveryToSearchParams(defaultDiscovery).toString()).toBe('')
    expect(discoveryToSearchParams({ ...defaultDiscovery, query: 'jelly' }).toString()).toBe(
      'query=jelly',
    )
    expect(discoveryToSearchParams({ ...defaultDiscovery, filter: 'running' }).toString()).toBe(
      'filter=running',
    )
    expect(discoveryToSearchParams({ ...defaultDiscovery, sort: 'name' }).toString()).toBe(
      'sort=name',
    )
  })

  it('round-trips every combination of conditions', () => {
    const cases: ContainerDiscovery[] = [
      { query: 'jelly', filter: 'running', sort: 'name' },
      { query: '', filter: 'stopped', sort: 'status' },
      { query: 'repo/alpha', filter: 'other', sort: 'default' },
      { query: 'a b', filter: 'all', sort: 'name' },
    ]
    for (const conditions of cases) {
      expect(discoveryFromSearchParams(discoveryToSearchParams(conditions))).toEqual(conditions)
    }
  })

  it('falls back to defaults for unknown or malformed params', () => {
    const params = new URLSearchParams('query=jelly&filter=bogus&sort=nope')
    expect(discoveryFromSearchParams(params)).toEqual({
      query: 'jelly',
      filter: 'all',
      sort: 'default',
    })
  })

  it('treats missing params as the default conditions', () => {
    expect(discoveryFromSearchParams(new URLSearchParams())).toEqual(defaultDiscovery)
  })
})

describe('navigation state', () => {
  it('accepts a valid discovery and focus', () => {
    const state = readContainerNavigationState({
      discovery: { query: 'jelly', filter: 'running', sort: 'name' },
      focus: 'abc123',
    })
    expect(state).toEqual({
      discovery: { query: 'jelly', filter: 'running', sort: 'name' },
      focus: 'abc123',
    })
  })

  it('rejects malformed discovery but keeps a valid focus', () => {
    const state = readContainerNavigationState({ discovery: { query: 1 }, focus: 'abc123' })
    expect(state).toEqual({ focus: 'abc123' })
  })

  it('returns null when nothing usable is present', () => {
    expect(readContainerNavigationState(null)).toBeNull()
    expect(readContainerNavigationState('string')).toBeNull()
    expect(readContainerNavigationState({})).toBeNull()
    expect(readContainerNavigationState({ discovery: 'nope' })).toBeNull()
  })

  it('isContainerDiscovery validates the shape', () => {
    expect(isContainerDiscovery({ query: '', filter: 'all', sort: 'default' })).toBe(true)
    expect(isContainerDiscovery({ query: '', filter: 'bogus', sort: 'default' })).toBe(false)
    expect(isContainerDiscovery({ query: '', filter: 'all', sort: 'bogus' })).toBe(false)
    expect(isContainerDiscovery(null)).toBe(false)
  })
})
