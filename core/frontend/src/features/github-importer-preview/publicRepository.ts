import { ApiError, request } from '@/shared/api'

import { normalizeRepositoryReference } from './repository'

interface PublicMetadata {
  full_name: string
  default_branch: string
  archived: boolean
  fork: boolean
}

export const failures = {
  invalid: [
    'Unsupported repository reference',
    'Use owner/repository or its https://github.com root link without .git, branches or credentials.',
  ],
  GITHUB_NOT_FOUND: [
    'Public repository not found',
    'Check the spelling. A private repository can return the same response.',
  ],
  GITHUB_BUSY: ['Two checks in progress', 'Try again when a check finishes on this server.'],
  GITHUB_LIMIT: [
    'GitHub rate limit reached',
    'Wait before checking again. No automatic retries are scheduled.',
  ],
  GITHUB_UNSUPPORTED: [
    'Unsupported GitHub response',
    'The response could not confirm the requested public repository. Redirects are not followed.',
  ],
  PERMISSION_DENIED: [
    'Administrator access required',
    'Ask the server administrator to check this repository.',
  ],
  unavailable: ['GitHub metadata unavailable', 'The check did not complete. Try again later.'],
} as const

export type Review =
  | { kind: 'ready'; metadata: PublicMetadata }
  | { kind: 'error'; reason: keyof typeof failures }
  | { kind: 'loading' }

function publicName(value: string) {
  const input = value.trim()
  const ref = normalizeRepositoryReference(input)
  if (
    !ref ||
    ref !== input.toLowerCase() ||
    ref.includes('-/') ||
    ref.split('/')[0]!.includes('--')
  )
    return null
  return ref
}

export async function checkRepository(input: string, signal: AbortSignal): Promise<Review> {
  const link = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/?$/i.exec(input.trim())
  const ref = publicName(link?.[1] ?? input)
  if (link && link[1] !== link[1]?.trim()) return { kind: 'error', reason: 'invalid' }
  if (!ref) return { kind: 'error', reason: 'invalid' }
  try {
    const metadata = await request<PublicMetadata>('/api/v1/catalog/github/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ref),
      signal,
      cache: 'no-store',
      redirect: 'error',
    })
    if (
      !metadata ||
      typeof metadata.full_name !== 'string' ||
      publicName(metadata.full_name) !== ref ||
      typeof metadata.default_branch !== 'string' ||
      !metadata.default_branch.trim() ||
      metadata.default_branch.length > 255 ||
      typeof metadata.archived !== 'boolean' ||
      typeof metadata.fork !== 'boolean'
    )
      return { kind: 'error', reason: 'GITHUB_UNSUPPORTED' }
    return { kind: 'ready', metadata }
  } catch (error) {
    if (error instanceof ApiError) {
      switch (error.code) {
        case 'GITHUB_NOT_FOUND':
        case 'GITHUB_BUSY':
        case 'GITHUB_LIMIT':
        case 'GITHUB_UNSUPPORTED':
        case 'PERMISSION_DENIED':
          return { kind: 'error', reason: error.code }
      }
    }
    return { kind: 'error', reason: 'unavailable' }
  }
}
