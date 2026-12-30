import { useLayoutEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { InstalledApplications } from '@/features/manage-apps'
import { buttonClassName, ExpressiveSurface, Icon } from '@/shared/ui'

import { MigrationSettings } from './MigrationSettings'
import { RuntimeReview } from './RuntimeReview'
import styles from './Settings.module.css'

export function AppsSettings({ adminId }: { adminId?: string }) {
  const [params] = useSearchParams()
  const migration = params.get('view') === 'migration'
  const review = params.get('view') === 'runtime'
  const view = review ? 'runtime' : migration ? 'migration' : 'apps'
  const previous = useRef(view)
  const runtimeEntry = useRef<HTMLAnchorElement>(null)
  const entry = useRef<HTMLAnchorElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const back = useRef<HTMLAnchorElement>(null)

  useLayoutEffect(() => {
    if (previous.current === view) return
    const target = previous.current === 'runtime' ? runtimeEntry : entry
    previous.current = view
    if (view !== 'apps') {
      heading.current?.focus({ preventScroll: true })
      back.current?.scrollIntoView({ block: 'start' })
    } else {
      target.current?.focus()
      target.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [view])
  if (review)
    return (
      <div className="min-w-0 space-y-3">
        <Link ref={back} to="?section=apps" className={buttonClassName({ tone: 'quiet' })}>
          <Icon name="arrowBack" className="size-5" />
          Back to Apps
        </Link>
        <h2 ref={heading} tabIndex={-1} className="text-title-large font-semibold">
          App status
        </h2>
        {adminId ? (
          <RuntimeReview key={adminId} />
        ) : (
          <p role="status">Administrator session required.</p>
        )}
      </div>
    )

  if (migration) return <MigrationSettings headingRef={heading} backRef={back} />
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className={styles.heading}>
          Apps
        </h2>
        {adminId && (
          <Link
            ref={runtimeEntry}
            to="?section=apps&view=runtime"
            className={buttonClassName({ tone: 'neutral' })}
          >
            <Icon name="dns" className="size-5" />
            App status
          </Link>
        )}
      </div>
      <ExpressiveSurface
        shape="callout"
        tone="secondary"
        className="flex flex-wrap items-center justify-between gap-3 p-4"
      >
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-title-medium font-semibold">Moving to a new server?</h3>
          <p className="text-body-small">
            Review your installed applications and plan what needs a separate backup.
          </p>
        </div>
        <Link
          ref={entry}
          to="?section=apps&view=migration"
          className={buttonClassName({ tone: 'neutral' })}
        >
          Prepare migration checklist
        </Link>
      </ExpressiveSurface>
      <InstalledApplications adminId={adminId} fallback={heading} />
    </div>
  )
}
