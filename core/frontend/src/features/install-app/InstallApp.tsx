import { useQueryClient } from '@tanstack/react-query'
import { type PackageMetadata } from '@usecloud/manifest'
import { Dialog } from '@usecloud/ui/overlays'
import { useState } from 'react'

import {
  getCatalog,
  inspectPackage,
  type InstalledApplication,
  updateHistoryKey,
  useApplicationRegistry,
  useAppMutation,
} from '@/entities/application'
import { ApiError } from '@/shared/api'
import { ErrorState } from '@/shared/ui'

import { PackageActions } from './PackageActions'
import { PackageReview } from './PackageReview'
import { PackageTrigger } from './PackageTrigger'
import { checkAttempt, clearUpdate, hasPendingUpdate, startUpdate } from './update-attempt'
import { describeUpdateFailure } from './update-outcome'
import { useFirstInstall } from './use-first-install'
import { usePackageFocus } from './use-package-focus'

export function InstallApp({ candidate }: { candidate?: PackageMetadata }) {
  const focus = usePackageFocus(candidate)
  const [selected, setSelected] = useState<PackageMetadata | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const mutation = useAppMutation()
  const client = useQueryClient()
  const first = useFirstInstall(mutation, selected)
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
  const unresolved = selected && hasPendingUpdate(selected.manifest.metadata.id)
  async function readInstalled(id: string) {
    const latest = await registry.refetch({ throwOnError: true })
    return latest.data?.applications.find((app) => app.manifest.metadata.id === id)
  }
  async function verifyUpdateState(id: string) {
    const installed = await readInstalled(id)
    if (!installed) throw new ApiError('', 404, 'NOT_FOUND')
    if (installed.lastError === 'Application update rollback requires administrator recovery') {
      throw new ApiError('', 409, 'UPDATE_RECOVERY_REQUIRED')
    }
    if (hasPendingUpdate(id) || !installed.updateSnapshot) throw new Error('Update unconfirmed')
    return installed
  }

  async function reconcile() {
    if (!selected || busy) return
    const id = selected.manifest.metadata.id
    setChecking(true)
    try {
      const installed = await readInstalled(id)
      const result = await checkAttempt(id, installed)
      if (result === 'success' && installed) {
        clearUpdate(id)
        setFailure(undefined)
        focus.confirm(installed)
        setSuccess(installed.manifest.metadata.version)
      } else if (result !== 'unknown') {
        if (result !== 'recovery_required') clearUpdate(id)
        setFailure(describeUpdateFailure(new ApiError('', 409, 'UPDATE_' + result.toUpperCase())))
      }
    } catch {
      setFailure(describeUpdateFailure(undefined))
    } finally {
      setChecking(false)
    }
  }

  async function review(pkg: PackageMetadata, local: File | null) {
    focus.begin()
    mutation.reset()
    setFailure(undefined)
    setSuccess(undefined)
    setChanged(false)
    setFile(local)
    setSelected(pkg)
    const installed = registry.data?.applications.find(
      (app) => app.manifest.metadata.id === pkg.manifest.metadata.id,
    )
    setPrevious(undefined)
    if (first.review(pkg.manifest.metadata.id)) return
    if (installed) {
      setPrevious(installed)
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
      if (!unresolved && (await first.submit(selected, file))) {
        focus.confirm(selected)
        setSelected(null)
        setFile(null)
      }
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
        installed.updateSnapshot !== previous?.updateSnapshot ||
        failure
      ) {
        setSelected(refreshed)
        setPrevious(installed)
        setChanged(true)
        return
      }
      const attempt = startUpdate(id, refreshed.digest, installed.updateSnapshot)
      const query = new URLSearchParams({
        confirm: '1',
        expectedSnapshot: installed.updateSnapshot,
        attempt,
      })
      if (!file) query.set('digest', refreshed.digest)
      submitted = true
      await mutation.mutateAsync({
        path: (file ? '/api/v1/apps/update?' : '/api/v1/catalog/' + id + '/update?') + query,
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
      clearUpdate(id)
      focus.confirm(applied)
      setSuccess(applied.manifest.metadata.version)
    } catch (err) {
      const outcome = describeUpdateFailure(err)
      if (submitted && outcome.kind !== 'unknown' && outcome.kind !== 'recovery-required') {
        clearUpdate(id)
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
    <div className="relative" ref={focus.root}>
      <PackageTrigger
        candidate={candidate}
        pendingInstall={!!candidate && first.pending(candidate.manifest.metadata.id)}
        installed={Boolean(installedCandidate)}
        sameVersion={sameVersion}
        busy={busy || first.preparing}
        inspecting={inspecting}
        onInspect={inspect}
        onReview={review}
      />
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
          <Dialog.Overlay className="uc-dialog-backdrop" />
          <Dialog.Content
            onCloseAutoFocus={(event) => focus.restore(event, first.confirmed)}
            className="uc-dialog-frame fixed top-1/2 left-1/2 z-[101] max-h-[94dvh] w-[min(94vw,38rem)] -translate-x-1/2 -translate-y-1/2 grid-rows-[auto_minmax(0,1fr)_auto] gap-2! overflow-auto rounded-shape-overlay bg-surface-container wrap-anywhere text-on-surface [--dialog-inset:clamp(0.5rem,3vw,1.25rem)]"
          >
            <Dialog.Title className="max-h-[20dvh] overflow-auto text-title-large font-semibold sm:text-headline-small">
              {first.receipt ? 'Installation check' : updating ? 'Update' : 'Install'}{' '}
              {selected?.manifest.metadata.name}
            </Dialog.Title>
            {(!updating && first.content) || (
              <PackageActions
                busy={busy}
                pending={mutation.isPending}
                updating={updating}
                success={success}
                changed={changed}
                failure={failure}
                submit={submit}
                reconcile={unresolved ? reconcile : undefined}
              >
                {selected && (
                  <PackageReview selected={selected} previous={previous} local={!!file} />
                )}
              </PackageActions>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
