import { lazy, Suspense, useState } from 'react'

import { upstreamProjects } from '@/features/catalog-recipes'
import { Icon, StatusChip } from '@/shared/ui'

const JellyfinReview = lazy(() => import('@/features/jellyfin-review'))
const SyncthingReview = lazy(() => import('@/features/syncthing-review'))
export function UpstreamProjects({ candidateReview }: { candidateReview?: boolean | undefined }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  return (
    <section aria-label="Upstream projects" className="space-y-3 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-title-medium font-semibold">Explore projects</h3>
        <StatusChip tone="warning">Not ready to install</StatusChip>
      </div>
      <p className="text-body-small text-on-surface-variant">
        Local release notes. No apps are installed from this list.
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] items-start gap-2">
        {upstreamProjects.map((project) => {
          const Review =
            project.name === 'Jellyfin'
              ? JellyfinReview
              : project.name === 'Syncthing'
                ? SyncthingReview
                : null
          const source = 'https://github.com/' + project.repository
          return (
            <details
              key={source}
              onToggle={
                Review
                  ? (e) => {
                      const open = e.currentTarget.open
                      setExpanded((prev) => ({ ...prev, [source]: open }))
                    }
                  : undefined
              }
              className="group rounded-shape-row bg-surface-container-high"
            >
              <summary className="flex cursor-pointer list-none items-center gap-3 rounded-shape-row p-3 hover:bg-surface-container-highest focus-visible:outline-2 focus-visible:outline-primary">
                <span className="grid size-10 shrink-0 place-items-center rounded-shape-pill bg-secondary-container text-on-secondary-container [@media(max-width:300px)]:hidden">
                  <Icon name={project.icon} className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-title-small font-semibold">{project.name}</span>
                    <span className="text-label-medium text-primary">{project.tag}</span>
                  </span>
                  <span className="block text-body-small text-on-surface-variant">
                    {project.task}
                  </span>
                </span>
                <Icon
                  name="chevronRight"
                  className="size-5 shrink-0 group-open:rotate-90 motion-safe:transition-transform"
                />
              </summary>
              <div className="space-y-2 px-3 pb-3 text-body-small">
                <p className="font-semibold text-on-surface">{project.blocker}</p>
                {candidateReview && expanded[source] && Review && (
                  <Suspense fallback={<span role="status">Loading…</span>}>
                    <Review />
                  </Suspense>
                )}
                <dl className="space-y-2 text-on-surface-variant">
                  {[
                    ['Storage', project.storage],
                    ['Services', project.services],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-label-medium font-semibold text-on-surface">{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-label-medium text-on-surface-variant">
                  Official sources · GitHub
                </p>
                <div className="flex flex-wrap gap-x-4">
                  {[
                    ['Source', '/tree/' + project.tag],
                    ['Release', '/releases/tag/' + project.tag],
                    [project.license, '/blob/' + project.tag + '/LICENSE'],
                  ].map(([label, path]) => (
                    <a
                      key={path}
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
                      href={source + path}
                      referrerPolicy="no-referrer"
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={project.name + ' ' + label + ' on GitHub (new tab)'}
                    >
                      {label}
                    </a>
                  ))}
                </div>
              </div>
            </details>
          )
        })}
      </div>
    </section>
  )
}
