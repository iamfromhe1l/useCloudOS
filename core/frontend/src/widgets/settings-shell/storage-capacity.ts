import type { Filesystem } from '@/entities/storage'

export function transferBytes(input: string) {
  const value = input.trim().replace(',', '.')
  if (!/^\d{1,7}(?:\.\d{1,3})?$/.test(value)) return null
  // Round up before converting to Number so a fractional byte cannot disappear.
  const [whole, fraction = ''] = value.split('.')
  const milliGiB = BigInt(whole + fraction.padEnd(3, '0'))
  const bytes = Number((milliGiB * 1024n ** 3n + 999n) / 1000n)
  return Number.isSafeInteger(bytes) && bytes > 0 ? bytes : null
}

export function capacityAt(row: Filesystem) {
  const { total_bytes: total, used_bytes: used, available_bytes: available } = row
  if (
    ![total, used, available].every((value) => Number.isSafeInteger(value) && value >= 0) ||
    total === 0 ||
    available > total - used
  )
    return null
  return { total, used, available, excluded: total - used - available }
}

export function estimate(row: Filesystem, bytes: number) {
  const capacity = capacityAt(row)
  if (!capacity) return null
  const remaining = capacity.available - bytes
  if (remaining < 0) return { status: 'short', remaining } as const
  if (remaining === 0) return { status: 'none', remaining } as const
  return { status: remaining <= capacity.total / 10 ? 'low' : 'above', remaining } as const
}
