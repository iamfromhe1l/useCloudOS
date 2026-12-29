export { CandidateReview } from './CandidateReview'
export { SupplyEvidence } from './SupplyEvidence'
function same(actual: unknown, reference: unknown): boolean {
  if (actual === reference) return true
  if (Array.isArray(reference))
    return (
      Array.isArray(actual) &&
      actual.length === reference.length &&
      reference.every((item, i) => same(actual[i], item))
    )
  if (
    !actual ||
    !reference ||
    typeof actual !== 'object' ||
    typeof reference !== 'object' ||
    Array.isArray(actual)
  )
    return false
  const fields = Object.entries(reference)
  return (
    Object.keys(actual).length === fields.length &&
    fields.every(
      ([key, value]) =>
        Object.hasOwn(actual, key) && same((actual as Record<string, unknown>)[key], value),
    )
  )
}

const accept = {
  jellyfin: 'application/json; profile="jellyfin-build-v1"',
  syncthing: 'application/json; profile="syncthing-review-v2"',
  paperless: 'application/json',
  memos: 'application/json',
} as const

export async function readCandidate<T>(
  project: keyof typeof accept,
  signal: AbortSignal,
  contracts: readonly T[],
): Promise<T | 'unknown' | 'denied'> {
  // The shared JSON helper accepts any 2xx, but only a 200 is evidence here.
  const reply = await fetch('/api/v1/store/candidates/' + project, {
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: { Accept: accept[project] },
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (reply.status === 401 || reply.status === 403) return 'denied'
  if (
    reply.status !== 200 ||
    reply.headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    return 'unknown'
  const result: unknown = await reply.json()
  if (contracts.some((contract) => same(result, contract))) return result as T
  return 'unknown'
}
