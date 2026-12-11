import { AccountSettings } from './AccountSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { AppsSettings } from './AppsSettings'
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
        apps: <AppsSettings />,
        users: <AccountSettings />,
        accessibility: <AccessibilitySettings />,
        system: <SystemSettings />,
        about: <AboutSettings />,
      }}
    />
  )
}
