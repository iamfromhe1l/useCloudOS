import { CandidateReview } from '@/entities/store-candidate'
import { StatusChip } from '@/shared/ui'

import { readSnapshot, type Snapshot } from './snapshot'

export default function SyncthingReview() {
  return <CandidateReview name="Syncthing" read={readSnapshot} Evidence={Evidence} />
}
function Evidence({ value }: { value: Snapshot }) {
  const m = value.metadata
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <StatusChip tone="info">Metadata match only</StatusChip>
        <StatusChip tone="warning">Origin unproven</StatusChip>
      </div>
      <p>SLSA descriptor linked. The statement is unread and unverified.</p>
      <p className="text-on-surface-variant">
        No package, publisher or approval. Current registry state unknown.
      </p>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(9rem,45%)),1fr))] gap-2">
        {[
          ['Storage layout', 'Blocked · Required folder unsupported'],
          ['Peer traffic', 'Blocked · No device pairing'],
        ].map(([label, detail]) => (
          <div key={label} className="rounded-shape-panel bg-surface-container-high p-3">
            <dt className="text-title-small font-semibold">{label}</dt>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
      <div className="rounded-shape-panel bg-secondary-container p-3 text-on-secondary-container">
        <p className="text-title-small font-semibold">Sync is not a backup</p>
        <p>Remote deletions can propagate even to receive-only folders. Keep a separate backup.</p>
      </div>
      <p className="text-on-surface-variant">
        Unknown: placement, runtime, network, device, mobile and backup status.
      </p>
      <details>
        <summary className="cursor-pointer py-2 text-label-large text-primary">
          Technical details
        </summary>
        <p>
          Proposed only: retained private state, a dedicated read/write folder after authorization,
          separate admin UI and LAN off by default.
        </p>
        <dl className="mt-2 space-y-2">
          {[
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
