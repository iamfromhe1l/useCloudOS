import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'

import { observeResources, resourcesKey, type Sample, validateResources } from './resource-session'

const normal = {
  cpu: { logical_cores: 4, usage_percent: 0 },
  memory: { total_bytes: 100, used_bytes: 42, available_bytes: 58, usage_percent: 42 },
}
const current = { id: 'one', role: 'admin' }
let client: QueryClient
let session: ReturnType<typeof observeResources>
let sample: Sample | undefined
function start(minutes = 1) {
  session = observeResources(client, minutes, (s) => {
    sample = s
  })
}
function read(queryFn = async () => normal) {
  return client.fetchQuery({ queryKey: resourcesKey, queryFn, staleTime: 0 })
}
beforeEach(() => {
  vi.useFakeTimers()
  sample = undefined
  client = new QueryClient()
  client.setQueryData(['session'], current)
})
afterEach(() => {
  session?.dispose()
  client.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
it('does not count cache writes or an earlier request, but counts identical new responses', async () => {
  let release!: () => void
  const pending = read(async () => {
    await new Promise<void>((r) => {
      release = r
    })
    return normal
  })
  start()
  release()
  await pending
  client.setQueryData(resourcesKey, normal)
  expect(sample?.events).toEqual([])
  await read()
  await vi.advanceTimersByTimeAsync(10000)
  await read()
  expect(sample?.events.map((e) => e.reading)).toEqual([
    { cpu: 0, ram: 42 },
    { cpu: 0, ram: 42 },
  ])
})
it('marks failures and silence as gaps, not zero, then stops at the deadline', async () => {
  start()
  await read()
  await vi.advanceTimersByTimeAsync(16000)
  await read()
  await read(async () => {
    throw new Error('offline')
  }).catch(() => {})
  await vi.advanceTimersByTimeAsync(44000)
  await read()
  expect(sample?.ended).toBeDefined()
  expect(sample?.events.map((e) => e.reading?.cpu)).toEqual([0, undefined, 0, undefined])
})
it('bounds recent events, freezes after Stop and clears on sign out', async () => {
  start(5)
  for (let i = 0; i < 72; i++) await read()
  expect(sample?.events).toHaveLength(60)
  expect(sample?.truncated).toBe(true)
  session?.stop()
  const frozen = sample
  await read()
  expect(sample).toBe(frozen)
  client.removeQueries({ queryKey: ['session'] })
  expect(sample).toBeUndefined()
})
it.each([
  { id: 'two', role: 'admin' },
  { id: 'one', role: 'user' },
])('discards on session change %o before a late reply', async (next) => {
  start()
  await read()
  await read(async () => {
    client.setQueryData(['session'], next)
    return normal
  })
  client.setQueryData(['session'], current)
  await read()
  expect(sample).toBeUndefined()
})
it.each([401, 403])('drops all readings on %i', async (status) => {
  start()
  await read()
  await read(async () => {
    throw new ApiError('denied', status, 'DENIED')
  }).catch(() => {})
  expect(sample).toBeUndefined()
})
it('forgets readings on hide and never restarts on its own', async () => {
  start()
  await read()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await read()
  expect(sample).toBeUndefined()
})
it('requires a confirmed actor and bounded duration', () => {
  start(6)
  expect(sample).toBeUndefined()
  client.clear()
  start()
  expect(sample).toBeUndefined()
})
it('accepts real zero but rejects unsafe values and malformed results', () => {
  expect(validateResources(normal)).toBe(normal)
  for (const usage_percent of [-1, NaN, Infinity, 101])
    expect(() => validateResources({ ...normal, cpu: { ...normal.cpu, usage_percent } })).toThrow()
  expect(() =>
    validateResources({ ...normal, memory: { ...normal.memory, used_bytes: 0 } }),
  ).toThrow()
})

it.each([
  [0, 8, 0],
  [8, 8, 100],
  [3, 8, 37.5],
  [1, 3, 33.3],
  [2, 3, 66.7],
  [1, 16, 6.3],
])('accepts backend RAM rounding for %i of %i', (used, total, percent) => {
  const data = {
    ...normal,
    memory: {
      used_bytes: used,
      total_bytes: total,
      available_bytes: total - used,
      usage_percent: percent,
    },
  }
  expect(validateResources(data)).toBe(data)
})

it.each([
  [3 * 1024 ** 3, 8 * 1024 ** 3, 99],
  [0, 0, 0],
  [1, 16, 6.2],
  [1, 3, NaN],
  [1, 2 ** 53, 0],
])('records invalid RAM %i of %i at %s percent as a gap', async (used, total, percent) => {
  start()
  const memory = {
    used_bytes: used,
    total_bytes: total,
    available_bytes: total - used,
    usage_percent: percent,
  }
  await expect(read(async () => validateResources({ ...normal, memory }))).rejects.toThrow(
    'Invalid system resource reading',
  )
  expect(sample?.events.map((e) => e.reading)).toEqual([undefined])
})
