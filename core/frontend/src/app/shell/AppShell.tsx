import { type PropsWithChildren, useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

import { useApplicationForPath } from '@/entities/application'
import { useCompactShell } from '@/shared/lib'
import { Dock } from '@/widgets/dock'
import { SystemBar } from '@/widgets/system-bar'

import styles from './AppShell.module.css'
import { ControlCenterLoader } from './ControlCenterLoader'
export function AppShell({ children }: PropsWithChildren) {
  const { pathname } = useLocation()
  const application = useApplicationForPath(pathname)
  const main = useRef<HTMLElement>(null)
  const compact = useCompactShell()
  const priorCompact = useRef(compact)
  const chromeFocus = useRef(false)
  useEffect(() => {
    const track = (event: FocusEvent) => {
      if (event.target === document.body) return
      // Switcher menus are portaled outside their disappearing chrome. Only
      // explicitly owned Shell menus participate, never embedded app portals.
      chromeFocus.current = Boolean(
        (event.target as HTMLElement | null)?.closest(
          '[data-dock], [data-window-titlebar], [data-compact-launcher], [data-shell-switcher-menu]',
        ),
      )
    }
    document.addEventListener('focusin', track)
    return () => document.removeEventListener('focusin', track)
  }, [])
  useLayoutEffect(() => {
    const changed = priorCompact.current !== compact
    priorCompact.current = compact
    if (!changed || !chromeFocus.current) return
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body || !document.activeElement?.isConnected) {
        document.querySelector<HTMLElement>('[aria-label="Open Home"]')?.focus()
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [compact])
  // An embedded app can report its root search as /apps/id/?query=... .
  // The optional root slash is the same view, not a navigation that should
  // steal keyboard focus from the embedded application.
  const focusPath = pathname.replace(/^(\/apps\/[^/]+)\/$/, '$1')
  const initialPath = useRef(focusPath)
  useEffect(() => {
    document.title = application.name + ' · useCloudOS'
    if (initialPath.current !== focusPath) {
      // A nested app can render and receive keyboard focus before its host
      // route acknowledgement reaches the shell. Moving focus to main in that
      // case would steal it from the new view (e.g. rapid Compose re-entry).
      const active = document.activeElement
      if (!active || !main.current?.contains(active)) {
        main.current?.focus({ preventScroll: true })
      }
      initialPath.current = focusPath
    }
  }, [focusPath, application.name])
  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skip}>
        Skip to main content
      </a>
      <SystemBar controlCenter={<ControlCenterLoader />} />
      <main ref={main} id="main-content" tabIndex={-1} className={styles.workspace}>
        <div className={styles.content} data-workspace>
          {children}
        </div>
      </main>
      {!compact && <Dock />}
    </div>
  )
}
