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
      className={
        featured
          ? 'relative grid min-w-0 gap-4 rounded-shape-extra-large bg-tertiary-container p-5 text-on-tertiary-container sm:grid-cols-[1fr_auto] sm:p-6'
          : 'min-w-0 rounded-shape-large bg-surface-container p-5'
      }
    >
      <div className="min-w-0">
        {featured && !detail && (
          <p className="mb-5 text-label-medium font-semibold">MADE FOR YOUR CLOUD</p>
        )}
        <Identity
          onClick={showDetails}
          data-catalog-details={showDetails ? '' : undefined}
          className="group flex w-full min-w-0 items-center gap-4 rounded-shape-medium text-left @max-[20rem]/catalog:flex-col @max-[20rem]/catalog:items-start"
        >
          <AppIcon
            application={manifestIdentity(m)}
            className={cn(
              featured && !detail
                ? '!size-20 !rounded-shape-large [&>span]:!size-10'
                : '!size-14 [&>span]:!size-7',
              '@max-[20rem]/catalog:!size-12 @max-[20rem]/catalog:[&>span]:!size-6',
            )}
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <h2
              className={cn(
                featured && !detail
                  ? 'text-headline-large font-semibold'
                  : 'text-title-large font-semibold',
                '@max-[20rem]/catalog:text-title-large',
              )}
            >
              {m.metadata.name}
            </h2>
            <span className="mt-1 block text-body-small [overflow-wrap:anywhere] opacity-85">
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
        <p className="mt-5 max-w-lg text-body-medium [overflow-wrap:anywhere]">
          {m.metadata.description}
        </p>
        <div className="mt-4">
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
      <div
        hidden={detailUnconfirmed}
        className={
          detailUnconfirmed
            ? 'hidden'
            : featured
              ? detail
                ? 'mt-5 flex flex-wrap items-end gap-2 sm:mt-0'
                : 'mt-5 flex items-end gap-2 sm:mt-0'
              : 'mt-5 flex items-end gap-2'
        }
      >
        {manage || currentVersion === m.metadata.version ? (
          <Link
            to={manage ? '/settings?section=apps' : '/apps/' + m.metadata.id}
            className={cn(
              styles.open,
              detail && manage && currentVersion !== m.metadata.version
                ? 'inline-flex min-h-11 items-center justify-center rounded-shape-medium bg-secondary-container px-5 text-label-large font-semibold text-on-secondary-container'
                : 'inline-flex min-h-11 items-center justify-center rounded-shape-medium bg-primary px-5 text-label-large font-semibold text-on-primary',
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
