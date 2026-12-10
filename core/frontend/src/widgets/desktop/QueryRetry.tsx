import { useState } from 'react'

import { PillButton } from '@/shared/ui'

export function QueryRetry({
  label,
  failed,
  fetching,
  retry,
}: {
  label: string
  failed: boolean
  fetching: boolean
  retry: () => void
}) {
  const [focused, setFocused] = useState(false)
  if (!failed && !focused) return null
  return (
    <PillButton
      type="button"
      className="mt-2"
      aria-label={fetching ? label + ' — Retrying…' : failed ? label : label + ' — Recovered'}
      aria-disabled={fetching || !failed}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onClick={() => {
        if (failed && !fetching) retry()
      }}
    >
      {fetching ? 'Retrying…' : failed ? label : 'Recovered'}
    </PillButton>
  )
}
