import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { changeFamilyMembership, getFamilyAccounts } from './family-members'
import { type FamilyAccountsState, FamilySettings } from './FamilySettings'

/** Mounted by the Account & trust view only for a confirmed administrator.
 * The server remains the authority; no optimistic membership updates. */
export function ConnectedFamilySettings({ actorId }: { actorId: string }) {
  const members = useQuery({
    queryKey: ['family-members', actorId],
    queryFn: ({ signal }) => getFamilyAccounts(signal),
    retry: false,
    // Bind each confirmation to one completed GET, even for identical consecutive lists.
    structuralSharing: false,
    staleTime: 0,
    gcTime: 0,
  })
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const change = useMutation({
    retry: false,
    // A paused membership write must never be queued for automatic replay.
    networkMode: 'always',
    mutationFn: async ({ id, member }: { id: string; member: boolean }) => {
      try {
        await changeFamilyMembership(id, member)
      } catch (error) {
        if (mounted.current) await members.refetch()
        throw error
      }
      if (!mounted.current) return
      const read = await members.refetch()
      if (!read.isSuccess || read.fetchStatus !== 'idle') return
      const account = read.data.accounts.find((item) => item.id === id)
      if (!account || account.member !== member) return
      return account
    },
  })
  // Prevent duplicate intents in the same event turn before React renders pending.
  const inFlight = useRef(false)
  const confirmed =
    members.isSuccess && members.isFetchedAfterMount && members.fetchStatus === 'idle'
  const state: FamilyAccountsState =
    members.isError || members.fetchStatus === 'paused'
      ? {
          status: 'error',
          message: 'The current membership list is unavailable. Refresh to check it again.',
        }
      : confirmed
        ? { status: 'ready', accounts: members.data.accounts }
        : { status: 'loading' }
  const update = (id: string, member: boolean) => {
    if (inFlight.current || change.isPending || !confirmed) return
    const account = members.data.accounts.find((item) => item.id === id)
    if (!account || account.member === member) return
    inFlight.current = true
    void change
      .mutateAsync({ id, member })
      .catch(() => {
        // Visible controlled error below; never report an unsuccessful change as complete.
      })
      .finally(() => {
        inFlight.current = false
      })
  }
  const retry = () => {
    change.reset()
    void members.refetch()
  }
  return (
    <FamilySettings
      state={state}
      pending={change.isPending}
      result={
        confirmed && change.data && members.data.accounts.includes(change.data)
          ? change.data
          : undefined
      }
      error={
        change.isError || (change.isSuccess && !change.data)
          ? 'Check the current membership before trying again. Refreshing only reads the list.'
          : undefined
      }
      onRetry={retry}
      onEnroll={(id) => update(id, true)}
      onExclude={(id) => update(id, false)}
    />
  )
}
