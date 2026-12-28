import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import type { PackageMetadata } from '@usecloud/manifest'
import { expect, it } from 'vitest'

import { applicationKeys } from '@/entities/application'

import { usePackageFocus } from './use-package-focus'

const candidate: PackageMetadata = {
  manifest: {
    apiVersion: 'usecloud.io/v1',
    kind: 'App',
    metadata: {
      id: 'example',
      name: 'Example',
      version: '1.0.0',
      description: 'Synthetic example',
      author: 'Declared example',
    },
    platform: { minVersion: '0.1.0', hostVersion: 1 },
    runtime: { type: 'external' },
    frontend: { type: 'external', url: 'https://fixture.invalid/' },
    navigation: { desktop: true, dock: false, icon: 'apps', colorRole: 'primary' },
    permissions: [],
  },
  digest: 'fixture',
  trust: 'unsigned',
}

function Card({ ready }: { ready: boolean }) {
  const focus = usePackageFocus(candidate)
  return (
    <section data-catalog-app="example">
      <button data-catalog-details>Details</button>
      {ready && <a href="/settings">Manage</a>}
      <div ref={focus.root}>
        <button
          onClick={() => {
            focus.begin()
            focus.restore(new Event('close'), true)
          }}
        >
          Close
        </button>
      </div>
    </section>
  )
}

it.each([
  'confirmed',
  'role',
  'account',
  'session ended',
  'unknown',
  'denied',
  'revoked',
  'duplicate',
  'wrong digest',
  'removed',
])('checks focus ownership before a late action: %s', (reason) => {
  const client = new QueryClient()
  client.setQueryData(['session'], { role: 'admin', id: 'first' })
  const key = applicationKeys.all
  const applications =
    reason === 'duplicate'
      ? [candidate, candidate]
      : [
          {
            ...candidate,
            publisherRevoked: reason === 'revoked',
            digest: reason === 'wrong digest' ? 'other' : candidate.digest,
          },
        ]
  client.setQueryData(key, { applications })
  const view = (ready: boolean) => (
    <QueryClientProvider client={client}>
      <Card ready={ready} />
    </QueryClientProvider>
  )
  const { rerender } = render(view(false))
  fireEvent.click(screen.getByText('Close'))
  expect(screen.getByText('Details')).toHaveFocus()
  if (reason === 'role') client.setQueryData(['session'], { role: 'user', id: 'first' })
  if (reason === 'account') client.setQueryData(['session'], { role: 'admin', id: 'second' })
  if (reason === 'session ended') client.removeQueries({ queryKey: ['session'] })
  if (reason === 'unknown') void client.invalidateQueries({ queryKey: key })
  if (reason === 'denied') client.removeQueries({ queryKey: key })
  if (reason === 'removed') rerender(<button>Other</button>)
  rerender(view(true))
  expect(screen.getByText('Manage') === document.activeElement).toBe(reason === 'confirmed')
})
