import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { PackageMetadata } from '@usecloud/manifest'
import { Dialog } from '@usecloud/ui/overlays'
import { useState } from 'react'

import type { InstalledApplication, useAppMutation } from '@/entities/application'
import { ApiError } from '@/shared/api'

import { clearReference, installKey, pendingInstall, reserveReference } from './install-attempt'
import { InstallReceipt } from './InstallReceipt'

export function useFirstInstall(
  mutation: ReturnType<typeof useAppMutation>,
  selected: PackageMetadata | null,
) {
  const client = useQueryClient()
  const session = client.getQueryData<{ id: string; role: string }>(['session'])
  const actor = session?.role === 'admin' ? session.id : undefined
  // Namespace references without persisting the account ID or a session token.
  const scope = useQuery({
    queryKey: ['platform', 'install-scope', actor],
    enabled: !!actor,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const bytes = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode('install:' + actor),
      )
      return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join(
        '',
      )
    },
  })
  const keyFor = (id: string) =>
    installKey(actor && scope.data ? { role: 'admin', id: scope.data } : undefined, id)
  const [receipt, setReceipt] = useState<string>()
  const [confirmed, setConfirmed] = useState(false)
  function review(id: string) {
    const key = keyFor(id)
    const pending = key && pendingInstall(key) ? key : undefined
    setConfirmed(false)
    setReceipt(pending)
    return !!pending
  }
  async function submit(pkg: PackageMetadata, file: File | null) {
    const id = pkg.manifest.metadata.id
    const key = keyFor(id)
    if (!key) return false
    try {
      const ref = reserveReference(key, pkg.digest, pkg.manifest.metadata.version)
      if (ref) {
        const query = new URLSearchParams({
          confirm: '1',
          digest: ref.digest,
          attempt: ref.attempt,
        })
        const installed = (await mutation.mutateAsync({
          path: (file ? '/api/v1/apps/install?' : '/api/v1/catalog/' + id + '/install?') + query,
          method: 'POST',
          body: file ?? undefined,
        })) as InstalledApplication
        if (
          installed?.digest === ref.digest &&
          installed.manifest.metadata.id === id &&
          installed.manifest.metadata.version === ref.version
        ) {
          clearReference(key, ref)
          return true
        }
      }
    } catch {
      // An interrupted response cannot establish whether registration committed.
    }
    setReceipt(key)
    return false
  }
  const id = selected?.manifest.metadata.id
  const content = !id ? null : !keyFor(id) ? (
    <>
      <Dialog.Description className="overflow-auto">
        {actor
          ? 'The installation reference is unavailable. Reopen this review in a secure connection.'
          : 'An administrator must review installations.'}
      </Dialog.Description>
      <Dialog.Close>Close</Dialog.Close>
    </>
  ) : receipt && receipt === keyFor(id) ? (
    <InstallReceipt
      key={receipt}
      storageKey={receipt}
      unavailable={mutation.error instanceof ApiError && mutation.error.status === 503}
      id={id}
      onConfirmed={() => setConfirmed(true)}
    />
  ) : null
  return {
    preparing: !!actor && scope.isPending,
    review,
    submit,
    content,
    confirmed,
    receipt,
    pending: (id: string) => pendingInstall(keyFor(id)),
  }
}
