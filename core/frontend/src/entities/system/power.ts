const warnings = ['FSD', 'OFF', 'ALARM', 'OVER', 'BYPASS', 'LB', 'RB', 'HB'] as const
const flags = [...warnings, 'OL', 'OB', 'CAL', 'CHRG', 'DISCHRG', 'TRIM', 'BOOST'] as const
const missing = ['unknown', 'stale', 'unavailable', 'unsupported', 'timeout', 'error'] as const
export type PowerFlag = (typeof flags)[number]
export type Observation = {
  observedAt: string
  flags: PowerFlag[]
} & (
  | { status: 'observed'; chargePercent?: number; runtimeSeconds?: number }
  | { status: 'unknown'; chargePercent?: never; runtimeSeconds?: never }
)
export type PowerReading = Observation | { status: (typeof missing)[number] | 'denied' }

function validFlags(input: unknown, warningsOnly: boolean): input is PowerFlag[] {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > flags.length ||
    !input.every((f) => (warningsOnly ? warnings.includes(f) : flags.includes(f)))
  )
    return false
  const seen = new Set(input)
  return (
    seen.size === input.length &&
    (warningsOnly || seen.has('OL') !== seen.has('OB')) &&
    !(seen.has('CHRG') && seen.has('DISCHRG')) &&
    !(seen.has('LB') && seen.has('HB')) &&
    !(seen.has('TRIM') && seen.has('BOOST'))
  )
}

// Freshness is checked by Core at response time, independently of the browser clock.
function utc(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value))
    return false
  const ms = Date.parse(value)
  return (
    Number.isFinite(ms) && ms >= 0 && new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19)
  )
}
export function decodePower(data: unknown): PowerReading {
  const invalid = { status: 'unknown' } as const
  if (!data || typeof data !== 'object' || Array.isArray(data)) return invalid
  const row = data as Record<string, unknown>
  const keys = Object.keys(row)
  const warningsOnly = row.status === 'unknown' && keys.length > 1
  if (row.status !== 'observed' && !warningsOnly) {
    const status = missing.find((s) => s === row.status)
    return status && keys.length === 1 ? { status } : invalid
  }
  const { observedAt, flags, chargePercent, runtimeSeconds } = row
  if (
    !utc(observedAt) ||
    !validFlags(flags, warningsOnly) ||
    keys.some(
      (k) => !['status', 'observedAt', 'flags', 'chargePercent', 'runtimeSeconds'].includes(k),
    )
  )
    return invalid
  if (warningsOnly) return keys.length === 3 ? { status: 'unknown', flags, observedAt } : invalid
  const reading: Observation = { status: 'observed', observedAt, flags }
  if (Object.hasOwn(row, 'chargePercent')) {
    if (
      typeof chargePercent !== 'number' ||
      !Number.isFinite(chargePercent) ||
      chargePercent < 0 ||
      chargePercent > 100
    )
      return invalid
    reading.chargePercent = chargePercent
  }
  if (Object.hasOwn(row, 'runtimeSeconds')) {
    if (
      typeof runtimeSeconds !== 'number' ||
      !Number.isInteger(runtimeSeconds) ||
      runtimeSeconds < 0 ||
      runtimeSeconds > 2678400
    )
      return invalid
    reading.runtimeSeconds = runtimeSeconds
  }
  return reading
}

export async function readPower(signal: AbortSignal): Promise<PowerReading> {
  const timeout = AbortSignal.timeout(6500)
  try {
    const reply = await fetch('/api/v1/system/ups', {
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.any([signal, timeout]),
    })
    if (reply.status === 401 || reply.status === 403) return { status: 'denied' }
    if (
      reply.status !== 200 ||
      reply.headers.get('content-type')?.split(';')[0] !== 'application/json'
    )
      return { status: 'error' }
    return decodePower(await reply.json())
  } catch {
    return { status: timeout.aborted ? 'timeout' : 'error' }
  }
}
