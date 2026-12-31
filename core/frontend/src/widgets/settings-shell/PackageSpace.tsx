import { useId, useLayoutEffect, useRef, useState } from 'react'

import { measurePackages } from '@/entities/storage'
import { ApiError } from '@/shared/api'
import { formatBytes } from '@/shared/lib'
import { PillButton, StatusChip, TonalSurface } from '@/shared/ui'

type Report = Awaited<ReturnType<typeof measurePackages>>

function PackageVersion({ id, version }: { id: string; version: string | null }) {
  if (version === null || version.length <= 32) {
    return (
      <p className="text-body-small text-on-surface-variant">
        {version === null ? 'Version too long to display' : 'v' + version}
      </p>
    )
  }
  const preview = 'v' + version.slice(0, 6) + '…'
  return (
    <details className="text-body-small text-on-surface-variant">
      <summary
        aria-label={preview + ' · Full version for ' + id}
        className="min-h-11 cursor-pointer rounded-shape-control py-3 font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        {preview}
      </summary>
      <p>v{version}</p>
    </details>
  )
}

export function PackageSpace({ owner }: { owner: string }) {
  const task = useRef<AbortController | null>(null)
  const [report, setReport] = useState<Report>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [all, setAll] = useState(false)
  const listId = useId()
  function clear() {
    task.current?.abort()
    task.current = null
    setBusy(false)
    setReport(undefined)
    setAll(false)
  }
  useLayoutEffect(() => {
    function hide() {
      if (document.hidden) {
        clear()
        setMessage('')
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      task.current?.abort()
      task.current = null
    }
  }, [])
  async function measure() {
    if (task.current) {
      clear()
      setMessage('Measurement cancelled.')
      return
    }
    clear()
    const controller = new AbortController()
    task.current = controller
    setBusy(true)
    setMessage('Reading package sizes…')
    const timeout = setTimeout(() => {
      if (task.current === controller) {
        clear()
        setMessage('Measurement timed out.')
      }
    }, 7000)
    try {
      const result = await measurePackages(owner, controller.signal)
      if (task.current !== controller) return
      setReport(result)
      setMessage(
        result.rows.length
          ? 'Measured ' +
              result.known +
              ' of ' +
              result.rows.length +
              ' · ' +
              new Date().toLocaleTimeString()
          : 'No installed app packages.',
      )
    } catch (error) {
      if (task.current !== controller) return
      const status = error instanceof ApiError ? error.status : 0
      setMessage(
        status === 401 || status === 403
          ? 'Administrator access required.'
          : status === 409
            ? 'Apps changed. Measure again.'
            : status === 429
              ? 'Another measurement is running.'
              : 'Package sizes unavailable.',
      )
    } finally {
      clearTimeout(timeout)
      if (task.current === controller) {
        task.current = null
        setBusy(false)
      }
    }
  }
  return (
    <TonalSurface
      role="region"
      aria-label="Installed packages"
      className="@container min-w-0 space-y-3 [overflow-wrap:anywhere] max-[220px]:px-1!"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-large font-semibold">Installed packages</h3>
        <PillButton tone="primary" onClick={() => void measure()}>
          {busy ? 'Cancel' : 'Measure sizes'}
        </PillButton>
      </div>
      <p className="text-body-small text-on-surface-variant">
        Logical file sizes for current versions only. Excludes app data, images and older releases.
        Disk use may differ.
      </p>
      <div role="status" className="text-body-small">
        {message}
      </div>
      {report && report.rows.length > 0 && (
        <>
          {report.total === null ? (
            <StatusChip tone="warning">Partial · no total</StatusChip>
          ) : (
            <p className="text-title-medium">
              Unpacked ·{' '}
              <strong className="text-primary tabular-nums">{formatBytes(report.total)}</strong>
            </p>
          )}
          {report.rows.length > 5 && (
            <div>
              <PillButton
                tone="neutral"
                aria-controls={listId}
                aria-expanded={all}
                onClick={() => setAll((expanded) => !expanded)}
              >
                {all ? 'Show fewer' : 'Show all ' + report.rows.length}
              </PillButton>
            </div>
          )}
          <ul id={listId} className="space-y-1">
            {report.rows.slice(0, all ? undefined : 5).map((row) => (
              <li
                key={row.id}
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-shape-panel-inner bg-surface-container-high p-3 @max-[14rem]:px-2"
              >
                <div className="min-w-0">
                  <bdi className="text-title-medium font-semibold">{row.id}</bdi>
                  <PackageVersion id={row.id} version={row.version} />
                </div>
                <div className="min-w-0 text-body-small tabular-nums">
                  <p className="font-semibold">
                    Unpacked ·{' '}
                    {row.expandedBytes === null ? 'Unknown' : formatBytes(row.expandedBytes)}
                  </p>
                  <p className="text-on-surface-variant">
                    Archive ·{' '}
                    {row.archiveBytes === undefined ? 'Unknown' : formatBytes(row.archiveBytes)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </TonalSurface>
  )
}
