import type { CopyResult, CopyTarget } from './batch-copy'
const outcome: Record<CopyResult, string> = {
  pending: 'Not started',
  unchecked: 'Not started: could not check write access',
  copied: 'Copied',
  conflict: 'Skipped: name already exists',
  unavailable: 'Skipped: source or folder unavailable',
  rejected: 'Not copied: request rejected',
  unconfirmed: 'Outcome unknown: check the folder before trying again',
}

export function CopyResults({
  targets,
  results,
}: {
  targets: CopyTarget[]
  results: CopyResult[]
}) {
  return (
    <ul aria-label="Files to duplicate" className="shrink-0 divide-y divide-outline-variant">
      {targets.map(({ source, label, name, folder }, index) => (
        <li key={source} className="space-y-1 py-2 text-body-small wrap-anywhere">
          {folder !== undefined ? (
            <>
              <p>From: Shared storage / {source}</p>
              <p>
                To: Shared storage / {folder ? folder + '/' : ''}
                {name}
              </p>
            </>
          ) : (
            <>
              <p>{label}</p>
              <p className="text-on-surface-variant">Copy as: {name}</p>
            </>
          )}
          {results.length > 0 && <p>{outcome[results[index] ?? 'pending']}</p>}
        </li>
      ))}
    </ul>
  )
}
