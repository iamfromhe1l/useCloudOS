import { ApiError } from '@usecloud/app-sdk'
import { ErrorState, Icon, PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import { api } from '@/shared/api'

const encoder = new TextEncoder()

function validFolderPath(path: string) {
  if (!path) return true
  return (
    !['\\', '%', '\0', '\r', '\n'].some((character) => path.includes(character)) &&
    encoder.encode(path).length <= 4096 &&
    path
      .split('/')
      .every(
        (part) =>
          part !== '' &&
          part !== '.' &&
          part !== '..' &&
          !part.startsWith('.upload-') &&
          encoder.encode(part).length <= 255,
      )
  )
}

export function GoToFolder({
  portal,
  navigate,
}: {
  portal: HTMLElement
  navigate: (path: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [path, setPath] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const check = useRef<AbortController | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => () => check.current?.abort(), [])

  function changeOpen(next: boolean) {
    check.current?.abort()
    check.current = null
    setPending(false)
    setPath('')
    setError('')
    setOpen(next)
  }

  async function submit() {
    if (check.current) return
    if (!validFolderPath(path)) {
      setError('Enter a folder path relative to Shared storage, such as Projects/Reports.')
      input.current?.focus()
      return
    }
    const controller = new AbortController()
    check.current = controller
    setError('')
    setPending(true)
    try {
      const query = new URLSearchParams({ path, limit: '1' }).toString().replaceAll('.', '%2E')
      await api.request('/entries?' + query, { signal: controller.signal })
      if (controller.signal.aborted) return
      changeOpen(false)
      navigate(path)
    } catch (reason) {
      if (controller.signal.aborted) return
      if (reason instanceof ApiError && (reason.status === 403 || reason.status === 404)) {
        setError('That folder does not exist or is not accessible.')
      } else {
        setError('Could not open that folder. Check the path and try again.')
      }
      input.current?.focus()
    } finally {
      if (check.current === controller) {
        check.current = null
        setPending(false)
      }
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild>
        <PillButton
          ref={trigger}
          iconOnly
          tone="quiet"
          aria-label="Go to folder"
          title="Go to folder"
        >
          <Icon name="folder" className="size-5" />
        </PillButton>
      </Dialog.Trigger>
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-100 max-h-[85dvh] w-[min(90vw,440px)] -translate-x-1/2 -translate-y-1/2 space-y-3 overflow-y-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-5 text-on-surface"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            input.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            trigger.current?.focus()
          }}
        >
          <Dialog.Title className="text-title-large">Go to folder</Dialog.Title>
          <Dialog.Description className="text-body-medium text-on-surface-variant">
            Enter a path within Shared storage. Leave it empty to open Shared storage.
          </Dialog.Description>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <label className="block text-body-medium">
              Folder path
              <input
                ref={input}
                value={path}
                readOnly={pending}
                maxLength={4096}
                placeholder="Projects/Reports"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={Boolean(error)}
                onChange={(event) => {
                  setPath(event.target.value)
                  setError('')
                }}
                className="mt-2 w-full rounded-shape-control border border-outline bg-surface p-3 text-on-surface"
              />
            </label>
            {error && <ErrorState message={error} />}
            <div className="flex flex-wrap justify-end gap-2">
              <Dialog.Close asChild>
                <PillButton type="button" tone="quiet">
                  Cancel
                </PillButton>
              </Dialog.Close>
              <PillButton type="submit" disabled={pending}>
                {pending ? 'Opening…' : 'Open folder'}
              </PillButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
