import { useSyncExternalStore } from 'react'

import { ExpressiveSurface, Icon, InfoRow, SettingsSection } from '@/shared/ui'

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
    protection: http ? 'unencrypted' : https && secure === true ? 'https' : 'unknown',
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
      ? 'HTTP does not encrypt this connection. Ask the owner for a trusted HTTPS address.'
      : https && secure === true
        ? 'Check this HTTPS address with the owner before using another device.'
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
    <div className={styles.pair}>
      <h2 className={styles.heading}>Local access</h2>
      <ExpressiveSurface
        shape="callout"
        tone={reading.protection === 'https' ? 'tertiary' : 'neutral'}
        className={
          reading.protection === 'unencrypted'
            ? `${styles.notice} bg-warning-container text-on-warning-container`
            : styles.notice
        }
      >
        <p className="text-headline-small font-semibold">
          {reading.protection === 'unencrypted' ? (
            <>
              <Icon name="info" className="mr-2 inline-block size-6 align-middle" />
              Unencrypted connection
            </>
          ) : reading.protection === 'https' ? (
            'HTTPS connection'
          ) : (
            'Connection security unknown'
          )}
        </p>
        <p className="text-body-small">{reading.advice}</p>
      </ExpressiveSurface>
      <SettingsSection title="This browser">
        <dl>
          <InfoRow label="Current address" value={reading.address} mono />
          <InfoRow label="Connection" value={reading.transport} />
          <InfoRow label="Browser context" value={reading.context} />
          <InfoRow label="Session" value={<span role="status">{reading.session}</span>} />
        </dl>
        <p className="text-body-small text-on-surface-variant">
          A secure context can enable browser features on localhost even over HTTP. It does not
          encrypt HTTP or verify certificates.
        </p>
      </SettingsSection>
      <SettingsSection title="From another device">
        <p className="text-body-medium">
          Home and remote access are untested. Nothing is enabled here.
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
            Installation depends on the browser. See Control Center for steps. A shortcut still
            needs a server connection.
          </p>
        </details>
      </SettingsSection>
    </div>
  )
}
