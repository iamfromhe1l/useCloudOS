import { useState } from 'react'

import { PillButton } from '@/shared/ui'

export function StatusRetry({
  label,
  failed,
  fetching,
  paused = false,
  retry,
}: {
  label: string
  failed: boolean
  fetching: boolean
  paused?: boolean
  retry: () => void
}) {
  const [focused, setFocused] = useState(false)
  if (!failed && !focused) return null
  const caption = paused ? 'Waiting…' : fetching ? 'Retrying…' : failed ? label : 'Recovered'
  return (
    <PillButton
      type="button"
      className="mt-2 max-w-full"
      aria-label={caption === label ? label : label + ' — ' + caption}
      aria-disabled={paused || fetching || !failed}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onClick={() => {
        if (failed && !fetching && !paused) retry()
      }}
    >
      {caption}
    </PillButton>
  )
}
