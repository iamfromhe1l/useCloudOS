import { type ComposePreview, MAX_COMPOSE_BYTES, parseCompose } from './parseCompose'
import type { ReleaseProfile } from './staticPlan'

// Only checked-in summaries can supply guidance. The input selects a profile
// by digest and cannot supply labels, targets, grants or URLs to this view.
export const profiles = Object.values(
  import.meta.glob<ReleaseProfile>('./profiles/*.json', { eager: true, import: 'default' }),
)

export async function reviewInput(source: string): Promise<ComposePreview> {
  const declared = parseCompose(source)
  if (source.length > MAX_COMPOSE_BYTES) return declared
  const candidate = declared.kind === 'error' && source.includes('managed-oci-group')
  if (!candidate && declared.kind !== 'ready') return declared
  const bytes = new TextEncoder().encode(source)
  if (bytes.length > MAX_COMPOSE_BYTES) return declared
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
    const hash =
      'sha256:' +
      Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    const matches = profiles.filter(
      ({ plan }) => hash === (candidate ? plan.candidate : plan.compose),
    )
    const [profile] = matches
    if (profile && matches.length === 1)
      return {
        kind: 'group',
        profile,
        origin: candidate ? 'candidate' : 'compose',
        declared: declared.kind === 'ready' ? declared : undefined,
      }
  } catch {
    if (candidate)
      return {
        kind: 'error',
        message:
          'Cannot compare the release plan. Use a secure browser context with SHA-256 support.',
      }
  }
  if (candidate)
    return {
      kind: 'error',
      message:
        'This file does not match the reviewed release plan. Use the original file without edits.',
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

export function releaseRequirements(profile: ReleaseProfile, target: Target, location: Location) {
  const matches = target.toLowerCase().replace(' ', '/') === profile.plan.platform
  const platform =
    target === 'Unknown'
      ? `Target unknown. The reviewed images require ${profile.plan.platform}.`
      : matches
        ? 'Architecture matches your selection. ' + profile.hardware
        : `Incompatible with the ${profile.plan.platform} images. Choose a plan for the target platform.`
  const storage = {
    Unspecified: 'Choose separate local database storage. Keep it outside the media folder.',
    'Shared with media':
      'Storage conflict. Media and database roots must be distinct and must not overlap.',
    'Network share': 'Unsupported database storage. Use a local volume.',
    'Separate local volume': profile.database,
  }[location]
  return {
    platform,
    storage,
    issues: profile.issues,
    architectureConflict: target !== 'Unknown' && !matches,
    storageConflict: location === 'Shared with media' || location === 'Network share',
  }
}
