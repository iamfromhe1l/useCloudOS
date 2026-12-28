import { useQueryClient } from '@tanstack/react-query'
import type { PackageMetadata } from '@usecloud/manifest'
import { useLayoutEffect, useRef } from 'react'

import { applicationKeys, type InstalledApplication } from '@/entities/application'

export function usePackageFocus(candidate?: PackageMetadata) {
  const client = useQueryClient()
  const root = useRef<HTMLDivElement>(null)
  const installed = useRef<Pick<PackageMetadata, 'manifest' | 'digest'> | undefined>(undefined)
  function confirm(pkg: Pick<PackageMetadata, 'manifest' | 'digest'>) {
    installed.current = pkg
  }
  const session = () => client.getQueryState<{ id: string; role: string }>(['session'])
  const reviewed = useRef<ReturnType<typeof session>>(undefined)
  const pending = useRef<{ check: () => void; cancel: () => void } | null>(null)

  function begin() {
    pending.current?.cancel()
    installed.current = undefined
    reviewed.current = session()
  }

  // The card and this trigger commit together when registry observers catch up.
  useLayoutEffect(() => {
    pending.current?.check()
  })
  useLayoutEffect(() => () => pending.current?.cancel(), [candidate?.digest, client])

  function restore(event: Event, receiptConfirmed: boolean) {
    event.preventDefault()
    const node = root.current
    if (!node || !node.isConnected) return
    const active = document.activeElement
    if (
      active &&
      active !== document.body &&
      !(event.target instanceof Node && event.target.contains(active))
    )
      return
    const actor = session()
    if (
      !actor ||
      actor.status !== 'success' ||
      actor.data?.role !== 'admin' ||
      actor.data !== reviewed.current?.data
    )
      return
    const trigger = node.querySelector('button')
    // Updates may have reviewed a newer digest than the original catalog card.
    const pkg = receiptConfirmed ? candidate : installed.current
    if (!candidate || !pkg || candidate.manifest.metadata.id !== pkg.manifest.metadata.id) {
      trigger?.focus()
      return
    }
    const action = () => node.parentElement?.querySelector<HTMLAnchorElement>(':scope > a[href]')
    const card = node.closest<HTMLElement>('[data-catalog-app]')
    const details = card?.querySelector<HTMLButtonElement>('[data-catalog-details]')
    const registry = client.getQueryState<{ applications: InstalledApplication[] }>(
      applicationKeys.all,
    )
    const matches = registry?.data?.applications.filter(
      (app) => app.manifest.metadata.id === candidate.manifest.metadata.id,
    )
    const confirmed =
      registry?.status === 'success' &&
      registry.fetchStatus === 'idle' &&
      !registry.isInvalidated &&
      matches?.length === 1 &&
      matches[0] &&
      !matches[0].publisherRevoked &&
      matches[0].digest === pkg.digest &&
      matches[0].manifest.metadata.version === pkg.manifest.metadata.version
    const link = action()
    if (confirmed && link && !link.closest('[hidden],[inert]')) {
      link.focus()
      return
    }
    if (!confirmed || !card || link) {
      const fallback = details ?? trigger
      fallback?.focus()
      return
    }
    // The detail screen has no Details button and its Install button disappears.
    const owner = details ?? card
    const temporary = owner === card && !card.hasAttribute('tabindex')
    if (temporary) owner.tabIndex = -1
    owner.focus()
    if (document.activeElement !== owner) return cancel()

    // A single blur relinquishes ownership, even if the user tabs back.
    function cancel() {
      owner.removeEventListener('blur', cancel)
      if (temporary) owner.removeAttribute('tabindex')
      pending.current = null
    }
    owner.addEventListener('blur', cancel)
    pending.current = {
      cancel,
      check() {
        if (
          session() !== actor ||
          client.getQueryState(applicationKeys.all) !== registry ||
          document.activeElement !== owner ||
          !node.isConnected
        )
          return cancel()
        const next = action()
        if (!next) return
        cancel()
        if (!next.closest('[hidden],[inert]')) next.focus()
      },
    }
  }
  return { root, begin, confirm, restore }
}
