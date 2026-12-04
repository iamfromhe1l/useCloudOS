import { useQueryClient } from '@tanstack/react-query'
import { type PackageMetadata } from '@usecloud/manifest'
import { Dialog } from '@usecloud/ui/overlays'
import { useRef, useState } from 'react'

import {
  getCatalog,
  getUpdateHistory,
  inspectPackage,
  type InstalledApplication,
  updateHistoryKey,
  useApplicationRegistry,
  useAppMutation,
} from '@/entities/application'
import { ApiError } from '@/shared/api'
import { ErrorState, PillButton, Spinner } from '@/shared/ui'

import { PackageActions } from './PackageActions'
import { PackageReview } from './PackageReview'
import { describeUpdateFailure } from './update-outcome'

function pendingKey(id: string) {
  return 'usecloud:unconfirmed-update:' + id
}

export function InstallApp({ candidate }: { candidate?: PackageMetadata }) {
  const input = useRef<HTMLInputElement>(null)
  const [selected, setSelected] = useState<PackageMetadata | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const mutation = useAppMutation()
  const client = useQueryClient()
  const [checking, setChecking] = useState(false)
  const [failure, setFailure] = useState<ReturnType<typeof describeUpdateFailure>>()
  const [success, setSuccess] = useState<string>()
  const [changed, setChanged] = useState(false)
  const busy = checking || mutation.isPending
  const registry = useApplicationRegistry()
  const installedCandidate = registry.data?.applications.find(
    (app) => app.manifest.metadata.id === candidate?.manifest.metadata.id,
  )
  const sameVersion =
    installedCandidate?.manifest.metadata.version === candidate?.manifest.metadata.version &&
    !!candidate
  const [previous, setPrevious] = useState<InstalledApplication>()
  const updating = Boolean(previous)
  async function verifyUpdateState(id: string) {
    const latest = await registry.refetch({ throwOnError: true })
    const installed = latest.data?.applications.find((app) => app.manifest.metadata.id === id)
    if (!installed) throw new ApiError('', 404, 'NOT_FOUND')
    const history = await getUpdateHistory(id).catch(() => {
      throw new Error('Update history unavailable')
    })
    client.setQueryData([...updateHistoryKey, id], history)
    if (
      installed.lastError === 'Application update rollback requires administrator recovery' ||
      history.entries[0]?.result === 'recovery_required'
    ) {
      throw new ApiError('', 409, 'UPDATE_RECOVERY_REQUIRED')
    }
    if (sessionStorage.getItem(pendingKey(id))) throw new Error('Update unconfirmed')
    return installed
  }

  async function review(pkg: PackageMetadata, local: File | null) {
    mutation.reset()
    setFailure(undefined)
    setSuccess(undefined)
    setChanged(false)
    setFile(local)
    setSelected(pkg)
    const installed = registry.data?.applications.find(
      (app) => app.manifest.metadata.id === pkg.manifest.metadata.id,
    )
    setPrevious(installed)
    if (installed) {
      setChecking(true)
      try {
        setPrevious(await verifyUpdateState(pkg.manifest.metadata.id))
      } catch (err) {
        setFailure(describeUpdateFailure(err))
      } finally {
        setChecking(false)
      }
    }
  }

  async function inspect(value: File) {
    setError('')
    setInspecting(true)
    try {
      await review(await inspectPackage(value), value)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Package validation failed')
    } finally {
      setInspecting(false)
    }
  }

  async function submit() {
    if (!selected || busy) return
    const id = selected.manifest.metadata.id
    if (!updating) {
      mutation.mutate(
        {
          path: file
            ? '/api/v1/apps/install?confirm=1'
            : '/api/v1/catalog/' +
              id +
              '/install?confirm=1&digest=' +
              encodeURIComponent(selected.digest),
          method: 'POST',
          body: file ?? undefined,
        },
        {
          onSuccess: () => {
            setSelected(null)
            setFile(null)
          },
        },
      )
      return
    }
    setChecking(true)
    setFailure(undefined)
    setChanged(false)
    let submitted = false
    try {
      const installed = await verifyUpdateState(id)
      const refreshed = file
        ? await inspectPackage(file)
        : (await getCatalog()).applications.find((app) => app.manifest.metadata.id === id)
      if (
        !refreshed ||
        refreshed.manifest.metadata.version === installed.manifest.metadata.version
      ) {
        throw new ApiError('', 404, 'NOT_FOUND')
      }
      if (
        refreshed.digest !== selected.digest ||
        refreshed.trust !== selected.trust ||
        installed.digest !== previous?.digest ||
        failure
      ) {
        setSelected(refreshed)
        setPrevious(installed)
        setChanged(true)
        return
      }
      sessionStorage.setItem(pendingKey(id), '1')
      submitted = true
      await mutation.mutateAsync({
        path: file
          ? '/api/v1/apps/update?confirm=1'
          : '/api/v1/catalog/' +
            id +
            '/update?confirm=1&digest=' +
            encodeURIComponent(refreshed.digest),
        method: 'POST',
        body: file ?? undefined,
      })
      const after = await registry.refetch({ throwOnError: true })
      const applied = after.data?.applications.find((app) => app.manifest.metadata.id === id)
      if (
        applied?.manifest.metadata.version !== refreshed.manifest.metadata.version ||
        applied.digest !== refreshed.digest
      )
        throw new Error('Installed package not confirmed')
      sessionStorage.removeItem(pendingKey(id))
      setSuccess(applied.manifest.metadata.version)
    } catch (err) {
      const outcome = describeUpdateFailure(err)
      if (submitted && outcome.kind !== 'unknown' && outcome.kind !== 'recovery-required') {
        sessionStorage.removeItem(pendingKey(id))
      }
      setFailure(outcome)
    } finally {
      if (submitted) {
        void client.invalidateQueries({ queryKey: updateHistoryKey })
        void registry.refetch()
      }
      setChecking(false)
    }
  }
  return (
    <div className="relative">
      <input
        ref={input}
        type="file"
        accept=".usecloud"
        aria-label="Select application package"
        className="sr-only top-0 left-0"
        onChange={(e) => {
          const value = e.target.files?.[0]
          if (value) void inspect(value)
          e.target.value = ''
        }}
      />
      {!sameVersion && (
        <PillButton
          disabled={inspecting || busy}
          onClick={() => (candidate ? void review(candidate, null) : input.current?.click())}
        >
          {(mutation.isPending || inspecting) && <Spinner />}
          {mutation.isPending
            ? updating
              ? 'Updating…'
              : 'Installing…'
            : inspecting
              ? 'Verifying…'
              : candidate
                ? sameVersion
                  ? 'Installed'
                  : installedCandidate
                    ? 'Update'
                    : 'Install'
                : 'Install from .usecloud file'}
        </PillButton>
      )}
      {error && <ErrorState message={error} />}
      <Dialog.Root
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !busy) {
            if (failure?.kind === 'stale')
              void client.invalidateQueries({ queryKey: ['platform', 'catalog'] })
            setSelected(null)
            setFile(null)
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim/60" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[80dvh] w-[min(90vw,560px)] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-auto rounded-shape-large border border-outline-variant bg-surface-container-high p-6 text-on-surface">
            <Dialog.Title className="text-title-large font-semibold">
              {updating ? 'Update' : 'Install'} {selected?.manifest.metadata.name}
            </Dialog.Title>
            {selected && <PackageReview selected={selected} previous={previous} />}
            <PackageActions
              busy={busy}
              pending={mutation.isPending}
              updating={updating}
              success={success}
              changed={changed}
              failure={failure}
              installError={!updating ? mutation.error?.message : undefined}
              submit={submit}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
