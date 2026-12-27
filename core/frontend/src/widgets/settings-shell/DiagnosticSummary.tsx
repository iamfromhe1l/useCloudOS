import { useState } from 'react'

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
      <pre className="my-3 text-body-small [overflow-wrap:anywhere] whitespace-pre-wrap">
        {text}
      </pre>
      <CopySummary key={text} text={text} />
    </details>
  )
}

function CopySummary({ text }: { text: string }) {
  const [feedback, setFeedback] = useState('')
  const available = typeof navigator.clipboard?.writeText === 'function'
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setFeedback('Summary copied.')
    } catch {
      setFeedback('Copy blocked. Select the summary above to copy it manually.')
    }
  }
  return (
    <>
      <PillButton disabled={!available} onClick={() => void copy()}>
        Copy diagnostic summary
      </PillButton>
      <p role="status" className="text-body-small">
        {available
          ? feedback
          : 'Clipboard unavailable. Select the summary above to copy it manually.'}
      </p>
    </>
  )
}
