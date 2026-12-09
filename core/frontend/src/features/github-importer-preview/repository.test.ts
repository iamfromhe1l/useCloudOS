import { describe, expect, it } from 'vitest'

import {
  normalizeRepositoryReference,
  previewRepository,
  type RepositoryMetadata,
} from './repository'

const fixture: RepositoryMetadata = {
  repository: 'example-owner/example-project',
  name: 'Example Project',
  description: 'Synthetic metadata',
  reference: 'v1.0.0',
  version: '1.0.0',
  packages: [],
  composeServices: null,
}

describe('local repository reference', () => {
  it.each([
    'example-owner/example-project',
    'https://github.com/Example-Owner/Example-Project',
    ' https://github.com/example-owner/example-project/ ',
    'https://github.com/example-owner/example-project.git',
  ])('normalizes an ordinary repository reference %s', (value) => {
    expect(normalizeRepositoryReference(value)).toBe(fixture.repository)
    expect(previewRepository(value, [fixture])).toEqual({
      kind: 'ready',
      repository: fixture.repository,
      metadata: fixture,
    })
  })
  it.each([
    '',
    'example-owner',
    'https://github.com/example-owner',
    'https://github.com/example-owner/example-project/tree/main',
    'https://example.com/example-owner/example-project',
  ])('reports unsupported repository shape %s', (value) => {
    expect(previewRepository(value, [fixture])).toEqual({ kind: 'invalid' })
  })
  it('distinguishes missing local metadata from invalid input', () => {
    expect(previewRepository('example-owner/another-project', [fixture])).toEqual({
      kind: 'unavailable',
      repository: 'example-owner/another-project',
    })
  })
  it('does not turn missing package or Compose metadata into an empty declaration', () => {
    const result = previewRepository(fixture.repository, [fixture])
    if (result.kind !== 'ready') throw new Error('Expected local metadata')
    expect(result.metadata.packages).toEqual([])
    expect(result.metadata.composeServices).toBeNull()
  })
})

describe('repository reference length conventions', () => {
  const owner = 'a'.repeat(39)
  const name = 'b'.repeat(100)

  it('accepts exact owner and repository segment limits', () => {
    expect(normalizeRepositoryReference(owner + '/' + name)).toBe(owner + '/' + name)
    expect(normalizeRepositoryReference(owner + 'a/' + name)).toBeNull()
    expect(normalizeRepositoryReference(owner + '/' + name + 'b')).toBeNull()
  })

  it('counts the conventional .git suffix in the 100-character input segment', () => {
    const short = 'b'.repeat(96)
    expect(normalizeRepositoryReference('https://github.com/' + owner + '/' + short + '.git')).toBe(
      owner + '/' + short,
    )
    expect(
      normalizeRepositoryReference('https://github.com/' + owner + '/' + short + 'b.git'),
    ).toBeNull()
  })

  it('matches ordinary mixed-case input to a mixed-case fixture', () => {
    const mixed = { ...fixture, repository: 'Example-Owner/Example-Project' }
    expect(previewRepository('example-owner/EXAMPLE-PROJECT', [mixed])).toEqual({
      kind: 'ready',
      repository: fixture.repository,
      metadata: mixed,
    })
  })
})
