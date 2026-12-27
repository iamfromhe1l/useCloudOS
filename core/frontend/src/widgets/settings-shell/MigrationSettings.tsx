import { type Ref, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useApplicationRegistry, useRegistryBlock } from '@/entities/application'
import { MAX_MIGRATION_INVENTORY_APPS } from '@/shared/lib'
import { EmptyState, LoadingState, PillButton, SettingsSection, StatusChip } from '@/shared/ui'

import { inventoryText, migrationInventory } from './migrationInventory'
import { RecoveryInventory } from './RecoveryInventory'
import { RecoverySteps } from './RecoverySteps'

export function MigrationSettings({
  headingRef,
  backRef,
}: {
  headingRef?: Ref<HTMLHeadingElement>
  backRef?: Ref<HTMLAnchorElement>
}) {
  // Observe existing Shell registry reads. This view performs no fetch of its own.
  const query = useApplicationRegistry({ observeOnly: true })
  const block = useRegistryBlock()
  const registry =
    !block && Array.isArray(query.data?.applications) ? query.data.applications : undefined
  const inventory = registry ? migrationInventory(registry) : undefined
  const confirmed = query.isSuccess && query.fetchStatus === 'idle' && inventory !== undefined
  const downloadAvailable = confirmed && Boolean(inventory?.apps.length)
  const storeAvailable =
    confirmed &&
    Array.isArray(query.data?.systemApplications) &&
    query.data.systemApplications.some((a) => a?.id === 'store' && a.route === '/store')
  const [downloadMessage, setDownloadMessage] = useState('')
  const steps = useRef<HTMLHeadingElement>(null)
  const downloadRef = useRef<HTMLButtonElement>(null)
  const actions = useCallback(
    (node: HTMLDivElement | null) => () => {
      if (node?.contains(document.activeElement)) downloadRef.current?.focus()
    },
    [],
  )
  useLayoutEffect(() => {
    // The warning above the list can shift a focused button out of view.
    // Scroll only if the user is already focused on it; never steal focus.
    const button = downloadRef.current
    if (button && document.activeElement === button) button.scrollIntoView({ block: 'nearest' })
  }, [downloadAvailable])

  function download() {
    if (!downloadAvailable || !inventory) return
    let url: string | undefined
    try {
      url = URL.createObjectURL(
        new Blob([inventoryText(inventory.apps)], { type: 'application/json' }),
      )
      const link = document.createElement('a')
      link.href = url
      link.download =
        inventory.omitted || inventory.incomplete
          ? 'usecloudos-app-inventory-partial.json'
          : 'usecloudos-app-inventory.json'
      link.click()
      setDownloadMessage('Inventory download requested. Check your browser downloads.')
    } catch {
      setDownloadMessage('Could not prepare the download. Your inventory is still visible here.')
    } finally {
      if (url) {
        const objectUrl = url
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      }
    }
  }
  return (
    <div className="min-w-0 space-y-3">
      <Link
        ref={backRef}
        to="?section=apps"
        className="inline-flex min-h-11 scroll-mt-4 items-center text-label-large text-primary underline"
      >
        Back to Apps
      </Link>
      <header>
        <h2 ref={headingRef} tabIndex={-1} className="text-title-large font-semibold">
          Moving to a new server
        </h2>
        <p className="mt-2 text-body-medium text-on-surface-variant">
          Registry inventory only. Installation does not confirm a backup.
        </p>
      </header>
      <SettingsSection title="Installed application inventory">
        <div className="space-y-3">
          {!confirmed && (
            <div role="status" className="space-y-2 text-body-small">
              {block ? (
                <p>
                  {block === 'denied'
                    ? 'Registry access denied.'
                    : 'Registry access could not be verified.'}{' '}
                  Inventory hidden.
                </p>
              ) : inventory ? (
                <>
                  <StatusChip tone="warning">Last known inventory</StatusChip>
                  <p>
                    The current list is not confirmed while the registry is updating or unavailable.
                    Download is unavailable until it is confirmed.
                  </p>
                </>
              ) : query.isPending && query.fetchStatus === 'fetching' ? (
                <LoadingState message="Waiting for the application registry…" />
              ) : (
                <p>
                  Application inventory unavailable. This does not mean that no applications are
                  installed.
                </p>
              )}
            </div>
          )}
          {confirmed && (inventory.omitted > 0 || inventory.incomplete > 0) && (
            <p role="status" className="text-body-small text-on-surface-variant">
              This export is partial. Storage review covers only listed apps. Some details may be
              missing.
              {inventory.limitOmitted &&
                ' Export limit: ' +
                  MAX_MIGRATION_INVENTORY_APPS +
                  ' applications. Omitted at the limit: ' +
                  inventory.limitOmitted +
                  '.'}
            </p>
          )}
          <p id="migration-download-note" className="text-body-small text-on-surface-variant">
            JSON only · App names, IDs and versions. App names and IDs may be sensitive. Review
            before sharing.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <PillButton
              ref={downloadRef}
              tone="primary"
              aria-disabled={!downloadAvailable || undefined}
              aria-describedby="migration-download-note"
              className="scroll-my-3 aria-disabled:cursor-not-allowed aria-disabled:border-outline-variant aria-disabled:bg-surface-container-highest aria-disabled:text-on-surface-variant aria-disabled:focus:outline-2 aria-disabled:focus:outline-offset-3 aria-disabled:focus:outline-primary aria-disabled:focus:outline-solid"
              onClick={download}
            >
              Download application inventory
            </PillButton>
            <PillButton
              tone="quiet"
              onClick={() => {
                steps.current?.focus()
                steps.current?.scrollIntoView({ block: 'start' })
              }}
            >
              Recovery steps
            </PillButton>
          </div>
          <p role="status" className="text-body-small text-on-surface-variant">
            {downloadMessage}
          </p>
          {inventory &&
            (inventory.apps.length ? (
              <div ref={actions}>
                <RecoveryInventory
                  apps={inventory.apps}
                  registry={confirmed ? registry : undefined}
                />
              </div>
            ) : inventory.omitted ? (
              <p className="text-body-small">
                No portable application entries could be prepared from the registry.
              </p>
            ) : (
              <EmptyState
                title={
                  confirmed
                    ? 'No installed optional applications'
                    : 'No applications in last known inventory'
                }
                message="A list of applications is not a record of your files or backups."
              />
            ))}
        </div>
      </SettingsSection>
      <RecoverySteps steps={steps} storeAvailable={storeAvailable} />
    </div>
  )
}
