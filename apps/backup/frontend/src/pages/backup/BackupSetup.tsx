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

  function createPlan(event: FormEvent) {
    event.preventDefault()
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
      {mediaConfigured ? (
        <label className="grid min-w-0 gap-2">
          Destination
          <select
            className="min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
          >
            <option value="local">App storage</option>
            <option value="media">Configured backup drive</option>
          </select>
        </label>
      ) : (
        <p className="text-body-medium">Destination · App storage</p>
      )}
      <div>
        <Button tone="primary" className="rounded-shape-control" disabled={pending}>
          Save backup plan
        </Button>
      </div>
    </form>
  )
}
