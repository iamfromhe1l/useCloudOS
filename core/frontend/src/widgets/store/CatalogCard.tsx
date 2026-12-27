import type { PackageMetadata } from '@usecloud/manifest'
import { Link } from 'react-router-dom'

import { AppIcon, manifestIdentity, TrustBadge, useApplication } from '@/entities/application'
import { InstallApp } from '@/features/install-app'
import { buttonClassName, cn, ExpressiveSurface, Icon, StatusChip } from '@/shared/ui'

import styles from './CatalogCard.module.css'

export function CatalogCard({
  candidate,
  showDetails,
  featured = false,
  detail = false,
  readOnly = false,
  catalogStale = false,
  registryStale = false,
  detailUnconfirmed = false,
}: {
  candidate: PackageMetadata
  showDetails?: () => void
  featured?: boolean
  detail?: boolean
  readOnly?: boolean
  catalogStale?: boolean
  registryStale?: boolean
  detailUnconfirmed?: boolean
}) {
  const m = candidate.manifest
  const installed = useApplication(m.metadata.id)
  const runtime = readOnly ? undefined : installed?.installed
  const currentVersion = runtime?.manifest.metadata.version
  const oci = runtime?.manifest.runtime.type === 'container'
  const failed = oci && runtime.status === 'failed'
  const manage = oci && (failed || !runtime.manifest.frontend)
  const featuredCard = featured && !detail
  const Identity = showDetails && !featuredCard ? 'button' : 'div'
  const content = (
    <>
      <div className={styles.information}>
        {featured && !detail && <p className={styles.featuredLabel}>Featured application</p>}
        <Identity
          onClick={featuredCard ? undefined : showDetails}
          data-catalog-details={showDetails && !featuredCard ? '' : undefined}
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
                  ? 'text-headline-large font-semibold'
                  : 'text-title-large font-semibold',
              )}
            >
              {m.metadata.name}
            </h2>
            <span className="block text-body-small [overflow-wrap:anywhere] opacity-85">
              {detail ? 'Declared author: ' : 'By '}
              {m.metadata.author}
            </span>
          </span>
          {showDetails && !featuredCard && (
            <Icon
              name="chevronRight"
              className="ml-auto size-5 shrink-0 opacity-60 group-hover:opacity-100"
            />
          )}
        </Identity>
        <p className={styles.description}>{m.metadata.description}</p>
        <div className={styles.metadata}>
          {!featuredCard && !detail && (
            <p className="text-body-small">Version {m.metadata.version}</p>
          )}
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
      {readOnly ? null : featuredCard ? (
        <button
          data-featured-details
          className={buttonClassName({ tone: 'primary', shape: 'pill' })}
          onClick={showDetails}
        >
          View application
        </button>
      ) : (
        <div hidden={detailUnconfirmed} className={detailUnconfirmed ? 'hidden' : styles.actions}>
          {manage || currentVersion === m.metadata.version ? (
            <Link
              to={manage ? '/settings?section=apps' : '/apps/' + m.metadata.id}
              className={buttonClassName({
                tone: manage && currentVersion !== m.metadata.version ? 'neutral' : 'primary',
                shape: 'pill',
              })}
            >
              {manage ? 'Manage application' : 'Open'}
            </Link>
          ) : null}
          <InstallApp candidate={candidate} />
        </div>
      )}
    </>
  )
  return (
    <section
      data-catalog-app={featuredCard ? undefined : m.metadata.id}
      data-featured-app={featuredCard ? m.metadata.id : undefined}
    >
      {featuredCard ? (
        <ExpressiveSurface shape="hero" tone="neutral" className={cn(styles.card, styles.featured)}>
          <div aria-hidden="true" className={styles.heroArtwork}>
            <i />
            <i />
            <i />
          </div>
          {content}
        </ExpressiveSurface>
      ) : (
        <div className={cn(styles.card, detail && styles.detail)}>{content}</div>
      )}
    </section>
  )
}
