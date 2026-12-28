import { readCandidate } from '@/entities/store-candidate'
// Closed display contract for the reviewed #229 snapshot. Never an install pin.
const expected = {
  metadata: {
    release: 'v12.4',
    publishedAt: '2026-10-26T21:30:17Z',
    source: 'https://github.com/jellyfin/jellyfin',
    revision: '83d0d0e7f76e23e2e085c8ff67d28b772d35967d',
    repository: 'ghcr.io/jellyfin/jellyfin',
    tag: '12.4',
    platform: 'linux/amd64',
    indexDigest: 'sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771',
    manifestDigest: 'sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e',
    lockDigest: 'sha256:7552adf3ff176f77ed4aea35c4bbab0a7531aa59e548d6b90718e501981ad159',
    recordDigest: 'sha256:4b21c6f081cbaf3c3c7861f036561e57a61c97684ec2785250afdcfbc3fffad4',
  },
  digest: 'metadata-match-only',
  provenance: 'unproven',
  snapshotRevision: '6ec0152edcc4abab40d8bd8997f9e7797fe01d29',
  committedAt: '2026-12-28T13:32:57Z',
  package: null,
  approval: 'none',
  installation: 'blocked',
  placement: 'unknown',
  runtime: 'unknown',
  backup: 'unknown',
  network: 'unknown',
  proposed: {
    '/config': 'retained',
    '/cache': 'separate',
    '/media': 'read-only',
    lan: 'default-off',
  },
} as const

// Flatten in contract order. The same groups drive the visible counts.
export const blockerGroups = {
  'Base images': ['WebBase', 'ServerBase', 'RuntimeBase'],
  'Build tools': ['Node', 'NPM', 'Dotnet', 'FFmpeg', 'Recipe', 'Toolchain'],
  Dependencies: [
    'NPMLock',
    'NPMClosure',
    'NuGetClosure',
    'APTSnapshot',
    'APTClosure',
    'AdditionalDownloads',
  ],
  'Independent lock': ['independentLock'],
} as const

const projectBuild = {
  candidate: 'jellyfin-project-12.4-amd64-v1',
  platform: expected.metadata.platform,
  server: expected.metadata.revision,
  web: '0a580ce8df89282dfd120b6d5efb8e106da23bd5',
  packaging: '12a5fb713de032ee311b5ec9c2639293aa329665',
  dockerfile: 'sha256:b56d241c6380884b66132e05e7b0931060312c42088614caee01bc1cc8ed0c25',
  status: 'HOLD',
  blockers: Object.values(blockerGroups).flat(),
  publisher: null,
  outputDigest: null,
  package: null,
  provenance: 'unproven',
  installation: 'blocked',
} as const
const extended = { ...expected, projectBuild }

export type Snapshot = typeof expected & { projectBuild?: typeof projectBuild }
export function readSnapshot(signal: AbortSignal) {
  return readCandidate<Snapshot>('jellyfin', signal, [expected, extended])
}
