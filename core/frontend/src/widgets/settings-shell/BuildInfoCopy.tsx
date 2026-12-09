import { type Ref, useState } from 'react'

import type { CoreBuildVersion } from '@/entities/system'
import { PillButton } from '@/shared/ui'

export function buildInfoText(build: CoreBuildVersion) {
  return [
    `Version: ${build.version}`,
    `Commit: ${build.commit ?? 'Not recorded'}`,
    `Build time (UTC): ${build.buildTime ?? 'Not recorded'}`,
  ].join('\n')
}

export function BuildInfoCopy({
  build,
  buttonRef,
}: {
  build: CoreBuildVersion
  buttonRef?: Ref<HTMLButtonElement>
}) {
  const [feedback, setFeedback] = useState<string>()
  const clipboardAvailable =
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard !== 'undefined' &&
    typeof navigator.clipboard.writeText === 'function'

  async function copyBuildInfo() {
    if (!clipboardAvailable) return
    try {
      await navigator.clipboard.writeText(buildInfoText(build))
      setFeedback('Copied build info to the clipboard.')
    } catch {
      setFeedback('Copy failed. Your browser blocked clipboard access.')
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <PillButton
        ref={buttonRef}
        disabled={!clipboardAvailable}
        onClick={() => void copyBuildInfo()}
      >
        Copy build info
      </PillButton>
      <p
        role="status"
        className="min-w-0 text-body-small [overflow-wrap:anywhere] text-on-surface-variant"
      >
        {feedback ?? (clipboardAvailable ? '' : 'Clipboard unavailable')}
      </p>
    </div>
  )
}
