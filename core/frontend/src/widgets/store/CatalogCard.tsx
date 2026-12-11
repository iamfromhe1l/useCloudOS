import type { PackageMetadata } from '@usecloud/manifest'
import { Link } from 'react-router-dom'

import { AppIcon, manifestIdentity, TrustBadge, useApplication } from '@/entities/application'
import { InstallApp } from '@/features/install-app'
import { cn, Icon, StatusChip } from '@/shared/ui'

import styles from './CatalogCard.module.css'

export function CatalogCard({
  candidate,
  showDetails,
  featured = false,
  detail = false,
  catalogStale = false,
  registryStale = false,
  detailUnconfirmed = false,
}: {
  candidate: PackageMetadata
  showDetails?: () => void
  featured?: boolean
  detail?: boolean
  catalogStale?: boolean
  registryStale?: boolean
  detailUnconfirmed?: boolean
}) {
  const m = candidate.manifest
  const installed = useApplication(m.metadata.id)
  const runtime = installed?.installed
  const currentVersion = runtime?.manifest.metadata.version
  const oci = runtime?.manifest.runtime.type === 'container'
  const failed = oci && runtime.status === 'failed'
  const manage = oci && (failed || !runtime.manifest.frontend)
  const Identity = showDetails ? 'button' : 'div'
  return (
    <section
      data-catalog-app={m.metadata.id}
      className={cn(styles.card, featured && !detail && styles.featured, detail && styles.detail)}
    >
      <div className={styles.information}>
        <Identity
          onClick={showDetails}
          data-catalog-details={showDetails ? '' : undefined}
          className={cn(styles.identity, 'group')}
        >
          <AppIcon
            application={manifestIdentity(m)}
            size={featured && !detail ? 'featured' : 'list'}
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <h2
              className={cn(
                featured && !detail
                  ? 'text-title-large font-semibold'
                  : 'text-title-medium font-semibold',
              )}
            >
              {m.metadata.name}
            </h2>
            <span className="block text-body-small [overflow-wrap:anywhere] opacity-85">
              {detail ? 'Declared author: ' : 'By '}
              {m.metadata.author}
            </span>
          </span>
          {showDetails && (
            <Icon
              name="chevronRight"
              className="ml-auto size-5 shrink-0 opacity-60 group-hover:opacity-100"
            />
          )}
        </Identity>
        <p className={styles.description}>{m.metadata.description}</p>
        <div className={styles.metadata}>
          {catalogStale && <p className="mb-1 text-body-small">Last known verification status</p>}
          <TrustBadge
            trust={candidate.trust}
            publisher={detail ? undefined : candidate.signature?.publisherName}
          />
          {oci && (
            <div className="mt-2 space-y-1">
              <StatusChip tone={failed ? 'error' : 'neutral'}>
                {registryStale ? 'Last known: ' : ''}
                {runtime.status}
              </StatusChip>
              {failed && (
                <p className="text-body-small [overflow-wrap:anywhere]">
                  {runtime.lastError || 'Application service failed to start.'}
                </p>
              )}
            </div>
          )}
          {currentVersion && currentVersion !== m.metadata.version && (
            <p className="mt-2 text-body-small">
              {registryStale ? 'Last known installed ' : 'Installed '}
              {currentVersion} · {detailUnconfirmed ? 'Catalog version ' : 'Update available '}
              {m.metadata.version}
            </p>
          )}
        </div>
      </div>
      {detailUnconfirmed && (
        <p className="self-end text-body-small">Actions available after status is confirmed.</p>
      )}
      <div hidden={detailUnconfirmed} className={detailUnconfirmed ? 'hidden' : styles.actions}>
        {manage || currentVersion === m.metadata.version ? (
          <Link
            to={manage ? '/settings?section=apps' : '/apps/' + m.metadata.id}
            className={cn(
              styles.open,
              'inline-flex min-h-11 max-w-full min-w-0 items-center justify-center rounded-shape-pill border px-[clamp(0.5rem,3vw,1rem)] py-2 text-center text-label-large font-semibold [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-focus-ring',
              manage && currentVersion !== m.metadata.version
                ? 'border-transparent bg-secondary-container text-on-secondary-container'
                : 'border-primary bg-primary text-on-primary',
            )}
          >
            {manage ? 'Manage application' : 'Open'}
          </Link>
        ) : null}
        <InstallApp candidate={candidate} />
      </div>
    </section>
  )
}
