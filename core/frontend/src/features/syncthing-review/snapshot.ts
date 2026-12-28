// Closed offline display contract. No install or trust decision.
const expected = {
  metadata: {
    release: 'v2.2.0',
    publishedAt: '2026-12-08T10:17:33Z',
    source: 'https://github.com/syncthing/syncthing',
    revision: '4c7658921531133bfcb7f73679bf4263555d5332',
    repository: 'ghcr.io/syncthing/syncthing',
    tag: '2.2.0',
    platform: 'linux/amd64',
    indexDigest: 'sha256:49a99e4b6c1304ecd7b726a0fc04c6481a51aa47b5b1cecfb7b595f2ef4f9078',
    manifestDigest: 'sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5',
    attestationManifestDigest:
      'sha256:11c88f9c11ea2dff08b8e58980611a6c3c836d164972effeaf7be1a176a7bddf',
    predicateDigest: 'sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e',
  },
  digest: 'metadata-match-only',
  slsaDescriptor: 'linked',

  profile: 'syncthing-review-v2',
  statement: 'historical-extract',
  review: {
    statementBytes: 22237,
    extractDigest: 'sha256:5532991dabe68c60c5668fa3f51094ec3e0fd5dcda75b9c4a1bf2fff4cad2889',
    claims: 'partial-match',
    materials: 'incomplete',
    publisherSignature: 'not-verified',
  },
  controls: {
    layoutPlan: 'synthetic-only',
    guiPlan: 'synthetic-only',
    guiAccess: 'blocked',
    config: 'unknown',
    auth: 'unknown',
    tls: 'unknown',
  },
  provenance: 'unproven',
  package: null,
  publisher: null,
  approval: 'none',
  installation: 'blocked',
  layout: 'blocked',
  peerTraffic: 'blocked',
  device: 'unknown',
  mobile: 'unknown',
  placement: 'unknown',
  runtime: 'unknown',
  network: 'unknown',
  backup: 'unknown',
  syncIsBackup: false,
  deletionsMayPropagate: true,
  proposed: {
    privateState: 'retained',
    syncFolder: 'dedicated-rw-after-authorization',
    gui: 'separate',
    lan: 'default-off',
  },
} as const
export type Snapshot = typeof expected

// This profile contains only nested records and scalar leaves. Reject arrays,
// omitted fields, unknown fields and changed values regardless of key order.
function matches(value: unknown, pin: unknown): boolean {
  if (value === pin) return true
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !pin ||
    typeof pin !== 'object'
  )
    return false
  const entries = Object.entries(pin)
  return (
    Object.keys(value).length === entries.length &&
    entries.every(
      ([field, expectedValue]) =>
        Object.hasOwn(value, field) &&
        matches((value as Record<string, unknown>)[field], expectedValue),
    )
  )
}

export async function readSnapshot(signal: AbortSignal): Promise<Snapshot | 'denied' | 'unknown'> {
  const response = await fetch('/api/v1/store/candidates/syncthing', {
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: { Accept: 'application/json; profile="' + expected.profile + '"' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (response.status === 401 || response.status === 403) return 'denied'
  if (
    response.status !== 200 ||
    response.headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    return 'unknown'
  return matches(await response.json(), expected) ? expected : 'unknown'
}
