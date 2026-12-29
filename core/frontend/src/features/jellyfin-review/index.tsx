import { CandidateReview, SupplyEvidence } from '@/entities/store-candidate'
import { StatusChip } from '@/shared/ui'

import { ProjectBuild } from './ProjectBuild'
import { readSnapshot, type Snapshot } from './snapshot'

export default function JellyfinReview() {
  return <CandidateReview name="Jellyfin" read={readSnapshot} Evidence={Evidence} />
}
function Evidence({ value, onDenied }: { value: Snapshot; onDenied: () => void }) {
  const m = value.metadata
  return (
    <>
      <div role="status" className="space-y-2 rounded-shape-panel bg-surface-container-high p-3">
        <h3 className="text-title-medium font-semibold">Official image</h3>
        <div className="flex flex-wrap gap-2">
          <StatusChip tone="info">Metadata match only</StatusChip>
          <StatusChip tone="warning">Origin unproven</StatusChip>
        </div>
        <p>No Store package, signature evidence or approval.</p>
        <p className="text-on-surface-variant">
          Snapshot committed 28 Dec 2026 UTC. Capture time and current registry state unknown.
        </p>
      </div>
      <SupplyEvidence image={{ app: 'jellyfin', metadata: m }} onDenied={onDenied} />
      <ProjectBuild build={value.projectBuild} />
      <h3 className="text-title-medium font-semibold">Proposed setup</h3>
      <dl
        aria-label="Proposed setup"
        className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(9rem,45%)),1fr))] gap-2"
      >
        {[
          ['Media library', 'Read-only'],
          ['Configuration', 'Retained'],
          ['Cache', 'Separate'],
          ['LAN access', 'Off by default'],
        ].map(([label, text]) => (
          <div key={label} className="rounded-shape-row bg-surface-container-high p-3">
            <dt className="text-on-surface-variant">{label}</dt>
            <dd className="font-semibold">{text}</dd>
          </div>
        ))}
      </dl>
      <p>Placement, runtime, backup and network unknown. Playback untested.</p>
      <details>
        <summary className="cursor-pointer font-semibold">Technical details</summary>
        <dl className="mt-2 space-y-2">
          {[
            ['Snapshot commit', value.snapshotRevision],
            ['Committed', value.committedAt],
            ['Upstream release', m.release],
            ['Published', m.publishedAt],
            ['Source', m.source],
            ['Server commit', m.revision],
            ['Image', m.repository + ':' + m.tag],
            ['Platform', m.platform],
            ['Index', m.indexDigest],
            ['Manifest', m.manifestDigest],
            ['Source lock', m.lockDigest],
            ['Release record', m.recordDigest],
            ...Object.entries(value.proposed),
          ].map(([label, text]) => (
            <div key={label}>
              <dt className="text-on-surface-variant">{label}</dt>
              <dd>
                <code>{text}</code>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  )
}
