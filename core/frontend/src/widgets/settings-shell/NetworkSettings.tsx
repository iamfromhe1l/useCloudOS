import { useSyncExternalStore } from 'react'

import { InfoRow, SettingsSection } from '@/shared/ui'

import styles from './Settings.module.css'

function subscribe(notify: () => void) {
  window.addEventListener('offline', notify)
  window.addEventListener('online', notify)
  return () => {
    window.removeEventListener('offline', notify)
    window.removeEventListener('online', notify)
  }
}

export function accessReading(
  origin: string,
  secure: boolean | undefined,
  online: boolean | undefined,
  confirmed: boolean,
) {
  const https = origin.startsWith('https://')
  const http = origin.startsWith('http://')
  return {
    address: https || http ? origin : 'Unknown',
    transport: https ? 'HTTPS' : http ? 'HTTP' : 'Unknown',
    context:
      secure === true ? 'Secure context' : secure === false ? 'Not a secure context' : 'Unknown',
    session:
      online === false
        ? 'Browser offline'
        : online !== true || !confirmed
          ? 'Unconfirmed'
          : 'Signed in at last check',
    advice: http
      ? 'HTTP does not encrypt this connection. Ask the server owner for the trusted HTTPS address before signing in on another device.'
      : https && secure === true
        ? 'This page uses HTTPS. Check the address with the server owner before using it on another device.'
        : 'This browser cannot confirm a secure connection. Ask the server owner for the trusted HTTPS address.',
  }
}

export function NetworkSettings({ sessionConfirmed }: { sessionConfirmed: boolean }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine)
  const reading = accessReading(
    window.location.origin,
    window.isSecureContext,
    online,
    sessionConfirmed,
  )
  return (
    <div className="min-w-0">
      <h2 className={styles.heading}>Local access</h2>
      <SettingsSection title="This browser">
        <p className="text-body-medium">{reading.advice}</p>
        <dl>
          <InfoRow label="Current address" value={reading.address} mono />
          <InfoRow label="Connection" value={reading.transport} />
          <InfoRow label="Browser security" value={reading.context} />
          <InfoRow label="Session" value={<span role="status">{reading.session}</span>} />
        </dl>
        <p className="text-body-small text-on-surface-variant">
          Browsers may allow secure features on localhost even over HTTP. This screen does not
          verify certificates.
        </p>
      </SettingsSection>
      <SettingsSection title="From another device">
        <p className="text-body-medium">
          Home network and remote access are unknown. This page does not test or enable either.
        </p>
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer content-center text-label-large text-primary focus-visible:outline-2 focus-visible:outline-focus-ring">
            Connect a phone at home
          </summary>
          <ol className="list-decimal space-y-2 pl-5 text-body-medium">
            <li>Join the same trusted home network as the server.</li>
            <li>
              Open the HTTPS address provided by the owner. A localhost address points to the phone
              itself.
            </li>
            <li>
              Stop if the browser shows a certificate warning. Check the address with the owner.
            </li>
          </ol>
          <p className="mt-3 text-body-small">
            Installation depends on your browser and device. Look for Install or Add to Home Screen
            in the browser menu. A shortcut still needs a connection to your server.
          </p>
        </details>
      </SettingsSection>
    </div>
  )
}
