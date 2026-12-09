import { type PropsWithChildren, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

import { useApplicationForPath } from '@/entities/application'
import { Dock } from '@/widgets/dock'
import { SystemBar } from '@/widgets/system-bar'

import styles from './AppShell.module.css'
import { ControlCenterLoader } from './ControlCenterLoader'
export function AppShell({ children }: PropsWithChildren) {
  const { pathname } = useLocation()
  const application = useApplicationForPath(pathname)
  const main = useRef<HTMLElement>(null)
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
      <Dock />
    </div>
  )
}
