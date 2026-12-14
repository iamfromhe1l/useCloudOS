import { Link } from 'react-router-dom'

import { buttonClassName } from '@/shared/ui'

export function PhotoArchiveGuide() {
  return (
    <section
      aria-labelledby="archive-guide-heading"
      className="space-y-2 rounded-shape-panel border border-outline-variant bg-surface-container-low p-4 text-body-small text-on-surface-variant"
    >
      <h3 id="archive-guide-heading" className="text-title-medium font-semibold text-on-surface">
        Immich photo archive
      </h3>
      <p>
        Store cannot install the official Immich app here yet. A matching name alone does not verify
        the publisher.
      </p>
      <p>
        Plan for a separate local address and Immich sign-in. Family membership does not grant
        access. This guide shares nothing and publishes no service.
      </p>
      <dl className="space-y-2">
        <div>
          <dt className="font-semibold text-on-surface">On server · Unknown</dt>
          <dd>Check the original in Immich before deleting anything from your phone.</dd>
        </div>
        <div>
          <dt className="font-semibold text-on-surface">Backed up · Unknown</dt>
          <dd>
            Uploading a photo does not confirm a backup. Keep a separate copy and verify that you
            can restore both the originals and the Immich database.
          </dd>
        </div>
      </dl>
      <Link
        to="/settings?section=apps"
        className={buttonClassName({ tone: 'neutral', shape: 'pill' })}
      >
        Review installed apps
      </Link>
    </section>
  )
}
