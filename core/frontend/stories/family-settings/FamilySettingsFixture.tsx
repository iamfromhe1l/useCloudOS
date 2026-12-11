import { useState } from 'react'

import {
  type FamilyAccount,
  type FamilyAccountsState,
  FamilySettings,
} from '@/features/family-settings'
import { SegmentedControl } from '@/shared/ui/selection'

const scenarios = [
  { value: 'ready', label: 'Ready' },
  { value: 'loading', label: 'Waiting' },
  { value: 'unavailable', label: 'Unavailable' },
  { value: 'empty', label: 'Empty' },
  { value: 'failure', label: 'Change error' },
] as const
type Scenario = (typeof scenarios)[number]['value']
const examples: FamilyAccount[] = [
  { id: 'river', name: 'River Example', member: true },
  { id: 'sam', name: 'Sam Example', member: false },
]
export function FamilySettingsFixture() {
  const [scenario, setScenario] = useState<Scenario>('ready')
  const [accounts, setAccounts] = useState(examples)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const state: FamilyAccountsState =
    scenario === 'loading'
      ? { status: 'loading' }
      : scenario === 'unavailable'
        ? { status: 'error', message: 'The fictional account list is unavailable.' }
        : { status: 'ready', accounts: scenario === 'empty' ? [] : accounts }
  const change = (id: string, member: boolean) => {
    setError(undefined)
    setPending(true)
    setTimeout(() => {
      if (scenario === 'failure')
        setError('The fictional change was not confirmed; the displayed list is unchanged.')
      else
        setAccounts((old) =>
          old.map((account) => (account.id === id ? { ...account, member } : account)),
        )
      setPending(false)
    }, 150)
  }
  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      <aside
        aria-label="Synthetic fixture controls"
        className="mx-auto max-w-4xl space-y-2 border-b border-outline-variant p-4 sm:p-6"
      >
        <p className="text-label-large">
          Fictional accounts only · no real membership or permissions change
        </p>
        <SegmentedControl
          label="Fixture state"
          options={scenarios}
          value={scenario}
          onChange={(next) => {
            setScenario(next)
            setError(undefined)
          }}
        />
      </aside>
      <FamilySettings
        state={state}
        pending={pending}
        error={error}
        onRetry={() => {
          setScenario('ready')
          setError(undefined)
        }}
        onEnroll={(id) => change(id, true)}
        onExclude={(id) => change(id, false)}
      />
    </div>
  )
}
