import { Dialog } from '@usecloud/ui/overlays'

import { type FileEntry, formatBytes } from '@/entities/file-entry'

import { selectionZipPlan } from './prepare-selection'
export function SelectionSummary({ files }: { files: readonly FileEntry[] }) {
  return (
    <>
      {' '}
      <Dialog.Description className="text-body-medium text-on-surface-variant">
        {files.length} {files.length === 1 ? 'file' : 'files'} ·{' '}
        {formatBytes(selectionZipPlan(files).total)}. Originals stay unchanged.
      </Dialog.Description>
      <ul
        aria-label="Files in archive"
        className="divide-y divide-outline-variant rounded-shape-medium bg-surface-container px-3"
      >
        {files.map(({ path, name, size }) => (
          <li
            key={path}
            className="flex flex-wrap justify-between gap-x-2 py-2 text-body-small wrap-anywhere"
          >
            <bdi>{name}</bdi>
            <span className="text-on-surface-variant">{formatBytes(size)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
