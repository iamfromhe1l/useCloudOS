import { useLayoutEffect, useRef, useState } from 'react'

import type { CoreBuildVersion } from '@/entities/system'
import { PillButton } from '@/shared/ui'

import { buildInfoText } from './BuildInfoCopy'

// The response parser allows arbitrary version text. Do not export custom
// labels, build metadata, messages or step descriptions in a support report.
export function publicVersion(version: string) {
  return /^(dev|v?\d+\.\d+\.\d+(?:-(?:dev|alpha|beta|rc)(?:\.\d+)?)?)$/.test(version)
    ? version
    : 'Custom label omitted'
}

export function buildReading(query: {
  data?: CoreBuildVersion
  isError: boolean
  fetchStatus: string
}) {
  if (query.fetchStatus !== 'idle' || query.isError || !query.data) {
    const reason =
      query.fetchStatus === 'paused'
        ? 'paused'
        : query.fetchStatus === 'fetching'
          ? 'checking'
          : query.isError
            ? 'read failed'
            : 'unknown'
    return 'Core build: ' + reason + (query.data ? ' (cached values omitted)' : '')
  }
  return (
    'Core build at last successful read\n' +
    buildInfoText({ ...query.data, version: publicVersion(query.data.version) })
  )
}

export function DiagnosticSummary({ text }: { text: string }) {
  return (
    <details className="rounded-shape-panel bg-surface-container-high p-3">
      <summary className="min-h-11 cursor-pointer content-center text-title-medium focus-visible:outline-2 focus-visible:outline-focus-ring">
        Core diagnostic summary
      </summary>
      <p className="text-body-small">Review before sharing. Copying sends nothing to support.</p>
      <pre className="my-3 rounded-shape-medium bg-surface-container p-3 font-mono text-body-small [overflow-wrap:anywhere] whitespace-pre-wrap">
        {text}
      </pre>
      <CopySummary text={text} />
    </details>
  )
}

function CopySummary({ text }: { text: string }) {
  const [feedback, setFeedback] = useState<{ text: string; message: string }>()
  const button = useRef<HTMLButtonElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const attempt = useRef(0)
  // Invalidate pending clipboard completions without replacing the focused button.
  useLayoutEffect(() => {
    attempt.current++
    setFeedback(undefined)
  }, [text])
  useLayoutEffect(() => {
    if (button.current === document.activeElement)
      result.current?.scrollIntoView({ block: 'nearest' })
  }, [text, feedback])
  const available = typeof navigator.clipboard?.writeText === 'function'
  async function copy() {
    const id = ++attempt.current
    try {
      await navigator.clipboard.writeText(text)
      if (attempt.current === id) setFeedback({ text, message: 'Summary copied.' })
    } catch {
      if (attempt.current === id)
        setFeedback({
          text,
          message: 'Copy blocked. Select the summary above to copy it manually.',
        })
    }
  }
  return (
    <div ref={result} className="space-y-1">
      <PillButton ref={button} disabled={!available} onClick={() => void copy()}>
        Copy diagnostic summary
      </PillButton>
      <p role="status" className="text-body-small">
        {available
          ? feedback?.text === text
            ? feedback.message
            : null
          : 'Clipboard unavailable. Select the summary above to copy it manually.'}
      </p>
    </div>
  )
}
