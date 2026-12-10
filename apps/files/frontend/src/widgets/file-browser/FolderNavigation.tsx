import { Icon, IconButton } from '@usecloud/ui'
import type { RefObject } from 'react'

import { Breadcrumbs } from './Breadcrumbs'
import { GoToFolder } from './GoToFolder'

export function FolderNavigation({
  portal,
  path,
  canGoBack,
  canGoForward,
  back,
  forward,
  navigate,
  locationRef,
}: {
  portal: HTMLElement
  path: string
  canGoBack: boolean
  canGoForward: boolean
  back: () => void
  forward: () => void
  navigate: (path: string) => void
  locationRef: RefObject<HTMLButtonElement | null>
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      <div role="group" aria-label="Folder navigation" className="flex shrink-0 items-center">
        <IconButton
          label="Back"
          title="Back"
          disabled={!canGoBack}
          onClick={back}
          icon={<Icon name="arrowBack" className="size-5" />}
        />
        <IconButton
          label="Forward"
          title="Forward"
          disabled={!canGoForward}
          onClick={forward}
          icon={<Icon name="arrowBack" className="size-5 rotate-180" />}
        />
        <IconButton
          label="Up one folder"
          title="Up one folder"
          disabled={!path}
          onClick={() => navigate(path.slice(0, Math.max(0, path.lastIndexOf('/'))))}
          icon={<Icon name="arrowBack" className="size-5 rotate-90" />}
        />
        <GoToFolder portal={portal} navigate={navigate} />
      </div>
      <div
        className={
          path ? 'min-w-0 basis-full sm:min-w-32 sm:flex-1 sm:basis-auto' : 'min-w-32 flex-1'
        }
      >
        <Breadcrumbs path={path} navigate={navigate} locationRef={locationRef} />
      </div>
    </div>
  )
}
