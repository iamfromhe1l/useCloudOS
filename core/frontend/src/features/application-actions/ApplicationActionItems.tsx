import { DropdownMenu, menuItemClass } from '@usecloud/ui/overlays'
import { useLocation, useNavigate } from 'react-router-dom'

import { type Application, useApplicationForPath } from '@/entities/application'

/** The same existing application actions are offered in either shell. */
export function ApplicationActionItems({ application }: { application: Application }) {
  const navigate = useNavigate()
  const active = useApplicationForPath(useLocation().pathname).id === application.id
  return (
    <>
      <DropdownMenu.Item
        disabled={!application.route}
        className={menuItemClass}
        onSelect={() => application.route && navigate(application.route)}
      >
        Open
      </DropdownMenu.Item>
      {active && application.id !== 'home' && (
        <DropdownMenu.Item className={menuItemClass} onSelect={() => navigate('/')}>
          Close application
        </DropdownMenu.Item>
      )}
      {application.installed && (
        <DropdownMenu.Item
          className={menuItemClass}
          onSelect={() => navigate('/settings?section=apps')}
        >
          Manage application
        </DropdownMenu.Item>
      )}
    </>
  )
}
