import { usePermission } from '@usecloud/app-sdk/react'
import { ActionGroup, AppLayout, Button, Icon } from '@usecloud/ui'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import { ConnectedFamilySpace } from '@/widgets/family-space'
import { FileBrowser } from '@/widgets/file-browser'

const areas = [
  { value: 'storage', icon: 'hardDrive', label: 'Shared storage' },
  { value: 'mine', icon: 'folder', label: 'My files' },
  { value: 'shared', icon: 'cloud', label: 'Shared with me' },
] as const

export function FilesPage({ portal }: { portal: HTMLElement }) {
  const family = usePermission('files.family')
  const storage = usePermission('storage.shared.read')
  const [familyPending, setFamilyPending] = useState(false)
  const [area, setArea] = useState<(typeof areas)[number]['value']>(storage ? 'storage' : 'mine')
  const current = area === 'storage' && !storage ? 'mine' : area
  // React detaches this ref before removing the Family subtree. Capture the
  // actual focused node inside the app's shadow root, not the host element.
  const lost = useRef<Element | null>(null)
  const trackFamily = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    return () => {
      const root = node.getRootNode()
      const active =
        root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null
      lost.current = node.contains(active) ? active : null
    }
  }, [])
  const fallback = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const previous = lost.current
    lost.current = null
    if (family || !previous || previous.isConnected || document.activeElement !== document.body)
      return
    const target = fallback.current
    if (!target) return
    if (!storage) target.focus()
    else target.querySelector<HTMLButtonElement>('[data-folder-trigger]')?.focus()
  }, [current, family, storage])
  const selected = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  useLayoutEffect(() => {
    if (!restoreFocus.current) return
    // The Family header is already in its final position. A deferred
    // focus here can steal Enter from the next action before paint.
    if (current !== 'storage') {
      restoreFocus.current = false
      selected.current?.focus()
      return
    }
    // The Shared workspace measures its rail on mount. Focus the final
    // destination after the group has moved between header and rail.
    const frame = requestAnimationFrame(() => {
      restoreFocus.current = false
      selected.current?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [current, family])
  const switcher = (openRoot?: () => void) => (
    <ActionGroup aria-label="File area" className="files-areas min-w-0">
      {(storage ? areas : areas.slice(1)).map((item) => (
        <Button
          ref={current === item.value ? selected : undefined}
          shape="control"
          key={item.value}
          type="button"
          icon={
            openRoot ? (
              <Icon name={item.icon} className="files-area-icon size-5 shrink-0" />
            ) : undefined
          }
          tone={current === item.value ? 'primary' : 'quiet'}
          aria-pressed={current === item.value}
          disabled={familyPending}
          className="uc-selectable min-w-0"
          onClick={() => {
            if (familyPending) return
            if (current === item.value) {
              openRoot?.()
              return
            }
            restoreFocus.current = current === 'storage' || item.value === 'storage'
            setArea(item.value)
          }}
        >
          {item.label}
        </Button>
      ))}
    </ActionGroup>
  )
  if (!family || current === 'storage')
    return (
      <div ref={fallback} className="h-full min-h-0" role="group" aria-label="Files" tabIndex={-1}>
        <FileBrowser portal={portal} renderAreas={family ? switcher : undefined} />
      </div>
    )
  return (
    <div key="family" ref={trackFamily} className="flex h-full min-h-0 min-w-0 flex-col">
      <header className="shrink-0 px-3 py-2">
        {switcher()}
        {familyPending && (
          <p role="status" className="mt-2 text-body-small text-on-surface-variant">
            Finish the current family change before switching file areas.
          </p>
        )}
      </header>
      <div className="min-h-0 flex-1">
        <AppLayout bodyLabel={familyPending ? 'Family change progress' : 'Family content'}>
          <ConnectedFamilySpace
            key={current}
            section={current}
            onPendingChange={setFamilyPending}
          />
        </AppLayout>
      </div>
    </div>
  )
}
