import { type ComposePreview, MAX_COMPOSE_BYTES, parseCompose } from './parseCompose'
import type { PlanIssue } from './staticPlan'

// SHA-256 of the reviewed UTF-8 text. These identify inputs for advice only.
// Never infer publisher trust or a running service from a document match.
const candidate = '5aa2d10768ad91b63c5eca41a6bf227b22884383d1181d9bd5ad03d518f6498c'
const compose = '1455e3f474687cb96ecb2eab23a0a7268ac5515b094022c66f3902ceb7f0a564'

export type LocalPreview =
  ComposePreview | { kind: 'immich'; declared?: Extract<ComposePreview, { kind: 'ready' }> }

export async function reviewInput(source: string): Promise<LocalPreview> {
  const declared = parseCompose(source)
  if (!source.includes('immich-server') || source.length > MAX_COMPOSE_BYTES) return declared
  const bytes = new TextEncoder().encode(source)
  if (bytes.length > MAX_COMPOSE_BYTES) return declared
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    if (hash === candidate) return { kind: 'immich' }
    if (hash === compose && declared.kind === 'ready') return { kind: 'immich', declared }
  } catch {
    // Web Crypto may be unavailable on plain HTTP. Keep generic Compose available.
    if (declared.kind === 'error' && source.includes('managed-oci-group'))
      return {
        kind: 'error',
        message:
          'Cannot compare the release plan. Use a secure browser context with SHA-256 support.',
      }
  }
  if (declared.kind === 'error' && source.includes('managed-oci-group'))
    return {
      kind: 'error',
      message:
        'This file does not match the reviewed Immich v3.4.2 plan. Use the original file without edits.',
    }
  return declared
}

export const targets = ['Unknown', 'Linux amd64', 'Linux arm64', 'Other'] as const
export type Target = (typeof targets)[number]

export const locations = [
  'Unspecified',
  'Separate local volume',
  'Shared with media',
  'Network share',
] as const
export type Location = (typeof locations)[number]

export function immichRequirements(target: Target, location: Location) {
  const platform =
    target === 'Unknown'
      ? 'Target unknown. This plan pins Linux amd64 images only.'
      : target === 'Linux amd64'
        ? 'Architecture matches your selection. Verify x86-64-v2 for ML, at least two cores and 6 GB RAM.'
        : 'Incompatible with these Linux amd64 pins. Review a release plan for the target platform.'
  const storage = {
    Unspecified: 'Choose separate local database storage. Do not place it inside the media folder.',
    'Shared with media':
      'Storage conflict. Media and database roots must be distinct and must not overlap.',
    'Network share': 'Unsupported database storage. PostgreSQL requires a local volume.',
    'Separate local volume':
      'Verify ownership, no overlap with media and 128 MB of database shared memory.',
  }[location]
  const issues: PlanIssue[] = [
    {
      field: 'Private network',
      reason:
        'The server needs private access to database, redis and immich-machine-learning. No service network is configured by this plan.',
    },
    {
      field: 'Local address',
      reason:
        'Require a separate private HTTPS origin at / with Immich sign-in. Do not publish the Compose host port.',
    },
    {
      field: 'Volume ownership',
      reason:
        'Only the server should mount media (/data), PostgreSQL its database (/var/lib/postgresql/data) and ML its replaceable cache (/cache). No bindings are approved.',
    },
    {
      field: 'Database credential',
      reason:
        'Provide an app-scoped secret only to the server and database. No shared environment file or secret value is needed for preview.',
    },
  ]
  return { platform, storage, issues }
}
