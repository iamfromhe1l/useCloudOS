import { CandidateReview } from '@/entities/store-candidate'
import { StatusChip } from '@/shared/ui'

import { readSnapshot, type Snapshot } from './snapshot'

export default function MemosReview() {
  return <CandidateReview name="Memos" read={readSnapshot} Evidence={Evidence} />
}

function Evidence({ value }: { value: Snapshot }) {
  const m = value.metadata
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <StatusChip tone="info">Metadata match only</StatusChip>
        <StatusChip tone="warning">Origin unproven</StatusChip>
      </div>
      <p>Signature not verified. No package, publisher or approval.</p>
      <div className="space-y-1 rounded-shape-panel bg-surface-container-high p-3 [@media(max-width:320px)]:-mx-2 [@media(max-width:320px)]:p-2">
        <p className="text-title-small font-semibold">Why it’s blocked</p>
        <ul className="list-disc ps-4">
          <li>
            Private storage at <bdi className="font-mono">{value.proposed.dataTarget}</bdi> is
            unsupported.
          </li>
          <li>Startup permissions are unverified.</li>
        </ul>
      </div>
      <p>
        <strong>Proposed setup</strong> · Private SQLite data and a separate Memos login. No Shared
        or Family mounts.
      </p>
      <p className="text-on-surface-variant">
        Runtime, network and backup unknown. Recovery untested.
      </p>
      <details>
        <summary className="cursor-pointer py-2 text-label-large text-primary">
          Technical details
        </summary>
        <p>
          One proposed service on port {value.proposed.port}. LAN and outbound access off by
          default.
        </p>
        <p>SLSA descriptor linked. Statement unread.</p>
        <dl className="my-3 space-y-2">
          {[
            ['Published', m.publishedAt],
            ['Image', m.repository + ':' + m.tag],
            ['Platform', m.platform],
            ['Index', m.indexDigest],
            ['Manifest', m.manifestDigest],
            ['Linked descriptor', m.linkedDigest],
          ].map(([label, text]) => (
            <div key={label}>
              <dt className="font-semibold">{label}</dt>
              <dd className="font-mono">{text}</dd>
            </div>
          ))}
          <div>
            <dt className="font-semibold">Source revision · {m.license}</dt>
            <dd>
              <a
                className="font-mono text-primary underline"
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                href={m.source + '/tree/' + m.revision}
              >
                {m.revision}
              </a>
            </dd>
          </div>
        </dl>
      </details>
    </>
  )
}
