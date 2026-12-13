import { useLayoutEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { InstalledApplications } from '@/features/manage-apps'
import { SettingsSection } from '@/shared/ui'

import { MigrationSettings } from './MigrationSettings'
import styles from './Settings.module.css'

export function AppsSettings() {
  const [params] = useSearchParams()
  const migration = params.get('view') === 'migration'
  const previous = useRef(migration)
  const entry = useRef<HTMLAnchorElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const back = useRef<HTMLAnchorElement>(null)

  useLayoutEffect(() => {
    if (previous.current === migration) return
    previous.current = migration
    if (migration) {
      heading.current?.focus({ preventScroll: true })
      back.current?.scrollIntoView({ block: 'start' })
    } else {
      entry.current?.focus()
      entry.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [migration])

  if (migration) return <MigrationSettings headingRef={heading} backRef={back} />
  return (
    <div className="min-w-0 space-y-3">
      <h2 className={styles.heading}>Apps</h2>
      <SettingsSection title="Moving to a new server?">
        <p className="text-body-small text-on-surface-variant">
          Review your installed applications and plan what needs a separate backup.
        </p>
        <Link
          ref={entry}
          to="?section=apps&view=migration"
          className="mt-2 inline-flex min-h-11 items-center text-label-large font-semibold text-primary underline"
        >
          Prepare migration checklist
        </Link>
      </SettingsSection>
      <InstalledApplications />
    </div>
  )
}
