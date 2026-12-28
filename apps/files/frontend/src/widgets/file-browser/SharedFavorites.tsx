import { Icon, IconButton, PillButton } from '@usecloud/ui'
import { useRef } from 'react'

import { favoriteLimit } from './favorites'

export function SharedFavorites({
  path,
  paths,
  status,
  pin,
  remove,
  open,
}: {
  path: string
  paths: string[]
  status: string | null
  pin: () => void
  remove: (folder: string) => void
  open: (folder: string) => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const current = paths.includes(path)
  return (
    <section aria-label="Shared favorites" className="min-w-0 space-y-2">
      <h3 ref={heading} tabIndex={-1} className="text-title-medium">
        Favorites · {paths.length}/{favoriteLimit}
      </h3>
      <p className="text-body-small text-on-surface-variant">
        Only while in Shared storage. Access is checked on open.
      </p>
      {!path && !paths.length && <p className="text-body-small">Open a folder to pin it here.</p>}
      {path &&
        !current &&
        (status ? (
          <p role="status" className="text-body-small">
            {status}
          </p>
        ) : paths.length === favoriteLimit ? (
          <p className="text-body-small">Unpin a folder to add another.</p>
        ) : (
          <PillButton
            tone="neutral"
            onClick={() => {
              pin()
              heading.current?.focus()
            }}
          >
            Pin current folder
          </PillButton>
        ))}
      {paths.map((folder) => (
        <div key={folder} className="min-w-0">
          <div className="flex min-w-0 items-center rounded-shape-row bg-surface-container-high">
            <button
              type="button"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-shape-row px-2 py-1 text-left text-label-large hover:bg-secondary-container"
              aria-label={'Open favorite ' + folder}
              aria-current={folder === path ? 'location' : undefined}
              onClick={() => open(folder)}
            >
              <Icon name="folder" className="size-5 shrink-0" />
              <bdi className="min-w-0 wrap-anywhere whitespace-pre-wrap">{folder}</bdi>
            </button>
            <IconButton
              label={'Unpin ' + folder}
              title="Unpin folder"
              icon={<Icon name="close" className="size-5" />}
              onClick={() => {
                remove(folder)
                heading.current?.focus()
              }}
            />
          </div>
          {folder === path && (
            <p role="status" className="text-body-small">
              {status ?? 'Current folder'}
            </p>
          )}
        </div>
      ))}
    </section>
  )
}
