import { Button } from '@usecloud/ui'
import { type FormEvent, useState } from 'react'

interface BackupSetupProps {
  className: string
  pending: boolean
  mediaConfigured: boolean
  onSave: (plan: { name: string; source: string; sourceKind: string; destination: string }) => void
}

export function BackupSetup({ className, pending, mediaConfigured, onSave }: BackupSetupProps) {
  const [name, setName] = useState('')
  const [source, setSource] = useState('')
  const [sourceKind, setSourceKind] = useState('file')
  const [destination, setDestination] = useState('local')
  // Require a fresh choice even if the drive reappears.
  if (!mediaConfigured && destination === 'media') setDestination('')
  const needsChoice = !destination || (destination === 'media' && !mediaConfigured)

  function createPlan(event: FormEvent) {
    event.preventDefault()
    if (needsChoice || pending || !source.trim()) return
    onSave({ name, source, sourceKind, destination })
  }

  return (
    <form className={className + ' grid gap-4'} onSubmit={createPlan}>
      <div>
        <h2 className="text-xl font-medium">Set up Backup</h2>
        <p className="mt-2">
          Protect a file or folder from shared storage in an encrypted local repository.
        </p>
      </div>
      <label className="grid min-w-0 gap-2">
        Plan name (optional)
        <input
          className="min-w-0 rounded-shape-control border border-outline bg-surface p-3"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="grid min-w-0 gap-2">
        Source type
        <select
          className="min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3"
          value={sourceKind}
          onChange={(event) => {
            setSourceKind(event.target.value)
            setSource('')
          }}
        >
          <option value="file">File</option>
          <option value="directory">Folder</option>
        </select>
      </label>
      <label className="grid min-w-0 gap-2">
        {sourceKind === 'directory'
          ? 'Folder path within shared storage'
          : 'File path within shared storage'}
        <input
          className="min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3"
          value={source}
          onChange={(event) => setSource(event.target.value)}
          placeholder={sourceKind === 'directory' ? 'Documents/Projects' : 'Documents/report.pdf'}
          required
        />
      </label>
      {/* The path is relative to shared storage, which is easy to misread as an
          absolute path; state the convention with a concrete example. */}
      <p className="text-body-small text-on-surface-variant">
        {sourceKind === 'directory'
          ? 'The path is relative to shared storage. For example, Documents/Projects is the Projects folder inside shared storage.'
          : 'The path is relative to shared storage. For example, Documents/report.pdf is the report.pdf file inside shared storage.'}
      </p>
      {mediaConfigured || needsChoice ? (
        <div className="grid min-w-0 gap-2">
          <label className="grid min-w-0 gap-2">
            Destination
            <select
              className="min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            >
              {needsChoice && (
                <option value="" disabled>
                  Choose a destination
                </option>
              )}
              <option value="local">App storage</option>
              {mediaConfigured && <option value="media">Configured backup drive</option>}
            </select>
          </label>
          {/* Explain what each destination means so the choice is informed
              rather than a bare label. */}
          <p className="text-body-small text-on-surface-variant">
            {needsChoice
              ? 'The previous drive could not be confirmed. Choose a destination again.'
              : destination === 'media'
                ? 'The configured backup drive is a dedicated drive you can reconnect later; the encrypted copy is stored on it.'
                : 'App storage keeps the encrypted copy on this server.'}
          </p>
        </div>
      ) : (
        // Without a configured drive there is no choice to make, but the
        // destination must still be stated so the user knows where the copy
        // lands instead of seeing an unexplained gap.
        <div className="grid min-w-0 gap-2">
          <span>Destination</span>
          <p className="min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3">
            App storage
          </p>
          <p className="text-body-small text-on-surface-variant">
            No backup drive is configured, so the encrypted repository stays in App storage on this
            server.
          </p>
        </div>
      )}
      {/* Preview the entered target and destination before saving so the user
          can confirm what the plan will protect and where the copy lands. */}
      {source.trim() && !needsChoice && (
        <div className="grid gap-1 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3">
          <span className="text-label-medium font-medium text-on-surface-variant">
            Will protect
          </span>
          <p className="min-w-0 [overflow-wrap:anywhere]">
            {sourceKind === 'directory' ? 'Folder' : 'File'}{' '}
            <span className="whitespace-break-spaces">{source}</span>{' '}
            {destination === 'media' ? 'on the configured backup drive' : 'in App storage'}
          </p>
        </div>
      )}
      <div>
        <Button
          tone="primary"
          className="rounded-shape-control"
          disabled={pending || needsChoice || !source.trim()}
        >
          Save backup plan
        </Button>
      </div>
    </form>
  )
}
