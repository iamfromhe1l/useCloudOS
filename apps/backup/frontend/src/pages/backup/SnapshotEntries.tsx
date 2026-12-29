import { Button, Icon } from '@usecloud/ui'

import { validCopyPath } from '@/features/restore-copy'
import { planRoute } from '@/shared/api'

import { SizeComparison, useSnapshotComparison } from './SnapshotComparison'

export type SnapshotEntry = { name: string; directory: boolean; size: number }
export type SnapshotCopy = {
  source: string
  name: string
  time: string
  revision: string
}
export type BrowserProps = {
  planId: string
  snapshot: string
  copy?: SnapshotCopy
  compare?: Pick<SnapshotCopy, 'source' | 'revision'>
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
  comparison,
  busy,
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
  comparison?: BrowserProps['compare'] & { after: string; next?: string }
  busy?: boolean
  open: (trigger: HTMLButtonElement, file: PickedFile) => void
}) {
  const { controls, rows, content } = useSnapshotComparison(
    comparison
      ? {
          identity: {
            plan: planId,
            snapshot,
            folder,
            after: comparison.after,
            source: comparison.source,
            revision: comparison.revision,
          },
          entries,
          next: comparison.next,
        }
      : undefined,
    files,
  )
  return (
    <>
      {' '}
      {controls}
      <ul className="@container grid gap-1">
        {entries.map((entry) => {
          const current = rows?.get(entry.name)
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
            <li
              key={entry.name}
              className="flex min-h-12 flex-wrap items-center gap-2 rounded-shape-row bg-surface-container px-3 py-1.5 first:rounded-t-shape-large last:rounded-b-shape-large has-[:checked]:bg-secondary-container has-[:checked]:text-on-secondary-container @max-[10rem]:px-1.5"
            >
              {entry.directory && <Icon name="folder" className="size-5 shrink-0" />}
              {entry.directory ? (
                <Button
                  tone="quiet"
                  type="button"
                  className="min-w-0 grow basis-24 justify-start px-0 text-left [overflow-wrap:anywhere]"
                  onClick={() => navigate(fullPath)}
                >
                  {entry.name}
                </Button>
              ) : (
                <>
                  <div className="grid min-w-0 grow basis-24">
                    <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 @max-[10rem]:flex-wrap @max-[10rem]:gap-1">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-primary"
                        checked={files.has(fullPath)}
                        onChange={() => toggle(fullPath, entry.size)}
                      />
                      <span className="min-w-0 wrap-anywhere @max-[10rem]:basis-full">
                        {entry.name}
                      </span>
                    </label>
                    {current && <SizeComparison current={current} saved={entry.size} />}
                    {content?.(entry)}
                  </div>
                  {eligible && (
                    <Button
                      disabled={busy}
                      tone="outlined"
                      aria-label={'Restore as a copy: ' + entry.name}
                      onClick={(e) =>
                        open(e.currentTarget, { path: fullPath, source, size: entry.size })
                      }
                    >
                      Restore as a copy
                    </Button>
                  )}
                  <a
                    className="inline-flex min-h-11 max-w-full min-w-0 items-center rounded-shape-row px-2 text-primary underline @max-[10rem]:w-full @max-[10rem]:justify-center @max-[10rem]:px-0"
                    aria-label={`Download ${entry.name}`}
                    href={
                      '/api/apps/backup/' +
                      planRoute('restore', planId, { snapshot, file: fullPath })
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
    </>
  )
}
