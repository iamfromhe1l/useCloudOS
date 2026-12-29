import { DropdownMenu, MenuContent, menuItemClass, menuSeparatorClass } from '@usecloud/ui/overlays'
import { useLocation, useNavigate } from 'react-router-dom'

import { AppIcon, useApplicationForPath, useApplications } from '@/entities/application'
import { ApplicationActionItems } from '@/features/application-actions'
import { Icon } from '@/shared/ui'

import styles from './SystemBar.module.css'

/** The compact OS bar replaces the desktop Dock without changing app routes. */
export function CompactApplicationMenu() {
  const applications = useApplications()
  const active = useApplicationForPath(useLocation().pathname)
  const home = useApplicationForPath('/')
  const navigate = useNavigate()
  const destinations = [home, ...applications.filter((app) => app.dock && app.id !== 'home')]
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="Applications"
          aria-describedby="compact-current-application"
          className={styles.compactAppTrigger}
          data-compact-launcher
        >
          <Icon name="apps" className="size-5 shrink-0" />
          <span>{active.name}</span>
        </button>
      </DropdownMenu.Trigger>
      <span id="compact-current-application" className="sr-only">
        Current application: {active.name}
      </span>
      <MenuContent className={styles.switcher} data-shell-switcher-menu side="bottom" align="start">
        <DropdownMenu.Label className="px-3 py-2 text-label-medium text-on-surface-variant">
          Applications
        </DropdownMenu.Label>
        {destinations.map((app) => (
          <DropdownMenu.Item
            key={app.id}
            disabled={!app.route}
            aria-current={app.id === active.id ? 'page' : undefined}
            className={menuItemClass + ' ' + styles.destination}
            onSelect={() => app.route && navigate(app.route)}
          >
            <AppIcon application={app} size="compact" />
            <span className={'min-w-0 flex-1 ' + styles.destinationName}>
              {app.name}
              {app.installed?.status === 'running' && (
                <span className="block text-body-small text-on-surface-variant">Running</span>
              )}
            </span>
            {app.id === active.id && (
              <Icon name="checkCircle" className="size-5 shrink-0 text-primary" />
            )}
          </DropdownMenu.Item>
        ))}
        {active.id !== 'home' && (
          <>
            <DropdownMenu.Separator className={menuSeparatorClass} />
            <DropdownMenu.Label className="px-3 py-2 text-label-medium text-on-surface-variant">
              {active.name}
            </DropdownMenu.Label>
            <ApplicationActionItems application={active} />
          </>
        )}
      </MenuContent>
    </DropdownMenu.Root>
  )
}
