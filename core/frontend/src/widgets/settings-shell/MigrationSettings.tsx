import { type Ref, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { useApplicationRegistry } from '@/entities/application'
import { MAX_MIGRATION_INVENTORY_APPS } from '@/shared/lib'
import { EmptyState, LoadingState, PillButton, SettingsSection, StatusChip } from '@/shared/ui'

import { inventoryText, migrationInventory } from './migrationInventory'

const checklist = [
  [
    'Save the inventory',
    'Keep a reference of which applications to reinstall. Obtain compatible packages separately; the list contains no installers.',
  ],
  [
    'Protect your files',
    'Make a separate backup of your documents, photos and other shared files. Check that you can read a restored copy.',
  ],
  [
    'Protect application data',
    'Review each app’s own backup and recovery options. Reinstalling a package does not restore its data, accounts or settings.',
  ],
  [
    'Protect the cloud setup',
    'Arrange a separate supported backup of platform data and configuration. Keep recovery material private and separate.',
  ],
  [
    'Verify the new server',
    'Confirm that your files and apps work on the new server before retiring the old one. This screen performs no migration.',
  ],
] as const

export function MigrationSettings({
  headingRef,
  backRef,
}: {
  headingRef?: Ref<HTMLHeadingElement>
  backRef?: Ref<HTMLAnchorElement>
}) {
  // Observe existing Shell registry reads. This view performs no fetch of its own.
  const query = useApplicationRegistry({ observeOnly: true })
  const registry = Array.isArray(query.data?.applications) ? query.data.applications : undefined
  const inventory = registry ? migrationInventory(registry) : undefined
  const confirmed = query.isSuccess && query.fetchStatus === 'idle' && inventory !== undefined
  const downloadAvailable = confirmed && Boolean(inventory?.apps.length)
  const [downloadMessage, setDownloadMessage] = useState('')
  const downloadRef = useRef<HTMLButtonElement>(null)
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
          Prepare a reference before moving your home cloud. This is a checklist, not a backup or a
          migration tool.
        </p>
      </header>
      <SettingsSection
        title="Installed application inventory"
        description="Based on the latest successful application registry read. Built-in shell sections are not separate applications."
      >
        <div className="space-y-3">
          {!confirmed && (
            <div role="status" className="space-y-2 text-body-small">
              {inventory ? (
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
              This export is partial. Some application entries or metadata could not be included.
              {inventory.limitOmitted &&
                ' Export limit: ' +
                  MAX_MIGRATION_INVENTORY_APPS +
                  ' applications. Omitted at the limit: ' +
                  inventory.limitOmitted +
                  '.'}
            </p>
          )}
          <p id="migration-download-note" className="text-body-small text-on-surface-variant">
            The JSON contains only the app names, IDs and versions shown here. Back up files and
            settings separately. App names and IDs may be sensitive. Review the file before sharing.
          </p>
          <p className="text-body-small text-on-surface-variant">
            On the new server, open Store options → Review application inventory and choose this
            file. Check compatibility before selecting a package.
          </p>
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
          <p role="status" className="text-body-small text-on-surface-variant">
            {downloadMessage}
          </p>
          {inventory &&
            (inventory.apps.length ? (
              <ul
                aria-label="Installed applications for migration"
                className="divide-y divide-outline-variant"
              >
                {inventory.apps.map((app) => (
                  <li key={app.id} className="min-w-0 space-y-1 py-3 [overflow-wrap:anywhere]">
                    <p className="text-title-small font-semibold">
                      {app.name ?? 'Display name not included'}
                    </p>
                    <p className="text-body-small text-on-surface-variant">App ID: {app.id}</p>
                    <p className="text-body-small text-on-surface-variant">
                      Version: {app.version ?? 'Not included'}
                    </p>
                  </li>
                ))}
              </ul>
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
      <SettingsSection
        title="Before you move"
        description="Work through these steps separately. No step is checked automatically."
      >
        <ol className="divide-y divide-outline-variant">
          {checklist.map(([title, description], index) => (
            <li key={title} className="flex min-w-0 items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-shape-pill bg-secondary-container text-label-large text-on-secondary-container"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <h4 className="text-title-small font-semibold">{title}</h4>
                <p className="mt-1 text-body-small text-on-surface-variant">{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </SettingsSection>
    </div>
  )
}
