import type { PackageMetadata } from '@usecloud/manifest'

import type { RecipeApplication } from '@/features/catalog-recipes'

export type Target = { image: string } | { app: RecipeApplication }

export function compareImport(target: Target, catalog?: readonly PackageMetadata[]) {
  if (!catalog)
    return { reason: 'Catalog unconfirmed. Wait for a fresh catalog or return to Store to retry.' }
  const matches = catalog.filter(({ manifest }) =>
    'image' in target
      ? manifest.runtime.type === 'container' && manifest.runtime.image === target.image
      : manifest.metadata.id === target.app.id,
  )
  const [candidate] = matches
  if (!candidate)
    return {
      reason:
        'image' in target
          ? 'No exact image reference in this catalog. Check the registry, image name and digest in Compose preview.'
          : 'Application ID missing from this catalog. Review another recipe.',
    }
  if (matches.length !== 1)
    return {
      reason: 'Multiple packages match. Compare their identities in Store before choosing one.',
    }
  if ('app' in target && target.app.version !== candidate.manifest.metadata.version)
    return {
      reason:
        'Catalog version ' +
        candidate.manifest.metadata.version +
        ' differs. Review the version change before using this recipe.',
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
