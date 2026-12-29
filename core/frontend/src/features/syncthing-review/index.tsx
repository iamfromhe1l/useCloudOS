import { CandidateReview, SupplyEvidence } from '@/entities/store-candidate'
import { StatusChip } from '@/shared/ui'

import { readSnapshot, type Snapshot } from './snapshot'

export default function SyncthingReview() {
  return <CandidateReview name="Syncthing" read={readSnapshot} Evidence={Evidence} />
}
function Evidence({ value, onDenied }: { value: Snapshot; onDenied: () => void }) {
  const m = value.metadata
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <StatusChip tone="info">Metadata match only</StatusChip>
        <StatusChip tone="warning">Origin unproven</StatusChip>
      </div>

      <div className="space-y-1">
        <p className="text-title-small font-semibold">Historical SLSA extract</p>
        <p>Claims partially match · Materials incomplete</p>
        <p>Publisher signature not verified</p>
      </div>
      <p className="text-on-surface-variant">
        No package, publisher or approval. Current registry state unknown.
      </p>
      <SupplyEvidence image={{ app: 'syncthing', metadata: m }} onDenied={onDenied} />
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(9rem,45%)),1fr))] gap-2">
        {[
          ['Storage layout', 'Blocked · Synthetic plan only'],
          ['Admin UI', 'Blocked · Synthetic plan only'],
        ].map(([label, detail]) => (
          <div key={label} className="rounded-shape-panel bg-surface-container-high p-3">
            <dt className="text-title-small font-semibold">{label}</dt>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
      <p className="font-semibold">Peer traffic blocked</p>
      <div className="rounded-shape-panel bg-secondary-container p-3 text-on-secondary-container">
        <p className="text-title-small font-semibold">Sync is not a backup</p>
        <p>Remote deletions can propagate even to receive-only folders. Keep a separate backup.</p>
      </div>
      <p className="text-on-surface-variant">
        Unknown: storage placement, configuration, sign-in, TLS, runtime, network, devices, mobile
        and backup status.
      </p>
      <details>
        <summary className="cursor-pointer py-2 text-label-large text-primary">
          Technical details
        </summary>
        <p>
          The SLSA descriptor is linked. No live recheck. Proposed only: retained private state, a
          dedicated read/write folder after authorization, separate admin UI and LAN off by default.
        </p>
        <dl className="mt-2 space-y-2">
          {[
            ['Profile', value.profile],
            ['Statement size', value.review.statementBytes + ' bytes'],
            ['Extract digest', value.review.extractDigest],
            ['Published', m.publishedAt],
            ['Source', m.source],
            ['Revision', m.revision],
            ['Repository', m.repository + ':' + m.tag],
            ['Platform', m.platform],
            ['Index', m.indexDigest],
            ['Manifest', m.manifestDigest],
            ['Attestation manifest', m.attestationManifestDigest],
            ['Predicate', m.predicateDigest],
          ].map(([label, text]) => (
            <div key={label}>
              <dt className="font-semibold">{label}</dt>
              <dd className="font-mono text-on-surface-variant">{text}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  )
}
