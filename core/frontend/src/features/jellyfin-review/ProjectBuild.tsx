import { StatusChip } from '@/shared/ui'

import { blockerGroups, type Snapshot } from './snapshot'

export function ProjectBuild({ build }: { build: Snapshot['projectBuild'] }) {
  if (!build) return <p role="status">Project build unknown</p>
  return (
    <section
      aria-label="Project build"
      className="space-y-2 rounded-shape-panel bg-surface-container-high p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">Project build</h3>
        <StatusChip tone="warning">On hold · {build.blockers.length} blockers</StatusChip>
      </div>
      <p>No publisher, output digest or package.</p>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(8rem,45%)),1fr))] gap-2">
        {Object.entries(blockerGroups).map(([label, items]) => (
          <li
            key={label}
            className="flex items-center justify-between gap-1 rounded-shape-row bg-surface-container px-2 py-1"
          >
            <span>{label}</span>
            <strong className="text-on-surface-variant">{items.length}</strong>
          </li>
        ))}
      </ul>
      <details>
        <summary className="cursor-pointer font-semibold">Build sources</summary>
        <p className="my-2">
          Separate proposal. The official image digest and date do not apply. Origin is unproven.
        </p>
        <dl className="space-y-2">
          {[
            ['Candidate', build.candidate],
            ['Platform', build.platform],
            ['Server', build.server],
            ['Web client', build.web],
            ['Packaging', build.packaging],
            ['Dockerfile', build.dockerfile],
            ...Object.entries(blockerGroups).map(([label, items]) => [label, items.join(', ')]),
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
    </section>
  )
}
