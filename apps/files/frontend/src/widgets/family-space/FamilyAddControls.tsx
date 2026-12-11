import { ErrorState, LoadingState, PillButton, TextField, TonalSurface } from '@usecloud/ui'
import { useId, useState } from 'react'

import type { ContentChange } from './types'

export function ContentOutcome({ change }: { change: ContentChange }) {
  if (change.status === 'pending') return <LoadingState message="Waiting for confirmation…" />
  if (change.status === 'error')
    return <ErrorState title="Change not confirmed" message={change.message} />
  if (change.status === 'success')
    return (
      <p role="status" className="text-body-small">
        {change.message}
      </p>
    )
  return null
}

export function FamilyAddControls({
  personal,
  change,
  create,
  upload,
}: {
  personal?: boolean
  change: ContentChange
  create: (name: string) => void
  upload?: (file: File) => void
}) {
  const [name, setName] = useState('')
  const [file, setFile] = useState<File>()
  const fileId = useId()
  const pending = change.status === 'pending'
  return (
    <TonalSurface className="space-y-3">
      <h4 className="text-title-medium">
        {personal ? 'Create a personal folder' : 'Add to this folder'}
      </h4>
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!pending && name.trim()) create(name.trim())
        }}
      >
        <TextField
          label="Folder name"
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
        />
        <PillButton type="submit" disabled={pending || !name.trim()}>
          Create folder
        </PillButton>
      </form>
      {upload && (
        <div className="space-y-2">
          <label htmlFor={fileId} className="block text-label-large">
            Choose a new file
          </label>
          <input
            id={fileId}
            type="file"
            disabled={pending}
            className="block w-full min-w-0 text-body-small file:mr-2 file:rounded-shape-medium file:border-0 file:bg-secondary-container file:px-3 file:py-2 file:text-on-secondary-container"
            onChange={(event) => setFile(event.currentTarget.files?.[0])}
          />
          <PillButton
            disabled={pending || !file}
            onClick={() => {
              if (file && !pending) upload(file)
            }}
          >
            Upload new file
          </PillButton>
          <p className="text-body-small text-on-surface-variant">
            New files only. Existing files are not overwritten.
          </p>
        </div>
      )}
    </TonalSurface>
  )
}
