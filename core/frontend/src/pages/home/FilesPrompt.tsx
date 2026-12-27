import type { RefObject } from 'react'
import { Link } from 'react-router-dom'

import type { useApplicationRegistry } from '@/entities/application'
import { buttonClassName, ExpressiveSurface } from '@/shared/ui'
import { QueryRetry } from '@/widgets/desktop'

export function FilesPrompt({
  registry,
  confirmed,
  installed,
  retryFocus,
  insideSetup = false,
}: {
  registry: ReturnType<typeof useApplicationRegistry>
  confirmed: boolean
  installed: boolean
  retryFocus: RefObject<HTMLButtonElement | null>
  insideSetup?: boolean
}) {
  const focus = {
    onFocusCapture: (event: React.FocusEvent) => {
      retryFocus.current = event.target instanceof HTMLButtonElement ? event.target : null
    },
    onBlurCapture: () => {
      retryFocus.current = null
    },
  }
  const failed = registry.isError || registry.isPaused
  const status = !confirmed
    ? failed
      ? 'Files status could not be confirmed.'
      : 'Checking Files status…'
    : installed
      ? 'Files is installed but unavailable.'
      : 'Files is not installed.'
  const retry = (
    <QueryRetry
      label="Retry Files status"
      failed={registry.isError || (confirmed && installed)}
      fetching={registry.fetchStatus !== 'idle'}
      retry={() => void registry.refetch()}
    />
  )
  if (insideSetup) {
    if (confirmed && !installed) return null
    return (
      <div
        {...focus}
        className="flex flex-wrap items-center justify-between gap-1 px-1 text-body-small"
      >
        <p role="status">{status}</p>
        {retry}
      </div>
    )
  }
  return (
    <ExpressiveSurface
      {...focus}
      shape="callout"
      tone="neutral"
      className="col-span-full space-y-2"
    >
      <h3>Files</h3>
      <p role="status">{status}</p>
      {confirmed && !installed && (
        <Link to="/store" className={buttonClassName({ tone: 'quiet' })}>
          Find Files in Store
        </Link>
      )}
      {retry}
    </ExpressiveSurface>
  )
}
