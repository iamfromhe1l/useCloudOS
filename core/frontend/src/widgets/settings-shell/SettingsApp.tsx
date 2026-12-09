import { InstalledApplications } from '@/features/manage-apps'
import { PublisherTrust } from '@/features/publisher-trust'
import { SessionSecurity } from '@/features/session-security'

import { AppearanceSettings } from './AppearanceSettings'
import { SettingsShell } from './SettingsShell'
import { StorageSettings } from './StorageSettings'
import { AboutSettings, AccessibilitySettings, ComingLater, SystemSettings } from './SystemSettings'
export function SettingsApp() {
  return (
    <SettingsShell
      sections={{
        appearance: <AppearanceSettings />,
        network: <ComingLater title="Network" />,
        storage: <StorageSettings />,
        apps: <InstalledApplications />,
        users: (
          <div className="space-y-8">
            <SessionSecurity />
            <section
              aria-label="Application publisher trust"
              className="space-y-3 border-t border-outline-variant pt-5"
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
        about: <AboutSettings />,
      }}
    />
  )
}
