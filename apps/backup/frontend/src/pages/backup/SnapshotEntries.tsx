import { Button, Icon } from '@usecloud/ui'

import { validCopyPath } from '@/features/restore-copy'
import { planRoute } from '@/shared/api'

export type SnapshotEntry = { name: string; directory: boolean; size: number }
export type SnapshotCopy = {
  source: string
  name: string
  time: string
  revision: string
}
export type PickedFile = { path: string; source: string; size: number }

export function SnapshotEntries({
  planId,
  snapshot,
  entries,
  folder,
  files,
  toggle,
  navigate,
  copy,
  open,
}: {
  planId: string
  snapshot: string
  entries: SnapshotEntry[]
  folder: string
  files: Map<string, number>
  toggle: (path: string, size: number) => void
  navigate: (path: string) => void
  copy: SnapshotCopy | undefined
  open: (trigger: HTMLButtonElement, file: PickedFile) => void
}) {
  return (
    <ul className="divide-y divide-outline-variant">
      {entries.map((entry) => {
        const fullPath = folder ? folder + '/' + entry.name : entry.name
        const source = copy ? copy.source + '/' + fullPath : ''
        const eligible =
          copy &&
          entry.directory === false &&
          Number.isSafeInteger(entry.size) &&
          entry.size >= 0 &&
          entry.size <= 8 * 1024 * 1024 &&
          validCopyPath(source) &&
          !entry.name.includes('/')
        return (
          <li key={entry.name} className="flex min-h-12 flex-wrap items-center gap-3 py-1.5">
            {entry.directory && <Icon name="folder" className="size-5 shrink-0" />}
            {entry.directory ? (
              <button
                type="button"
                className="min-w-0 grow rounded-shape-row py-2 text-left break-all hover:text-primary"
                onClick={() => navigate(fullPath)}
              >
                {entry.name}
              </button>
            ) : (
              <>
                <label className="flex min-h-11 min-w-0 grow basis-24 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-primary"
                    checked={files.has(fullPath)}
                    onChange={() => toggle(fullPath, entry.size)}
                  />
                  <span className="min-w-0 break-all">{entry.name}</span>
                </label>
                {eligible && (
                  <Button
                    tone="neutral"
                    aria-label={'Restore as a copy: ' + entry.name}
                    onClick={(e) =>
                      open(e.currentTarget, { path: fullPath, source, size: entry.size })
                    }
                  >
                    Restore as a copy
                  </Button>
                )}
                <a
                  className="inline-flex min-h-11 max-w-full min-w-0 items-center rounded-shape-row px-2 text-primary underline"
                  aria-label={`Download ${entry.name}`}
                  href={
                    '/api/apps/backup/' + planRoute('restore', planId, { snapshot, file: fullPath })
                  }
                >
                  Download
                </a>
              </>
            )}
          </li>
        )
      })}
    </ul>
  )
}
