import { type PropsWithChildren, type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useCompactShell } from '@/shared/lib'
import { cn, Icon, IconButton, OverflowText, Tooltip } from '@/shared/ui'

import { AppIcon } from './AppIcon'
import styles from './AppWindow.module.css'
import { useApplication } from './registry'
interface Props extends PropsWithChildren {
  appId: string
  title?: string
  subtitle?: string
  leading?: ReactNode
  actions?: ReactNode
  className?: string
}
export function WindowTitleBar({
  appId,
  title,
  subtitle,
  leading,
  windowControl,
  actions,
}: Omit<Props, 'children' | 'className'> & { windowControl?: ReactNode }) {
  const app = useApplication(appId)
  const navigate = useNavigate()
  const windowTitle = title ?? app?.name ?? appId
  return (
    <header className={styles.titlebar} data-window-titlebar>
      <div className={styles.titleRow}>
        <div className={styles.titleLeading}>
          {leading}
          {app && <AppIcon application={app} size="window" />}
        </div>
        <div className={styles.identity}>
          <h1>
            <OverflowText text={windowTitle} />
          </h1>
          {subtitle && (
            <p>
              <OverflowText text={subtitle} />
            </p>
          )}
        </div>
        <div className={styles.titleControls}>
          {actions && <div className={styles.actions}>{actions}</div>}
          {windowControl}
          <Tooltip label="Close application · Home">
            <IconButton
              label={'Close ' + windowTitle}
              onClick={() => navigate('/')}
              icon={<Icon name="close" className="size-5" />}
            />
          </Tooltip>
        </div>
      </div>
    </header>
  )
}
export function AppWindow({
  appId,
  title,
  subtitle,
  leading,
  actions,
  className,
  children,
}: Props) {
  const [maximized, setMaximized] = useState(false)
  const compact = useCompactShell()
  const app = useApplication(appId)
  const windowTitle = title ?? app?.name ?? appId
  const action = maximized ? 'Restore window' : 'Maximize window'
  return (
    <section
      className={cn(styles.window, className)}
      data-app-window
      data-maximized={maximized || compact}
      aria-label={windowTitle}
    >
      {compact ? (
        <>
          <h1 className="sr-only">{windowTitle}</h1>
          {subtitle && <p className="sr-only">{subtitle}</p>}
        </>
      ) : (
        <WindowTitleBar
          appId={appId}
          title={title}
          subtitle={subtitle}
          leading={leading}
          actions={actions}
          windowControl={
            <Tooltip label={action}>
              <IconButton
                label={action}
                onClick={() => setMaximized(!maximized)}
                icon={<span aria-hidden="true" className={styles.sizeControl} />}
              />
            </Tooltip>
          }
        />
      )}
      <div className={styles.content}>
        {compact && (leading || actions) && (
          <div role="group" aria-label="Application controls" className={styles.compactActions}>
            {leading}
            {actions}
          </div>
        )}
        {children}
      </div>
    </section>
  )
}
