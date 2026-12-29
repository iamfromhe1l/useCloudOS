import { Button, SelectField, TextField } from '@usecloud/ui'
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
    <form className={className + ' @container grid gap-4'} onSubmit={createPlan}>
      <div>
        <h2 className="text-title-large font-semibold">Set up Backup</h2>
        <p className="mt-1 text-body-medium text-on-surface-variant">
          Back up a Shared file or folder to encrypted local storage.
        </p>
      </div>
      <div className="grid min-w-0 gap-3 @min-[34rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <TextField
          variant="filled"
          label="Plan name (optional)"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />

        <SelectField
          label="Source type"
          value={sourceKind}
          onChange={(event) => {
            setSourceKind(event.target.value)
            setSource('')
          }}
        >
          <option value="file">File</option>
          <option value="directory">Folder</option>
        </SelectField>
      </div>

      <TextField
        variant="filled"
        label={
          sourceKind === 'directory'
            ? 'Folder path within shared storage'
            : 'File path within shared storage'
        }
        value={source}
        onChange={(event) => setSource(event.target.value)}
        hint={
          sourceKind === 'directory'
            ? 'The path is relative to shared storage. For example, Documents/Projects is the Projects folder inside shared storage.'
            : 'The path is relative to shared storage. For example, Documents/report.pdf is the report.pdf file inside shared storage.'
        }
        placeholder={sourceKind === 'directory' ? 'Documents/Projects' : 'Documents/report.pdf'}
        required
      />

      {mediaConfigured || needsChoice ? (
        <div className="grid min-w-0 gap-2">
          <SelectField
            label="Destination"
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
          </SelectField>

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
          <p className="min-w-0 rounded-shape-panel bg-secondary-container p-3 text-on-secondary-container">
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
        <div className="grid gap-1 rounded-shape-panel bg-secondary-container p-3 text-on-secondary-container">
          <span className="text-label-medium font-medium">Will protect</span>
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

          disabled={pending || needsChoice || !source.trim()}
        >
          Save backup plan
        </Button>
      </div>
    </form>
  )
}
