import { StatusChip } from '@/shared/ui'

import type { Entry } from './model'

const utc = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
})

export function Approval({ pin, note }: { pin?: Entry; note?: string }) {
  return (
    <div className="space-y-2 rounded-shape-panel bg-surface-container p-3 text-body-small">
      <StatusChip tone={pin?.status === 'recorded' ? 'info' : 'warning'}>
        {pin ? 'Approval ' + pin.status : 'No decision'}
      </StatusChip>
      {pin?.expires && (
        <p>
          {pin.status === 'expired' ? 'Expired' : 'Expires'}{' '}
          <time dateTime={pin.expires}>{utc.format(new Date(pin.expires))} UTC</time>
        </p>
      )}
      {pin?.status === 'revoked' && <p>Permanent. This version cannot be approved again.</p>}
      {note && <p role="status">{note}</p>}
      {pin && (
        <details className="text-on-surface-variant">
          <summary className="cursor-pointer">Technical details</summary>
          <p>
            Revision <code>{pin.revision}</code>
          </p>
          {pin.expires && <code>{pin.expires}</code>}
        </details>
      )}
    </div>
  )
}
