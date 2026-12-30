import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { ApiError, request } from '@/shared/api'
import { ErrorState, PillButton, TonalSurface } from '@/shared/ui'

import { type Publisher } from './impact'
import { Revocation } from './Revocation'

export function PublisherTrust() {
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
    enabled: false,
  })
  if (!session.isSuccess || session.data.role !== 'admin' || !session.data.id) return null
  return <TrustPanel key={session.data.id} id={session.data.id} />
}
function TrustPanel({ id }: { id: string }) {
  const query = useQuery({
    queryKey: ['publishers', id],
    retry: false,
    gcTime: 0,
    queryFn: ({ signal }) =>
      request<{ publishers: Publisher[] }>('/api/v1/publishers', {
        signal,
        cache: 'no-store',
      }),
  })
  const [denied, setDenied] = useState(false)
  const [input, setInput] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: (body: string) =>
      request<void>('/api/v1/publishers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      }),
    onSuccess: async () => {
      setInput('')
      setConfirmed(false)
      await client.invalidateQueries({ queryKey: ['publishers'] })
      await client.invalidateQueries({ queryKey: ['platform'] })
    },
  })
  if (denied || (query.error instanceof ApiError && [401, 403].includes(query.error.status)))
    return <p>Publisher management requires administrator access.</p>
  return (
    <section className="space-y-3">
      <h3 className="text-title-medium">Publisher trust</h3>
      <p className="text-body-small">
        Trusting a key allows its native and embedded code to run. Verify its full fingerprint
        through an independent trusted channel. A valid signature alone is not verification.
      </p>
      {query.isError && (
        <p role="status">Publisher list unavailable. Refresh before making further changes.</p>
      )}
      {query.data && (
        <TonalSurface className="py-0">
          <ul className="divide-y divide-outline-variant">
            {query.data?.publishers.map((p) => (
              <li key={p.keyId} className="min-w-0 space-y-2 py-3 wrap-anywhere">
                <Revocation
                  publisher={p}
                  stale={query.isError}
                  onDenied={() => setDenied(true)}
                  disabled={mutation.isPending || query.isError}
                />
              </li>
            ))}
          </ul>
        </TonalSurface>
      )}
      <TonalSurface className="space-y-3">
        <label className="block min-w-0 space-y-2">
          <span>Public publisher record (JSON, never a private key)</span>
          <textarea
            className="text-mono-small min-h-28 w-full rounded-shape-small border border-outline bg-surface p-3"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={'{"keyId":"…","publicKey":"…","publisherId":"…","name":"…"}'}
          />
        </label>
        <label className="flex min-w-0 items-start gap-2 wrap-anywhere">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          I verified this fingerprint and trust this publisher's code
        </label>
        <PillButton
          disabled={query.isError || !confirmed || !input || mutation.isPending}
          onClick={() => mutation.mutate(input)}
        >
          Trust publisher key
        </PillButton>
      </TonalSurface>
      {mutation.isError && <ErrorState message={mutation.error.message} />}
    </section>
  )
}
