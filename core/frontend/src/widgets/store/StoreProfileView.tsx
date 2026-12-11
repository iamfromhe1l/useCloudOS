import { useEffect, useRef } from 'react'

import { ProfilePreview } from '@/features/profile-preview'
import { Icon, PillButton } from '@/shared/ui'

export function StoreProfileView({ back }: { back: () => void }) {
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    backRef.current?.focus()
  }, [])
  return (
    <div className="mx-auto max-w-4xl min-w-0 space-y-5 p-4 sm:p-8">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={back}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        All applications
      </PillButton>
      <ProfilePreview mode="store" />
    </div>
  )
}
