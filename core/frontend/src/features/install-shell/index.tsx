import { useId, useState } from 'react'

import { useMediaQuery } from '@/shared/lib'
import { Icon, PillButton } from '@/shared/ui'

import { requestInstallation, standalone, standaloneQuery, useInstallation } from './installation'
export { listenForInstallation } from './installation'

export function InstallShell() {
  const state = useInstallation()
  const display = useMediaQuery(standaloneQuery)
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  if (standalone(display) || state === 'installed') return null
  const offered = typeof state === 'object'
  const pending = state === 'pending'
  return (
    <div className="mt-2 text-body-small wrap-anywhere">
      {state === 'accepted' ? (
        <p role="status">Request accepted. Check your device for useCloudOS.</p>
      ) : (
        <PillButton
          tone={offered ? 'primary' : 'quiet'}
          icon={
            !offered && !pending ? (
              <Icon name="chevronRight" className={expanded ? 'size-5 rotate-90' : 'size-5'} />
            ) : undefined
          }
          aria-disabled={pending || undefined}
          aria-expanded={offered || pending ? undefined : expanded}
          aria-controls={offered || pending ? undefined : id}
          onClick={() => {
            if (offered) {
              setExpanded(true)
              void requestInstallation(state)
            } else if (!pending) setExpanded(!expanded)
          }}
        >
          {offered
            ? 'Install useCloudOS'
            : pending
              ? 'Waiting for browser…'
              : expanded
                ? 'Hide installation guide'
                : 'How to install useCloudOS'}
        </PillButton>
      )}
      <div role="status">
        {state === 'dismissed' && 'Installation dismissed. You can keep using this tab.'}
        {state === 'failed' && 'The browser could not open the install prompt.'}
      </div>
      <div
        id={id}
        hidden={!expanded || offered || pending || state === 'accepted'}
        className="mt-2 space-y-3 rounded-shape-panel bg-surface-container-high p-4"
      >
        {!window.isSecureContext && (
          <p className="font-semibold">
            Installation may require HTTPS. Ask the server owner for a secure address.
          </p>
        )}
        <p>
          <strong>Safari on iPhone</strong>
          <br />
          Choose Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.
        </p>
        <p>
          <strong>Chrome</strong>
          <br />
          Open the browser menu and look for Install or Add to Home screen. On desktop, check Cast,
          save, and share → Install page as app.
        </p>
        <p className="text-on-surface-variant">
          No install option? Bookmark this page. You still need a connection to your server.
        </p>
      </div>
    </div>
  )
}
