import { expect, it } from 'vitest'

import type { Filesystem } from '@/entities/storage'

import { compareLocation, reading, signedBytes } from './storage-readings'

const data: Filesystem = {
  mount_point: '/data',
  filesystem: 'ext4',
  root_mount_relation: 'different',
  mount_mode: 'read-write',
  used_bytes: 60,
  available_bytes: 35,
  total_bytes: 100,
  usage_percent: 60,
}
const root: Filesystem = { ...data, mount_point: '/', root_mount_relation: undefined }
const first = reading({ filesystems: [root, data] })

it('matches exact paths in either order and keeps reserved bytes out of available', () => {
  const last = reading({
    filesystems: [
      { ...data, used_bytes: 61, available_bytes: 32, usage_percent: 61, mount_mode: 'read-only' },
      root,
    ],
  })
  expect(compareLocation(first, last, '/data')).toEqual({
    access: 'Read-write → Read-only',
    metrics: [
      { label: 'Used', before: 60, after: 61, delta: '+1 B' },
      { label: 'Available', before: 35, after: 32, delta: '−3 B' },
    ],
  })
  expect(compareLocation(last, first, '/data').metrics?.map((m) => m.delta)).toEqual([
    '−1 B',
    '+3 B',
  ])
  expect(compareLocation(first, last, '/').metrics?.map((m) => m.delta)).toEqual(['0 B', '0 B'])
  expect(signedBytes(-1024)).toBe('−1.0 KB')
})
it.each([
  [[], 'not reported'],
  [[{ ...data, mount_point: '/data2' }], 'not reported'],
  [[data, data], 'Duplicate'],
  [[{ ...data, filesystem: 'xfs' }], 'Filesystem changed'],
  [[{ ...data, total_bytes: 120 }], 'Capacity changed'],
  [[{ ...data, root_mount_relation: 'same' }], 'relationship changed'],
  [[{ ...data, root_mount_relation: 'unknown' }], 'relationship unknown'],
  [[{ ...data, root_mount_relation: undefined }], 'relationship unknown'],
  ...[
    { total_bytes: 2 ** 53 },
    { used_bytes: -1 },
    { available_bytes: 41 },
    { used_bytes: 1.1 },
    { usage_percent: NaN },
    { mount_mode: 'unexpected' },
    { filesystem: ' ' },
  ].map((fields) => [[{ ...data, ...fields }], 'Invalid']),
] as [Filesystem[], string][])('withholds only the affected delta for %j', (rows, reason) => {
  const other = reading({ filesystems: [...rows, root] })
  for (const [a, b] of [
    [first, other],
    [other, first],
  ] as const) {
    const result = compareLocation(a, b, '/data')
    expect(result.reason).toContain(reason)
    expect(result.metrics).toBeUndefined()
    expect(compareLocation(a, b, '/').metrics).toHaveLength(2)
  }
})
it('rejects a malformed response instead of counting it as a reading', () => {
  expect(() => reading({ filesystems: null! })).toThrow()
})

it('uses measured available space independently when the reserve changes', () => {
  const snap = (used: number, available: number) =>
    reading({
      filesystems: [{ ...root, used_bytes: used, available_bytes: available, usage_percent: used }],
    })
  expect(compareLocation(snap(40, 50), snap(45, 43), '/').metrics?.map((m) => m.delta)).toEqual([
    '+5 B',
    '−7 B',
  ])
})
