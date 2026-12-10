import { useState } from 'react'

import { PillButton, TextField, TonalSurface } from '@/shared/ui'

import { findCards } from './cards'

const examples = [
  { text: 'How much free space?', lang: 'en' },
  { text: 'Когда последний бэкап?', lang: 'ru' },
  { text: 'Статус приложений', lang: 'ru' },
]

export function HouseholdHelperPreview() {
  const [input, setInput] = useState('')
  const [submitted, setSubmitted] = useState<string | null>(null)
  const results = submitted === null ? [] : findCards(submitted)
  return (
    <section aria-label="Household helper preview" className="mx-auto max-w-2xl min-w-0 space-y-4">
      <header className="space-y-2">
        <h2 className="text-title-large font-semibold">Household helper preview</h2>
        <p className="text-body-medium text-on-surface-variant">
          Search three example information cards using everyday English or Russian words.
        </p>
        <p className="text-body-small text-on-surface-variant">
          Synthetic demo only. No model, live data, commands, or actions. Nothing is connected to
          your cloud.
        </p>
      </header>
      <TonalSurface className="space-y-3">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            setSubmitted(input)
          }}
        >
          <TextField
            label="Search example cards"
            value={input}
            onChange={(event) => {
              setInput(event.target.value)
              setSubmitted(null)
            }}
            maxLength={240}
            placeholder="Free space / Свободное место"
          />
          <div className="flex flex-wrap gap-2">
            <PillButton type="submit" tone="primary">
              Search
            </PillButton>
            <PillButton
              type="button"
              onClick={() => {
                setInput('')
                setSubmitted(null)
              }}
            >
              Clear
            </PillButton>
          </div>
        </form>
        <p className="text-label-medium text-on-surface-variant">Try an example</p>
        <div className="flex flex-wrap gap-2">
          {examples.map((example) => (
            <PillButton
              key={example.text}
              lang={example.lang}
              type="button"
              onClick={() => {
                setInput(example.text)
                setSubmitted(example.text)
              }}
            >
              {example.text}
            </PillButton>
          ))}
        </div>
      </TonalSurface>
      <div role="status" aria-live="polite" className="text-body-medium text-on-surface-variant">
        {submitted === null
          ? 'Choose an example or enter a search.'
          : results.length === 0
            ? 'No matching example card. Try free space, Backup, or app status.'
            : results.length === 1
              ? '1 matching example card'
              : results.length + ' matching example cards'}
      </div>
      {results.map((card) => (
        <TonalSurface key={card.id} role="group" aria-label={card.title} className="space-y-2">
          <h3 className="text-title-medium font-semibold">{card.title}</h3>
          <p className="text-title-large">{card.value}</p>
          <p className="text-body-small text-on-surface-variant">{card.detail}</p>
        </TonalSurface>
      ))}
    </section>
  )
}
