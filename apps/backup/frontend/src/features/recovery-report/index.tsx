import { Button, Icon, StatusChip } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { matches, type Point, prepare, type Report, serialize } from './report'

function Picker({ label, onPick }: { label: string; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        hidden
        type="file"
        accept=".json,application/json"
        ref={input}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onPick(file)
        }}
      />
      <Button tone="neutral" onClick={() => input.current?.click()}>
        {label}
      </Button>
    </>
  )
}

export function RecoveryReport(point: Point) {
  const sequence = useRef({ value: 0 })
  const details = useRef<HTMLDetailsElement>(null)
  useLayoutEffect(() => {
    const node = details.current
    const token = sequence.current
    return () => {
      token.value++
      if (node?.matches(':focus-within')) node.closest('section')?.focus()
    }
  }, [])
  const [report, setReport] = useState<Report>()
  const [status, setStatus] = useState('')
  async function check(file: File, expected?: Report) {
    const id = ++sequence.current.value
    if (!expected) setReport(undefined)
    setStatus('Checking locally…')
    try {
      if (expected) {
        const same = await matches(file, expected)
        if (sequence.current.value === id)
          setStatus(
            same
              ? 'Match · Same inventory and restore point. Origin not verified.'
              : 'No match · Check the report version, inventory and restore point.',
          )
      } else {
        const next = await prepare(file, point)
        if (sequence.current.value === id) {
          setReport(next)
          setStatus('File origin not verified.')
        }
      }
    } catch {
      if (sequence.current.value === id)
        setStatus(
          expected
            ? 'Cannot check report. Choose a v1 report up to 2 KiB.'
            : 'Cannot read inventory. Choose the original Settings JSON up to 128 KiB.',
        )
    }
  }
  function save() {
    if (!report) return
    let url: string | undefined
    try {
      url = URL.createObjectURL(new Blob([serialize(report)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'usecloud-recovery-v1.json'
      a.click()
      setStatus('Download requested. Keep the inventory separately and check both here later.')
    } catch {
      setStatus('Report download unavailable.')
    } finally {
      if (url) URL.revokeObjectURL(url)
    }
  }
  return (
    <details ref={details} className="min-w-0 text-body-small">
      <summary className="cursor-pointer py-3 text-label-large font-semibold">
        Check app inventory
      </summary>
      <div className="grid min-w-0 gap-3 pt-2">
        <p>Settings → Apps JSON · Local only. No files, settings or passwords in the report.</p>
        {!globalThis.crypto?.subtle ? (
          <p role="status">Open Backup over HTTPS to check files locally.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Picker label="Choose inventory" onPick={(file) => void check(file)} />
              {report && (
                <Picker label="Check saved report" onPick={(file) => void check(file, report)} />
              )}
            </div>
            <p role="status" className="text-on-surface-variant empty:hidden">
              {status}
            </p>
            {report && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="flex items-center gap-2 text-title-medium">
                    <Icon name="storage" className="size-5" />
                    {report.entries} listed apps
                  </strong>
                  <StatusChip
                    tone={report.metadata === 'listed-fields-present' ? 'neutral' : 'warning'}
                  >
                    {report.entries === 0
                      ? 'Empty file'
                      : report.metadata === 'incomplete'
                        ? 'Missing fields'
                        : 'Listed fields present'}
                  </StatusChip>
                </div>
                <dl className="grid gap-2 rounded-shape-medium bg-surface p-2">
                  <div>
                    <dt className="font-semibold">Inventory · Total unknown</dt>
                    <dd>
                      {report.atLimit ? '256-entry limit reached. ' : ''}Missing names:{' '}
                      {report.missingNames} · Versions missing: {report.missingVersions}. Compare in
                      Store.
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">App data &amp; NAS settings · Unverified</dt>
                    <dd>Keep separate app and platform exports.</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Restore point · Listed only</dt>
                    <dd>{new Date(report.savedAt).toLocaleString()}</dd>
                    <dd>Check the off-device copy and password on another computer.</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  <Button tone="primary" onClick={save}>
                    Save metadata report
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </details>
  )
}
