import { useQuery } from '@tanstack/react-query'

import { request } from '@/shared/api'

import { AccountSettings } from './AccountSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { AppsSettings } from './AppsSettings'
import { NetworkSettings } from './NetworkSettings'
import { SettingsShell } from './SettingsShell'
import { StorageSettings } from './StorageSettings'
import { AboutSettings, AccessibilitySettings, SystemSettings } from './SystemSettings'
export function SettingsApp() {
  // SessionGate owns authentication and refreshing this cache. Subscribe
  // without a second request, and fail closed if identity is unconfirmed.
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
    enabled: false,
  })
  const subject =
    session.isSuccess &&
    typeof session.data?.id === 'string' &&
    session.data.id.trim() &&
    (session.data.role === 'admin' || session.data.role === 'user')
      ? JSON.stringify([session.data.id, session.data.role])
      : undefined
  const adminId =
    session.isSuccess &&
    session.data?.role === 'admin' &&
    typeof session.data.id === 'string' &&
    session.data.id
      ? session.data.id
      : undefined
  return (
    <SettingsShell
      subject={subject}
      admin={Boolean(adminId) && session.fetchStatus === 'idle'}
      sections={{
        appearance: <AppearanceSettings />,
        network: (
          <NetworkSettings
            sessionConfirmed={
              session.isSuccess &&
              session.fetchStatus === 'idle' &&
              Boolean(session.data?.id && session.data.role)
            }
          />
        ),
        storage: (
          <StorageSettings
            subject={subject}
            checking={session.fetchStatus !== 'idle'}
            adminId={session.fetchStatus === 'idle' ? adminId : undefined}
          />
        ),
        apps: <AppsSettings adminId={session.fetchStatus === 'idle' ? adminId : undefined} />,
        users: <AccountSettings />,
        accessibility: <AccessibilitySettings />,
        system: <SystemSettings adminId={session.fetchStatus === 'idle' ? adminId : undefined} />,
        about: (
          <AboutSettings adminId={adminId} sessionConfirmed={session.fetchStatus === 'idle'} />
        ),
      }}
    />
  )
}
