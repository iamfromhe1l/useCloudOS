import { usePermission } from '@usecloud/app-sdk/react'
import { Link, useLocation } from 'react-router-dom'

import { ComposePreviewForm, PortReadAccess } from '@/features/compose-preview'
import { Icon } from '@/shared/ui'
import { AppContent } from '@/shared/ui/AppContent'

export function ComposePreviewPage() {
  const canRead = usePermission('docker.read')
  const { search } = useLocation()
  return (
    <AppContent
      title="Compose preview"
      subtitle="Inspect a local Compose declaration"
      leading={
        <Link
          to={{ pathname: '/containers', search }}
          aria-label="Back to containers"
          className="grid size-11 shrink-0 place-items-center rounded-shape-pill bg-surface-container-high text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
        >
          <Icon name="arrowBack" className="size-5" />
        </Link>
      }
    >
      <PortReadAccess.Provider value={canRead}>
        <ComposePreviewForm />
      </PortReadAccess.Provider>
    </AppContent>
  )
}
