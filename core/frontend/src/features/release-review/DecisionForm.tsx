import { useState } from 'react'

import { PillButton, TextField } from '@/shared/ui'

import { type Action, decision, type Entry } from './model'

const titles = {
  approve: 'Approve release',
  renew: 'Extend approval',
  revoke: 'Revoke permanently',
}
export function DecisionForm({
  action,
  pin,
  submit,
  cancel,
}: {
  action: Action
  pin?: Entry
  submit: (body: object) => void
  cancel: () => void
}) {
  const [error, setError] = useState(false)
  return (
    <form
      autoComplete="off"
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        const form = event.currentTarget
        const body = decision(action, pin, new FormData(form))
        if (!body) {
          setError(true)
          return
        }
        form.reset()
        submit(body)
      }}
    >
      <h3 className="text-title-medium font-semibold">{titles[action]}</h3>
      {action === 'approve' && (
        <>
          <p className="rounded-shape-row bg-surface-container p-3 text-body-small">
            Use an independent trusted source. Enter 64 lowercase hex characters per field. This
            does not trust a signing key.
          </p>
          {(
            [
              ['archiveSha256', 'Archive SHA-256'],
              ['contentSha256', 'Content SHA-256'],
              ['signerKeyId', 'Signer key ID'],
            ] as const
          ).map(([name, label]) => (
            <TextField
              key={name}
              name={name}
              label={label}
              required
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              pattern="[0-9a-f]{64}"
            />
          ))}
        </>
      )}
      {action === 'revoke' ? (
        <p className="rounded-shape-row bg-error-container p-3 text-on-error-container">
          This version cannot be approved again.
        </p>
      ) : (
        <TextField
          label={action === 'approve' ? 'Expires (UTC)' : 'New expiry (UTC)'}
          required
          name="expires"
          placeholder="2030-01-01T00:00:00Z"
          autoComplete="off"
        />
      )}
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" required className="size-5 shrink-0" />I confirm this decision for
        the release shown.
      </label>
      {error && (
        <p role="alert">Enter a later UTC date ending in Z with up to six fractional digits.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <PillButton type="submit" tone={action === 'revoke' ? 'danger' : 'primary'}>
          {titles[action]}
        </PillButton>
        <PillButton type="button" onClick={cancel}>
          Cancel
        </PillButton>
      </div>
    </form>
  )
}
