import type { useApplicationRegistry, useCatalog } from '@/entities/application'
import { appState } from '@/features/nas-setup'

import { validList } from './permission-list'
import { unique, versionRows } from './version-check'

type Catalog = ReturnType<typeof useCatalog>['data']
type Registry = ReturnType<typeof useApplicationRegistry>['data']

// Keep the two observations independent. A failed catalog cannot erase an
// installation, and a failed registry cannot turn an offer into a first install.
export function setupProgress(catalog: Catalog, registry: Registry) {
  const offers =
    catalog?.source === 'local' && Object.keys(catalog).length === 2
      ? unique(catalog.applications)
      : undefined
  const records =
    Array.isArray(registry?.systemApplications) && registry && Object.keys(registry).length === 2
      ? unique(registry.applications)
      : undefined
  const installed =
    records &&
    Array.from(records.values()).every(
      (app) =>
        !('stale' in app || 'partial' in app) &&
        typeof app.status === 'string' &&
        !!app.status &&
        typeof app.manifest.metadata.version === 'string' &&
        !!app.manifest.metadata.version,
    )
      ? records
      : undefined
  const versions =
    catalog && registry && offers && installed ? versionRows(catalog, registry) : undefined
  function step(id: string) {
    const app = installed?.get(id)
    const offer = offers?.get(id)
    const comparison = versions?.find((row) => row.id === id)
    const state = app && (id === 'files' || id === 'backup') ? appState([app], id) : app?.status
    const blocked = app?.publisherRevoked === true
    const usable =
      offer &&
      !('withdrawn' in offer || 'partial' in offer || 'stale' in offer) &&
      !('publisherRevoked' in offer) &&
      ['verified', 'signed', 'unsigned'].includes(offer.trust) &&
      typeof offer.digest === 'string' &&
      !!offer.digest &&
      typeof offer.manifest.metadata.version === 'string' &&
      !!offer.manifest.metadata.version &&
      ['native', 'external', 'container'].includes(offer.manifest.runtime?.type) &&
      validList(offer.manifest.permissions)
    const action =
      installed && usable && !blocked
        ? !app
          ? 'install'
          : comparison?.status === 'Newer'
            ? 'update'
            : undefined
        : undefined
    const note = blocked
      ? 'Publisher revoked'
      : !offers
        ? 'Catalog availability unknown.'
        : !offer
          ? 'Not offered in the current catalog.'
          : !usable
            ? 'Package unavailable'
            : !app
              ? 'In local catalog'
              : action === 'update'
                ? 'Newer in catalog · ' + comparison?.before + ' → ' + comparison?.after
                : comparison?.status === 'Older'
                  ? 'Older in catalog'
                  : comparison?.status === 'Same precedence'
                    ? comparison?.before === comparison?.after
                      ? 'Version ' + comparison?.before
                      : 'No newer version listed'
                    : 'Version comparison unavailable'
    return {
      installed: !!app,
      offered: !!usable && !blocked,
      action,
      note,
      warning: blocked
        ? 'Check publisher trust'
        : state === 'failed'
          ? 'App reported a failure'
          : state === 'stopped'
            ? 'App stopped'
            : state === 'restricted'
              ? 'Check app access in Settings'
              : undefined,
    }
  }
  return { registryConfirmed: !!installed, catalogConfirmed: !!offers, step }
}
