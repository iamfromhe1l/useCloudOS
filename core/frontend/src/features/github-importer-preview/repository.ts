export interface RepositoryMetadata {
  repository: string
  name: string
  description: string | null
  reference: string | null
  version: string | null
  packages: { name: string; version: string | null }[] | null
  composeServices: string[] | null
}

export type RepositoryPreviewResult =
  | { kind: 'invalid' }
  | { kind: 'unavailable'; repository: string }
  | { kind: 'ready'; repository: string; metadata: RepositoryMetadata }

const repositoryPattern =
  /^(?:https:\/\/github\.com\/)?([a-z\d](?:[a-z\d-]{0,38}))\/([a-z\d_.-]{1,100})\/?$/i

export function normalizeRepositoryReference(value: string): string | null {
  const match = repositoryPattern.exec(value.trim())
  if (!match) return null
  const owner = match[1]!
  const name = match[2]!.replace(/\.git$/i, '')
  if (!name || name === '.' || name === '..') return null
  return owner.toLowerCase() + '/' + name.toLowerCase()
}

export function previewRepository(
  reference: string,
  fixtures: readonly RepositoryMetadata[],
): RepositoryPreviewResult {
  const repository = normalizeRepositoryReference(reference)
  if (!repository) return { kind: 'invalid' }
  const metadata = fixtures.find(
    (entry) => normalizeRepositoryReference(entry.repository) === repository,
  )
  return metadata ? { kind: 'ready', repository, metadata } : { kind: 'unavailable', repository }
}
