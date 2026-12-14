import { useState } from 'react'

import { EmptyState, Icon, PillButton, TonalSurface } from '@/shared/ui'
import { SegmentedControl } from '@/shared/ui/selection'

const examples = [
  { id: 'photo', name: 'Weekend picnic.jpg', kind: 'Photo' },
  { id: 'receipt', name: 'Grocery receipt.pdf', kind: 'Receipt' },
  { id: 'document', name: 'School notice.txt', kind: 'Document' },
] as const
const categories = [
  {
    value: 'memories',
    label: 'Memories',
    purpose: 'Photos and other things you want to remember.',
  },
  {
    value: 'purchases',
    label: 'Purchases',
    purpose: 'Receipts and notes about household spending.',
  },
  { value: 'documents', label: 'Documents', purpose: 'Important papers and everyday records.' },
] as const
const scenarios = [
  { value: 'inbox', label: 'With items' },
  { value: 'empty', label: 'Empty inbox' },
] as const

type ExampleId = (typeof examples)[number]['id']
type Category = (typeof categories)[number]['value'] | ''
type Scenario = (typeof scenarios)[number]['value']

export function HouseholdArchivePreview() {
  const [scenario, setScenario] = useState<Scenario>('inbox')
  const [itemId, setItemId] = useState<ExampleId | null>(null)
  const [category, setCategory] = useState<Category>('')
  const item = examples.find(({ id }) => id === itemId)
  const destination = categories.find(({ value }) => value === category)

  function chooseScenario(next: Scenario) {
    setScenario(next)
    setItemId(null)
    setCategory('')
  }

  function chooseItem(id: ExampleId) {
    if (id !== itemId) {
      setItemId(id)
      setCategory('')
    }
  }

  return (
    <section aria-label="Household archive preview" className="mx-auto max-w-2xl min-w-0 space-y-4">
      <header className="space-y-2">
        <h2 className="text-title-large font-semibold">Household archive</h2>
        <p className="text-body-medium text-on-surface-variant">
          One place for new household items. Think about where each one belongs.
        </p>
        <TonalSurface className="flex items-start gap-3">
          <Icon name="info" className="size-5 shrink-0 text-on-surface-variant" />
          <p className="text-body-small text-on-surface-variant">
            Fictional examples only. Choosing a category previews a possible place; nothing is
            opened, moved, saved or sorted for you.
          </p>
        </TonalSurface>
      </header>
      <SegmentedControl
        label="Inbox example"
        options={scenarios}
        value={scenario}
        onChange={chooseScenario}
      />
      <p role="status" className="sr-only">
        {scenario === 'empty'
          ? 'Showing an empty example inbox.'
          : item
            ? destination
              ? `Possible place for ${item.name}: ${destination.label}. Item remains in the example inbox.`
              : `Choose a category for ${item.name}.`
            : 'Showing three example items.'}
      </p>

      {scenario === 'empty' ? (
        <EmptyState
          title="No example items waiting"
          message="This fictional inbox is empty. It does not tell us whether there are any real files waiting."
        />
      ) : (
        <>
          <TonalSurface className="space-y-3">
            <h3 className="text-title-medium font-semibold">Incoming items</h3>
            <p className="text-body-small text-on-surface-variant">
              3 example items · Choose one to consider its category.
            </p>
            <ul aria-label="Incoming examples" className="space-y-2">
              {examples.map(({ id, name, kind }) => (
                <li key={id}>
                  <PillButton
                    type="button"
                    tone={itemId === id ? 'primary' : 'neutral'}
                    aria-pressed={itemId === id}
                    className="w-full justify-start text-left wrap-anywhere whitespace-normal"
                    onClick={() => chooseItem(id)}
                  >
                    {name} · {kind}
                  </PillButton>
                </li>
              ))}
            </ul>
          </TonalSurface>

          <TonalSurface role="group" aria-label="Category preview" className="space-y-3">
            <h3 className="text-title-medium font-semibold">Where might it belong?</h3>
            {!item ? (
              <p className="text-body-small text-on-surface-variant">
                Choose an example item first. If you are unsure, you can leave it in the inbox.
              </p>
            ) : (
              <>
                <p className="text-body-medium wrap-anywhere">{item.name}</p>
                <SegmentedControl
                  key={item.id}
                  label="Possible category"
                  value={category}
                  options={categories}
                  onChange={setCategory}
                />
                {destination ? (
                  <div className="space-y-1 rounded-shape-medium bg-secondary-container p-3 text-on-secondary-container">
                    <h4 className="text-label-large">Possible place: {destination.label}</h4>
                    <p className="text-body-small">{destination.purpose}</p>
                  </div>
                ) : (
                  <p className="text-body-small text-on-surface-variant">
                    Choose a purpose that makes sense to you. No category is selected automatically.
                  </p>
                )}
                <p className="text-body-small text-on-surface-variant">
                  Preview only. All three items stay in the example inbox.
                </p>
              </>
            )}
          </TonalSurface>
        </>
      )}
    </section>
  )
}
