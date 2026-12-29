import actionIcon from '@material-symbols/svg-400/rounded/create_new_folder.svg'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ErrorState, PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useState } from 'react'

import { fileKeys } from '@/entities/file-entry'
import { api } from '@/shared/api'
import { CommandSymbol } from '@/shared/ui/CommandSymbol'
export function CreateFolder({
  path,
  disabled,
  portal,
}: {
  path: string
  disabled: boolean
  portal: HTMLElement
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: () =>
      api.request('/directories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: [path, name].filter(Boolean).join('/') }),
      }),
    onSuccess: async () => {
      setOpen(false)
      setName('')
      await client.invalidateQueries({ queryKey: fileKeys.all })
    },
  })
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <PillButton
          disabled={disabled}
          tone="neutral"
          shape="pill"
          className="files-tool"
          aria-label="New folder"
          title="New folder"
          icon={<CommandSymbol source={actionIcon} />}
        >
          <span className="files-tool-label">New folder</span>
        </PillButton>
      </Dialog.Trigger>
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim/60" />
        <Dialog.Content
          aria-modal="true"
          className="fixed top-1/2 left-1/2 z-50 max-h-[85dvh] w-[min(90vw,440px)] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-shape-overlay bg-surface-container-high p-5 text-on-surface"
        >
          <Dialog.Title className="text-title-large">Create folder</Dialog.Title>
          <Dialog.Description>
            Folder names cannot contain slashes. Existing entries are never overwritten.
          </Dialog.Description>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              mutation.mutate()
            }}
            className="space-y-4"
          >
            <label className="block">
              Folder name
              <input
                value={name}
                maxLength={255}
                onChange={(e) => setName(e.target.value)}
                className="mt-2 w-full rounded-shape-control border border-outline bg-surface p-3 text-on-surface"
              />
            </label>
            {mutation.isError && <ErrorState message={mutation.error.message} />}
            <div className="flex flex-wrap gap-2">
              <PillButton disabled={!name || name.includes('/') || mutation.isPending}>
                Create
              </PillButton>
              <Dialog.Close asChild>
                <PillButton type="button" tone="quiet">
                  Cancel
                </PillButton>
              </Dialog.Close>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
