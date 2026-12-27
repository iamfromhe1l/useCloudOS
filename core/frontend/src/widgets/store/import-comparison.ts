import type { PackageMetadata } from '@usecloud/manifest'

import type { RecipeApplication } from '@/features/catalog-recipes'

import { observeVersion } from './recipe-readiness'

export type Target = { image: string } | { app: RecipeApplication }

export function compareImport(target: Target, catalog?: readonly PackageMetadata[]) {
  if (!catalog)
    return { reason: 'Catalog unconfirmed. Wait for a fresh catalog or return to Store to retry.' }
  if ('app' in target) {
    const match = observeVersion(target.app, catalog)
    switch (match.kind) {
      case 'missing':
        return { reason: 'Application ID missing from this catalog. Review another recipe.' }
      case 'unknown':
        return { reason: 'Catalog version unknown. Refresh the catalog.' }
      case 'ambiguous':
        return {
          reason: 'Multiple packages match. Compare their identities in Store before choosing one.',
        }
      case 'different':
        return {
          reason:
            'Catalog version ' +
            match.version +
            ' differs. Review the version change before using this recipe.',
        }
      case 'exact':
        return { candidate: match.entry }
    }
  }
  const matches = catalog.filter(
    ({ manifest }) =>
      manifest.runtime.type === 'container' && manifest.runtime.image === target.image,
  )
  const [candidate] = matches
  if (!candidate)
    return {
      reason:
        'No exact image reference in this catalog. Check the registry, image name and digest in Compose preview.',
    }
  if (matches.length !== 1)
    return {
      reason: 'Multiple packages match. Compare their identities in Store before choosing one.',
    }
  return { candidate }
}

export function supportedImage(image: string) {
  return (
    image.length <= 512 &&
    /^(?:[a-z0-9]+(?:[._-][a-z0-9]+)*(?::[0-9]{1,5})?\/)*[a-z0-9]+(?:[._-][a-z0-9]+)*(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}|@sha256:[a-f0-9]{64})$/.test(
      image,
    )
  )
}
