import { Link } from 'react-router-dom'

import { ComposePreviewForm } from '@/features/compose-preview'
import { Icon } from '@/shared/ui'
import { AppContent } from '@/shared/ui/AppContent'

export function ComposePreviewPage() {
  return (
    <AppContent
      title="Compose preview"
      subtitle="Inspect a local Compose declaration"
      leading={
        <Link
          to="/containers"
          aria-label="Back to containers"
          className="grid size-11 shrink-0 place-items-center rounded-shape-medium bg-surface-container-high text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
        >
          <Icon name="arrowBack" className="size-5" />
        </Link>
      }
    >
      <ComposePreviewForm />
    </AppContent>
  )
}
