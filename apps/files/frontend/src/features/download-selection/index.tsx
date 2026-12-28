import { PillButton } from '@usecloud/ui'
import { useRef, useState } from 'react'

import type { FolderRequest } from './folder'
import { ZipDialog } from './ZipDialog'
export type { FolderArchiveAdapter } from './folder'
export { DownloadSelection } from './ZipDialog'

export function useFolderDownload(
  portal: HTMLElement,
  folder: FolderRequest | undefined,
  scope: string,
) {
  const [opened, setOpened] = useState<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const valid =
    folder?.path && !folder.path.split('/').some((part) => !part || part === '.' || part === '..')
  const identity = valid
    ? JSON.stringify([scope, folder.path, folder.adapter.supportsHidden])
    : null
  if (opened !== null && identity !== opened) setOpened(null)
  const dialog =
    folder && identity && opened === identity ? (
      <ZipDialog
        key={identity}
        portal={portal}
        selected={[]}
        disabled={false}
        showSelectionHint={false}
        folder={folder}
        dismiss={() => setOpened(null)}
        restore={() => trigger.current?.focus()}
      />
    ) : null
  return {
    dialog,
    action: identity ? (
      <PillButton
        ref={trigger}
        tone="quiet"
        aria-haspopup="dialog"
        onClick={() => setOpened(identity)}
      >
        Download folder
      </PillButton>
    ) : null,
  }
}
export { folderArchive } from './folder-archive'
