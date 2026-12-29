import { useState } from 'react'

import { PillButton, StatusChip, TextField } from '@/shared/ui'

import { type Entry, type Target, validTarget } from './model'

export function Selector({
  screen,
  choose,
}: {
  screen: { rows: Entry[]; partial: boolean }
  choose: (target: Target) => void
}) {
  const [invalid, setInvalid] = useState(false)
  return (
    <>
      <form
        className="space-y-3 rounded-shape-panel bg-surface-container p-3"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const target = { app: String(form.get('app')), version: String(form.get('version')) }
          if (validTarget(target)) choose(target)
          else setInvalid(true)
        }}
      >
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
          <TextField label="App ID" name="app" required autoCapitalize="none" spellCheck={false} />
          <TextField
            label="Exact version"
            name="version"
            placeholder="1.2.3"
            required
            autoCapitalize="none"
            spellCheck={false}
          />
        </div>
        {invalid && (
          <p role="alert">Use a lowercase app ID and a full version without a v prefix.</p>
        )}
        <PillButton type="submit" tone="primary">
          Find release
        </PillButton>
      </form>
      <h3 className="text-title-medium font-semibold">Release decisions</h3>
      {screen.partial && <p>Partial list. Find other releases by exact version.</p>}
      {!screen.rows.length && !screen.partial && <p>No decisions recorded.</p>}
      <div className="space-y-2">
        {screen.rows.map((row) => (
          <PillButton
            key={row.app + '@' + row.version}
            className="w-full flex-wrap justify-between wrap-anywhere"
            onClick={() => choose({ app: row.app, version: row.version })}
          >
            <span>
              {row.app} · {row.version}
            </span>
            <StatusChip>{row.status}</StatusChip>
          </PillButton>
        ))}
      </div>
    </>
  )
}
