import { CandidateReview, SupplyEvidence } from '@/entities/store-candidate'
import { StatusChip } from '@/shared/ui'

import { readSnapshot, type Snapshot } from './snapshot'

export default function PaperlessReview() {
  return <CandidateReview name="Paperless-ngx" read={readSnapshot} Evidence={Evidence} />
}

function Evidence({ value, onDenied }: { value: Snapshot; onDenied: () => void }) {
  const m = value.metadata
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <StatusChip tone="info">Metadata match only</StatusChip>
        <StatusChip tone="warning">Origin unproven</StatusChip>
      </div>
      <p>Signature not verified. No package, publisher or approval.</p>
      <div className="space-y-1">
        <p className="text-title-small font-semibold">PostgreSQL image index unsupported</p>
        <p>Storage layout, credentials and web access blocked.</p>
      </div>
      <SupplyEvidence image={{ app: 'paperless', metadata: m }} onDenied={onDenied} />
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(9rem,45%)),1fr))] gap-2">
        {[
          ['Russian OCR', 'Unverified · Language pack unknown'],
          ['Document intake', 'Isolated folder for disposable copies only'],
        ].map(([title, detail]) => (
          <div key={title} className="rounded-shape-panel bg-surface-container-high p-3">
            <dt className="text-title-small font-semibold">{title}</dt>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
      <div className="rounded-shape-panel bg-secondary-container p-3 text-on-secondary-container">
        <p className="text-title-small font-semibold">Recovery not tested</p>
        <p>Requires a complete export and a restore on the same version. Backup status unknown.</p>
      </div>
      <p className="text-on-surface-variant">
        Unknown: current registry, runtime, network and intake status.
      </p>
      <details>
        <summary className="cursor-pointer py-2 text-label-large text-primary">
          Technical details
        </summary>
        <p>
          Proposed only: private index, originals and archives, separate database and broker.
          Restricted export staging. LAN off. No Files, Family or Syncthing mounts.
        </p>
        <dl className="my-3 space-y-2">
          {[
            ['Published', m.publishedAt],
            ['Source', m.source],
            ['Revision', m.revision],
            ['Platform', m.platform],
          ].map(([label, text]) => (
            <div key={label}>
              <dt className="font-semibold">{label}</dt>
              <dd className="font-mono text-on-surface-variant">{text}</dd>
            </div>
          ))}
        </dl>
        {(
          [
            ['Web app', m.webserver, 'SLSA v1 linked · Statement unread'],
            ['PostgreSQL', m.db, 'Legacy index link only'],
            ['Valkey', m.broker, 'No descriptor observed'],
          ] as const
        ).map(([label, image, note]) => (
          <details key={label} className="mb-2 rounded-shape-row bg-surface-container-high p-3">
            <summary className="cursor-pointer font-semibold">
              {label} · {image.tag}
            </summary>
            <p>{note}</p>
            <dl className="mt-2 space-y-2">
              {[
                ['Repository', image.repository],
                ['Index', image.indexDigest],
                ['Manifest', image.manifestDigest],
                ['Linked digest', image.linkedDigest],
              ].map(
                ([key, digest]) =>
                  digest && (
                    <div key={key}>
                      <dt className="font-semibold">{key}</dt>
                      <dd className="font-mono">{digest}</dd>
                    </div>
                  ),
              )}
            </dl>
          </details>
        ))}
      </details>
    </>
  )
}
