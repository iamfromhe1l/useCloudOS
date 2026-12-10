import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'

import { PillButton, TonalSurface } from '@/shared/ui'

function HouseholdRecoveryPreview() {
  const [example, setExample] = useState<'copy' | 'replace'>('copy')
  return (
    <section
      aria-label="Household recovery illustration"
      className="mx-auto max-w-2xl min-w-0 space-y-4"
    >
      <header className="space-y-2">
        <p className="text-label-medium text-on-surface-variant">
          Research prototype · fictional example
        </p>
        <h2 className="text-title-large font-semibold">Recover a copy alongside the original?</h2>
        <p className="text-body-medium text-on-surface-variant">
          Compare what two possible recovery choices would mean. This illustration does not access
          files, check backups, or recover anything.
        </p>
      </header>
      <TonalSurface className="space-y-3">
        <h3 className="text-title-medium font-semibold">Imagine these two versions</h3>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-shape-medium bg-surface p-3">
            <dt className="text-label-medium text-on-surface-variant">Current original</dt>
            <dd className="mt-1 text-body-medium font-medium">Holiday plans.txt</dd>
            <dd className="text-body-small text-on-surface-variant">Edited 14 October</dd>
          </div>
          <div className="rounded-shape-medium bg-surface p-3">
            <dt className="text-label-medium text-on-surface-variant">Earlier fictional copy</dt>
            <dd className="mt-1 text-body-medium font-medium">Holiday plans.txt</dd>
            <dd className="text-body-small text-on-surface-variant">Saved 10 October</dd>
          </div>
        </dl>
        <div role="group" aria-label="Choose an illustration" className="flex flex-wrap gap-2">
          <PillButton
            type="button"
            aria-pressed={example === 'copy'}
            tone={example === 'copy' ? 'primary' : 'neutral'}
            onClick={() => setExample('copy')}
          >
            Show separate copy example
          </PillButton>
          <PillButton
            type="button"
            aria-pressed={example === 'replace'}
            tone={example === 'replace' ? 'primary' : 'neutral'}
            onClick={() => setExample('replace')}
          >
            Show replacement example
          </PillButton>
        </div>
      </TonalSurface>
      <TonalSurface
        className="space-y-3"
        role="region"
        aria-label="Illustrated outcome"
        aria-live="polite"
      >
        {example === 'copy' ? (
          <>
            <h3 className="text-title-medium font-semibold">Keep both versions</h3>
            <p className="text-body-medium">
              The current original would stay unchanged. A separate copy could be compared before
              making any decision.
            </p>
            <ul className="space-y-2 text-body-medium">
              <li className="rounded-shape-medium bg-surface p-3">
                Holiday plans.txt{' '}
                <span className="block text-body-small text-on-surface-variant">
                  Current original · 14 October
                </span>
              </li>
              <li className="rounded-shape-medium bg-secondary-container p-3 text-on-secondary-container">
                Holiday plans (earlier copy).txt{' '}
                <span className="block text-body-small">Separate copy · 10 October</span>
              </li>
            </ul>
          </>
        ) : (
          <>
            <h3 className="text-title-medium font-semibold">Potentially replace the original</h3>
            <p className="text-body-medium">
              The earlier version could take the original's place. Changes made after 10 October
              might be lost.
            </p>
            <p className="rounded-shape-medium bg-error-container p-3 text-body-medium text-on-error-container">
              Risk: the current version may no longer be available.
            </p>
            <p className="rounded-shape-medium bg-surface p-3 text-body-medium">
              Holiday plans.txt{' '}
              <span className="block text-body-small text-on-surface-variant">
                Earlier version · 10 October
              </span>
            </p>
          </>
        )}
        <p className="text-body-small text-on-surface-variant">
          Illustration only. Names and dates are invented; actual recovery availability and outcomes
          are unknown.
        </p>
      </TonalSurface>
    </section>
  )
}

const meta = {
  title: 'Prototype/Household recovery illustration',
  component: HouseholdRecoveryPreview,
} satisfies Meta<typeof HouseholdRecoveryPreview>

export default meta
type Story = StoryObj<typeof meta>
export const Preview: Story = {}
