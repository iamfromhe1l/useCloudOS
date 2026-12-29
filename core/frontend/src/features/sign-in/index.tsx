import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'

import { request } from '@/shared/api'
import { ErrorState, Icon, PillButton, Spinner, TextField } from '@/shared/ui'

import { ConnectionGate } from './ConnectionGate'
export function SessionGate({ children }: { children: (connected: boolean) => ReactNode }) {
  return <ConnectionGate signIn={<SignIn />}>{children}</ConnectionGate>
}
function SignIn() {
  const [username, setUsername] = useState('owner')
  const [password, setPassword] = useState('')
  const client = useQueryClient()
  const login = useMutation({
    mutationFn: () =>
      request('/api/v1/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['session'] })
    },
  })
  return (
    <main className="grid min-h-dvh grid-cols-1 place-items-center p-[clamp(0.375rem,calc(15vw-1.125rem),1.25rem)]">
      <section className="w-full max-w-sm min-w-0 space-y-7 rounded-shape-extra-large border border-outline-variant bg-surface-container-low px-[clamp(0.625rem,calc(20vw-1.375rem),1.75rem)] py-7 wrap-anywhere shadow-[var(--elevation-window)] sm:p-8">
        <header>
          <span className="mb-4 grid size-14 place-items-center rounded-shape-large bg-primary-container text-on-primary-container">
            <Icon name="cloud" className="size-9" />
          </span>
          <p className="mb-2 text-label-large text-on-surface-variant">useCloudOS</p>
          <h1 className="text-headline-small font-semibold">Welcome home</h1>
          <p className="mt-2 text-body-small text-on-surface-variant">
            Sign in to your personal cloud
          </p>
        </header>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            login.mutate()
          }}
        >
          <TextField
            label="Username"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <PillButton
            className="w-full"
            tone="primary"
            disabled={login.isPending || !username || !password}
            type="submit"
            aria-busy={login.isPending}
          >
            {login.isPending && <Spinner />} {login.isPending ? 'Signing in…' : 'Sign in'}
          </PillButton>
          {login.isError && (
            <ErrorState
              title="Could not sign in"
              message="Check your username and password, then try again."
            />
          )}
        </form>
        <details className="text-body-small text-on-surface-variant">
          <summary className="min-h-11 cursor-pointer py-3">First sign-in</summary>
          <p>
            Use the owner credentials provided during local setup. For an existing cloud, ask its
            owner for your account details.
          </p>
        </details>
      </section>
    </main>
  )
}
