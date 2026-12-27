import { PillButton } from '@usecloud/ui'
import { useRef, useState } from 'react'

import type { FileEntry } from '@/entities/file-entry'
import { CopySelection } from '@/features/copy-selection'
import { DownloadSelection } from '@/features/download-selection'
import { MoveSelection } from '@/features/move-selection'

import { useStickySelection } from './use-sticky-selection'

export function FileSelectionBar({
  inbox,
  portal,
  selected,
  visible,
  writable,
  maxFileBytes,
  visibleCount,
  onSelectAll,
  onClear,
  onExit,
  disabled,
}: {
  inbox?: string
  portal: HTMLElement
  selected: readonly FileEntry[]
  visible: readonly FileEntry[]
  writable: boolean
  maxFileBytes: number
  visibleCount: number
  onSelectAll: () => void
  onClear: () => void
  onExit: () => void
  disabled: boolean
}) {
  const section = useRef<HTMLElement>(null)
  useStickySelection(section)
  const [feedback, setFeedback] = useState<{ key: string; message: string }>()
  const writeId = useRef(0)
  const selectedPaths = selected.map(({ path }) => path)
  const selectionKey = JSON.stringify(selectedPaths)
  const status = feedback?.key === selectionKey ? feedback.message : ''

  const count = selectedPaths.length
  const clipboardAvailable =
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard !== 'undefined' &&
    typeof navigator.clipboard.writeText === 'function'
  const canCopy = !disabled && clipboardAvailable && count > 0

  async function copyPaths() {
    if (!canCopy) return
    const id = ++writeId.current
    const report = (message: string) => setFeedback({ key: selectionKey, message })
    report('Copying paths…')
    try {
      await navigator.clipboard.writeText(selectedPaths.join('\n'))
      if (writeId.current !== id) return
      report(`Copied ${count} ${count === 1 ? 'path' : 'paths'} to the clipboard.`)
    } catch {
      if (writeId.current !== id) return
      report('Copy failed. Your browser blocked clipboard access.')
    }
  }

  return (
    <section
      ref={section}
      aria-label="File selection"
      className="files-selection-bar flex min-w-0 shrink-0 flex-wrap items-center gap-2 border-b border-outline-variant bg-surface-container px-3 py-2"
    >
      <p
        role="status"
        className="min-w-0 basis-full text-body-small text-on-surface-variant sm:basis-auto"
      >
        {count} {count === 1 ? 'item' : 'items'} selected
        {status ? ` · ${status}` : !clipboardAvailable ? ' · Clipboard unavailable' : ''}
      </p>
      <div className="flex min-w-0 basis-full flex-wrap items-center gap-2 sm:flex-1 sm:basis-auto sm:justify-end">
        <PillButton
          className="max-w-full wrap-anywhere whitespace-normal"
          tone="quiet"
          disabled={disabled || count === visibleCount || visibleCount === 0}
          onClick={onSelectAll}
          aria-label={`Select all ${visibleCount} visible items`}
        >
          Select all visible
        </PillButton>
        <PillButton
          className="max-w-full wrap-anywhere whitespace-normal"
          tone="quiet"
          disabled={disabled || count === 0}
          onClick={onClear}
          aria-label="Clear selection"
        >
          Clear
        </PillButton>
        <PillButton
          className="max-w-full wrap-anywhere whitespace-normal"
          disabled={!canCopy}
          onClick={() => void copyPaths()}
          aria-label={`Copy ${count} selected ${count === 1 ? 'path' : 'paths'} to clipboard`}
        >
          Copy paths
        </PillButton>
        <DownloadSelection
          portal={portal}
          selected={selected}
          disabled={disabled}
          showSelectionHint={!writable}
        />
        <MoveSelection
          inbox={inbox}
          portal={portal}
          selected={selected}
          writable={writable}
          disabled={disabled}
          onFinish={onExit}
        />
        <CopySelection
          writable={writable}
          onExit={onExit}
          portal={portal}
          selected={selected}
          visible={visible}
          disabled={disabled}
          maxFileBytes={maxFileBytes}
        />
        <PillButton
          className="max-w-full wrap-anywhere whitespace-normal"
          tone="quiet"
          onClick={onExit}
          aria-label="Done and clear selection"
        >
          Done
        </PillButton>
      </div>
    </section>
  )
}
