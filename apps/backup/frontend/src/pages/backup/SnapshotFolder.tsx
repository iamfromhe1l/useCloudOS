import { usePermission } from '@usecloud/app-sdk/react'
import { Button } from '@usecloud/ui'
import { Fragment, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'

import type { PageIdentity } from './comparePage'
import { archiveName, FolderError, readFolder } from './subtree'

export function SnapshotFolder({
  identity,
  folder,
  busy,
  up,
  preview,
}: {
  identity?: PageIdentity
  folder: string
  busy: boolean
  up: () => void
  preview?: (identity: PageIdentity) => ReactNode
}) {
  const read = usePermission('storage.shared.read')
  const run = usePermission('background.run')
  return (
    <>
      <nav aria-label="Snapshot path" className="flex flex-wrap items-center gap-2">
        <Button onClick={up} disabled={busy}>
          Up one folder
        </Button>
        <span
          aria-current="location"
          className="min-w-0 wrap-anywhere whitespace-pre-wrap"
          title={folder}
        >
          <bdi>{folder}</bdi>
        </span>
      </nav>
      {preview && identity && identity.folder === folder && folder && read && run && !busy ? (
        <Fragment key={`preview:${JSON.stringify(identity)}`}>{preview(identity)}</Fragment>
      ) : null}
      {identity && read && run ? (
        <FolderDownload key={JSON.stringify(identity)} identity={identity} />
      ) : null}
    </>
  )
}

export function FolderDownload({
  identity,
  onInvalid,
  label = 'Download this folder',
}: {
  identity: PageIdentity
  onInvalid?: (reason: string) => void
  label?: string
}) {
  const description = useId()
  const active = useRef<AbortController | null>(null)
  const [message, setMessage] = useState<string | null>('')
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  async function toggle() {
    if (active.current) {
      active.current.abort()
      active.current = null
      setMessage('Download cancelled.')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setMessage(null)
    const timer = window.setTimeout(() => {
      if (active.current !== controller) return
      controller.abort()
      active.current = null
      setMessage('Folder download timed out.')
    }, 30000)
    try {
      const blob = await readFolder(identity, controller.signal)
      if (active.current !== controller) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = archiveName
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      link.click()
      setMessage('Sent to browser.')
    } catch (error) {
      if (active.current !== controller) return
      if (
        onInvalid &&
        error instanceof FolderError &&
        [401, 403, 404, 409].includes(error.status ?? 0)
      ) {
        onInvalid(error.message)
        return
      }
      setMessage(error instanceof FolderError ? error.message : 'Folder download interrupted.')
    } finally {
      window.clearTimeout(timer)
      if (active.current === controller) active.current = null
    }
  }
  return (
    <div className="grid min-w-0 gap-2 text-body-small wrap-anywhere">
      <Button
        className="w-fit max-w-full whitespace-normal @max-[10rem]:px-1"
        aria-describedby={description}
        onClick={toggle}
      >
        {message === null ? 'Cancel' : label}
      </Button>
      <p id={description} className="text-on-surface-variant">
        TAR includes empty folders and parent paths. Up to 256 entries, 8 MiB of files and 64 KiB of
        paths.
      </p>
      <span role="status" className="empty:hidden">
        {message ?? 'Preparing TAR…'}
      </span>
    </div>
  )
}
