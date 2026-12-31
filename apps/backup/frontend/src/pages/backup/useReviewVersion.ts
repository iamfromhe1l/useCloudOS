import { useEffect, useEffectEvent, useRef, useState } from 'react'

import type { BackupState, PlanSummary } from '@/shared/api'

// Consume the explicit selection on the first plan response. A failed read
// cannot open a substitute or defer the action to a later successful poll.
export function useReviewVersion(
  review: PlanSummary | undefined,
  planId: string,
  state: BackupState | undefined,
  blocked: boolean,
  openSection: (section: string) => void,
  setError: (message: string) => void,
) {
  const [selected, setSelected] = useState('')
  const snapshots =
    state?.jobs?.filter((j) => j.kind === 'backup' && j.status === 'succeeded' && j.snapshot) ?? []
  const latest = snapshots[0]
  function reviewRestore() {
    if (latest?.snapshot) setSelected(latest.snapshot)
    openSection('Restore')
  }
  const requested = useRef(review)
  const consume = useEffectEvent(() => {
    const target = requested.current
    if (!target || (!state && !blocked)) return
    requested.current = undefined
    if (
      !blocked &&
      target.id === planId &&
      target.source === state?.source &&
      latest?.snapshot &&
      target.latestBackup?.snapshot === latest.snapshot &&
      target.latestBackup.time === latest.time &&
      snapshots.filter((p) => p.snapshot === latest.snapshot).length === 1
    )
      reviewRestore()
    else setError('Version unconfirmed. Check this plan before reviewing a restore.')
  })
  useEffect(() => {
    consume()
  }, [state, blocked])
  return { snapshots, selected, setSelected, reviewRestore }
}
