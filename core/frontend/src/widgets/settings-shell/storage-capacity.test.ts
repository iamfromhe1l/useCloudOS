import { expect, it } from 'vitest'

import { capacityAt, estimate, transferBytes } from './storage-capacity'

const row = {
  mount_point: '/data',
  filesystem: 'ext4',
  total_bytes: 100,
  used_bytes: 60,
  available_bytes: 25,
  usage_percent: 60,
}
it('measures headroom against available bytes, excluding space unavailable for transfers', () => {
  expect(capacityAt(row)?.excluded).toBe(15)
  expect(estimate(row, 14)).toEqual({ status: 'above', remaining: 11 })
  expect(estimate(row, 15)?.status).toBe('low')
  expect(estimate(row, 25)?.status).toBe('none')
  expect(estimate(row, 26)).toEqual({ status: 'short', remaining: -1 })
  expect(estimate({ ...row, available_bytes: 0 }, 1)?.status).toBe('short')
})
it('rejects unavailable, inconsistent and unsafe byte counts', () => {
  for (const value of [-1, 1.5, 41, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    expect(estimate({ ...row, available_bytes: value }, 1)).toBeNull()
  expect(capacityAt({ ...row, total_bytes: 0, used_bytes: 0, available_bytes: 0 })).toBeNull()
  expect(capacityAt({ ...row, used_bytes: -1 })).toBeNull()
})
it('rounds fractional transfers up to a byte and accepts a decimal comma', () => {
  expect(transferBytes('0.001')).toBe(1073742)
  expect(transferBytes('1,5')).toBe(1.5 * 1024 ** 3)
  for (const input of ['', '0', '-2', '1e3', '0.0001', '8388608', '1.5TB'])
    expect(transferBytes(input)).toBeNull()
})

it('keeps a one-byte shortfall when a large GiB fraction rounds down as a float', () => {
  const bytes = transferBytes('131072.017')
  expect(bytes).toBe(140737506608940)
  const available = 140737506608939
  const disk = {
    ...row,
    total_bytes: available,
    used_bytes: 0,
    available_bytes: available,
    usage_percent: 0,
  }
  expect(estimate(disk, bytes!)).toEqual({ status: 'short', remaining: -1 })
})
