import { type RefObject, useCallback } from 'react'
import { Link } from 'react-router-dom'

import { Icon, SettingsSection } from '@/shared/ui'

const checklist = [
  [
    'folder',
    'Protect your files',
    'In Backup, check which Shared folders the plan covers. Keep a full repository copy off this NAS and test a restore.',
  ],
  [
    'apps',
    'Protect application data',
    'Check each app’s export and restore steps, even without a declaration. Reinstalling cannot recover accounts.',
  ],
  [
    'settings',
    'Protect the cloud setup',
    'Arrange separate protection for the platform registry and configuration. Keep recovery secrets separate.',
  ],
  [
    'cloud',
    'Verify the new server',
    'Check compatible packages, files and accounts before retiring this server.',
  ],
] as const

export function RecoverySteps({
  steps,
  storeAvailable,
}: {
  steps: RefObject<HTMLHeadingElement | null>
  storeAvailable: boolean
}) {
  const store = useCallback(
    (link: HTMLAnchorElement | null) => () => {
      if (link && document.activeElement === link) steps.current?.focus()
    },
    [steps],
  )
  return (
    <SettingsSection
      title="Before you move"
      description="Verify each area separately. This inventory cannot confirm a restore."
    >
      <ol className="divide-y divide-outline-variant">
        {checklist.map(([icon, title, description]) => (
          <li
            key={title}
            className="flex min-w-0 flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0"
          >
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-shape-pill bg-secondary-container text-label-large text-on-secondary-container"
            >
              <Icon name={icon} className="size-5" />
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <h4
                ref={icon === 'folder' ? steps : undefined}
                tabIndex={icon === 'folder' ? -1 : undefined}
                className="scroll-mt-4 text-title-small font-semibold"
              >
                {title}
              </h4>
              <p className="mt-1 text-body-small text-on-surface-variant">{description}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-body-small text-on-surface-variant">
        On the new server, open Store options → Review application inventory and choose this file.
        Obtain compatible installers separately.
      </p>
      {storeAvailable && (
        <Link
          ref={store}
          className="inline-flex min-h-11 items-center text-label-large text-primary underline"
          to="/store"
        >
          Open Store on this server
        </Link>
      )}
    </SettingsSection>
  )
}
