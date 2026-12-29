import type { PackageMetadata } from '@usecloud/manifest'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { AppIcon, manifestIdentity, TrustBadge, useApplication } from '@/entities/application'
import { InstallApp } from '@/features/install-app'
import { buttonClassName, cn, ExpressiveSurface, Icon, StatusChip } from '@/shared/ui'

import styles from './CatalogCard.module.css'

export function CatalogCard({
  candidate,
  children,
  showDetails,
  featured = false,
  detail = false,
  readOnly = false,
  catalogStale = false,
  registryStale = false,
  detailUnconfirmed = false,
}: {
  children?: ReactNode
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
  const Identity = showDetails ? 'button' : 'div'
  const content = (
    <>
      <div className={styles.information}>
        <Identity
          onClick={showDetails}
          data-featured-details={featuredCard ? '' : undefined}
          data-catalog-details={showDetails ? '' : undefined}
          className={cn(styles.identity, 'group')}
        >
          <AppIcon application={manifestIdentity(m)} size={featured ? 'featured' : 'list'} />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {featuredCard && (
              <span className="block text-label-medium">Featured · View application</span>
            )}
            <h2
              className={cn(
                'text-title-large font-semibold',
                featured && 'sm:text-headline-medium',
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
        {detail && (
          <div className="mt-2 flex flex-wrap items-baseline gap-x-2 text-body-small wrap-anywhere">
            <strong>Store catalog · {m.metadata.version}</strong>
            <span>Package digest</span>
            <bdi className="min-w-0 font-mono">{candidate.digest || 'Not reported'}</bdi>
          </div>
        )}
        <div className={styles.metadata}>
          {!detail && <p className="text-body-small">Version {m.metadata.version}</p>}
          {detail && (
            <p className="text-body-small">
              {catalogStale ? 'Last known verification status' : 'Verification status'}
            </p>
          )}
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
      {children}
      {readOnly ? null : (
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
      className="min-w-0"
      data-catalog-app={m.metadata.id}
      data-featured-app={featuredCard ? m.metadata.id : undefined}
    >
      {featuredCard ? (
        <ExpressiveSurface
          shape="hero"
          tone="secondary"
          className={cn(styles.card, styles.featured)}
        >
          {content}
        </ExpressiveSurface>
      ) : (
        <div className={cn(styles.card, detail ? styles.detail : styles.row)}>{content}</div>
      )}
    </section>
  )
}
