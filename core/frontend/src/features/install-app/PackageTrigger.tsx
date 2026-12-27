import type { PackageMetadata } from '@usecloud/manifest'
import { useRef } from 'react'

import { PillButton, Spinner } from '@/shared/ui'

import { hasPendingUpdate } from './update-attempt'

export function PackageTrigger({
  candidate,
  installed,
  sameVersion,
  pendingInstall,
  busy,
  inspecting,
  onReview,
  onInspect,
}: {
  candidate?: PackageMetadata
  installed: boolean
  sameVersion: boolean
  pendingInstall: boolean
  busy: boolean
  inspecting: boolean
  onReview: (pkg: PackageMetadata, file: null) => void
  onInspect: (file: File) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  if (
    candidate &&
    sameVersion &&
    !pendingInstall &&
    !hasPendingUpdate(candidate.manifest.metadata.id)
  )
    return null
  return (
    <>
      {!candidate && (
        <input
          ref={input}
          type="file"
          accept=".usecloud"
          aria-label="Select application package"
          className="sr-only top-0 left-0"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) onInspect(file)
            event.target.value = ''
          }}
        />
      )}
      <PillButton
        tone={candidate && !sameVersion ? 'primary' : 'neutral'}
        shape={candidate ? 'pill' : 'control'}
        disabled={busy || inspecting}
        onClick={() => (candidate ? onReview(candidate, null) : input.current?.click())}
      >
        {inspecting && <Spinner />}
        {inspecting
          ? 'Verifying…'
          : !candidate
            ? 'Install from .usecloud file'
            : pendingInstall
              ? 'Check installation'
              : sameVersion
                ? 'Check update outcome'
                : installed
                  ? 'Update'
                  : 'Install'}
      </PillButton>
    </>
  )
}

export function restorePackageFocus(root: HTMLDivElement | null, success: boolean, event: Event) {
  const trigger = root?.querySelector('button')
  const target = success
    ? (root?.parentElement?.querySelector('a') ??
      root?.closest('section')?.querySelector<HTMLButtonElement>('[data-catalog-details]') ??
      trigger)
    : trigger
  if (target) {
    event.preventDefault()
    target.focus()
  }
}
