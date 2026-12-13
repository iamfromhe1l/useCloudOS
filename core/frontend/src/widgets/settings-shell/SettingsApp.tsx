import { useQuery } from '@tanstack/react-query'

import { PublisherTrust } from '@/features/publisher-trust'
import { SessionSecurity } from '@/features/session-security'
import { request } from '@/shared/api'

import { AppearanceSettings } from './AppearanceSettings'
import { AppsSettings } from './AppsSettings'
import { SettingsShell } from './SettingsShell'
import { StorageSettings } from './StorageSettings'
import { AboutSettings, AccessibilitySettings, ComingLater, SystemSettings } from './SystemSettings'
export function SettingsApp() {
  // SessionGate owns authentication and refreshing this cache. Subscribe
  // without a second request, and fail closed if identity is unconfirmed.
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
    enabled: false,
  })
  const adminId =
    session.isSuccess &&
    session.data?.role === 'admin' &&
    typeof session.data.id === 'string' &&
    session.data.id
      ? session.data.id
      : undefined
  return (
    <SettingsShell
      sections={{
        appearance: <AppearanceSettings />,
        network: <ComingLater title="Network" />,
        storage: <StorageSettings />,
        apps: <AppsSettings />,
        users: (
          <div className="min-w-0 space-y-6">
            <SessionSecurity />
            <section
              aria-label="Application publisher trust"
              className="min-w-0 space-y-3 border-t border-outline-variant pt-4"
            >
              <p className="text-body-small text-on-surface-variant">
                Publisher trust concerns the code that applications may run. It is separate from
                your sign-in sessions and does not change who can sign in.
              </p>
              <PublisherTrust />
            </section>
          </div>
        ),
        accessibility: <AccessibilitySettings />,
        system: <SystemSettings />,
        about: (
          <AboutSettings adminId={adminId} sessionConfirmed={session.fetchStatus === 'idle'} />
        ),
      }}
    />
  )
}
