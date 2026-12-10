import { Icon } from '@usecloud/ui'
import { type RefObject, useEffect, useRef } from 'react'
export function Breadcrumbs({
  path,
  navigate,
  locationRef,
}: {
  path: string
  navigate: (path: string) => void
  locationRef: RefObject<HTMLButtonElement | null>
}) {
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    if (rail.current) rail.current.scrollLeft = path ? rail.current.scrollWidth : 0
  }, [path])
  const segments = path.split('/').filter(Boolean)
  return (
    <nav
      ref={rail}
      aria-label="Storage path"
      onFocus={(event) => {
        // Reveal the focused segment in this rail only, including in a Shadow DOM.
        const container = event.currentTarget
        const focused = event.target.getBoundingClientRect()
        const bounds = container.getBoundingClientRect()
        if (focused.left < bounds.left) container.scrollLeft += focused.left - bounds.left
        else if (focused.right > bounds.right) container.scrollLeft += focused.right - bounds.right
      }}
      className="flex min-w-0 items-center gap-1 overflow-x-auto text-label-large whitespace-nowrap"
    >
      <button
        ref={path === '' ? locationRef : undefined}
        aria-current={path === '' ? 'location' : undefined}
        onClick={() => navigate('')}
        className="flex min-h-11 shrink-0 items-center gap-2 rounded-shape-small px-3 hover:bg-secondary-container focus-visible:outline-offset-[-2px]"
      >
        <Icon name="folder" className="size-5" />
        Shared storage
      </button>
      {segments.map((segment, index) => (
        <span key={index} className="flex max-w-full shrink-0 items-center">
          <Icon name="chevronRight" className="size-4 shrink-0 text-on-surface-variant" />
          <button
            ref={index === segments.length - 1 ? locationRef : undefined}
            aria-current={index === segments.length - 1 ? 'location' : undefined}
            onClick={() => navigate(segments.slice(0, index + 1).join('/'))}
            className={
              index === segments.length - 1
                ? 'min-h-11 max-w-64 min-w-0 rounded-shape-small px-3 py-2 text-left [overflow-wrap:anywhere] whitespace-normal text-primary hover:bg-secondary-container focus-visible:outline-offset-[-2px]'
                : 'min-h-11 max-w-48 truncate rounded-shape-small px-3 hover:bg-secondary-container focus-visible:outline-offset-[-2px]'
            }
            title={segment}
          >
            {segment}
          </button>
        </span>
      ))}
    </nav>
  )
}
