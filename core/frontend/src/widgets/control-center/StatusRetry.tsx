import { useState } from 'react'

import { PillButton } from '@/shared/ui'

export function StatusRetry({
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
  const caption = fetching ? 'Retrying…' : failed ? label : 'Recovered'
  return (
    <PillButton
      type="button"
      className="mt-2 max-w-full"
      aria-label={caption === label ? label : label + ' — ' + caption}
      aria-disabled={fetching || !failed}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onClick={() => {
        if (failed && !fetching) retry()
      }}
    >
      {caption}
    </PillButton>
  )
}
