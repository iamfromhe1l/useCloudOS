import '../../src/style.css'

import { applyThemeVariables, createThemeVariables } from '@usecloud/theme'
import { SegmentedControl } from '@usecloud/ui/selection'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'

import {
  type FamilyFolderSummary,
  type FamilySection,
  type FamilyShare,
  FamilySpace,
  type SharedAccess,
} from '../../src/widgets/family-space'

const mode = new URLSearchParams(location.search).get('theme') === 'light' ? 'light' : 'dark'
const seed = '#7659ab'
applyThemeVariables(document.documentElement, await createThemeVariables(seed, mode), mode, seed)

const mine: FamilyFolderSummary[] = [
  { id: 'travel', name: 'Weekend plans', ownerName: 'Alex Example', access: 'owner' },
  { id: 'notes', name: 'Personal notes', ownerName: 'Alex Example', access: 'owner' },
]
const shared: FamilyFolderSummary[] = [
  { id: 'photos', name: 'Summer photos', ownerName: 'River Example', access: 'view' },
  { id: 'recipes', name: 'Recipe ideas', ownerName: 'Sam Example', access: 'edit' },
]
const members = [
  { id: 'river', name: 'River Example' },
  { id: 'sam', name: 'Sam Example' },
]
const options = [
  { value: 'ready', label: 'Ready' },
  { value: 'loading', label: 'Waiting' },
  { value: 'error', label: 'Unavailable' },
  { value: 'empty', label: 'Empty' },
  { value: 'save-error', label: 'Change error' },
] as const
type Scenario = (typeof options)[number]['value']
function Fixture() {
  const [section, setSection] = useState<FamilySection>('mine')
  const [selected, setSelected] = useState<FamilyFolderSummary>()
  const [scenario, setScenario] = useState<Scenario>('ready')
  const [sharesByFolder, setSharesByFolder] = useState<Record<string, FamilyShare[]>>({
    travel: [{ ...members[0]!, access: 'view' }],
    notes: [],
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const readyFolders = section === 'mine' ? mine : shared
  const readyState = { status: 'ready' as const, value: scenario === 'empty' ? [] : readyFolders }
  const state =
    scenario === 'loading'
      ? { status: 'loading' as const }
      : scenario === 'error'
        ? { status: 'error' as const, message: 'Synthetic example is unavailable. Try again.' }
        : readyState
  const confirm = (change: () => void) => {
    setError(undefined)
    setBusy(true)
    setTimeout(() => {
      if (scenario === 'save-error')
        setError('The fictional change was not confirmed. The displayed list is unchanged.')
      else change()
      setBusy(false)
    }, 300)
  }
  const save = (id: string, access: SharedAccess) => {
    const member = members.find((person) => person.id === id)
    if (member && selected) {
      const folderId = selected.id
      confirm(() =>
        setSharesByFolder((old) => ({
          ...old,
          [folderId]: [
            ...(old[folderId] ?? []).filter((share) => share.id !== id),
            { ...member, access },
          ],
        })),
      )
    }
  }
  return (
    <main className="min-h-dvh bg-surface text-on-surface">
      <aside
        aria-label="Synthetic fixture controls"
        className="mx-auto max-w-4xl space-y-2 border-b border-outline-variant p-4 sm:p-6"
      >
        <p className="text-label-large">Fictional examples only · no real access or files change</p>
        <SegmentedControl
          label="Fixture state"
          value={scenario}
          options={options}
          onChange={(next) => {
            setScenario(next)
            setError(undefined)
          }}
        />
      </aside>
      <FamilySpace
        section={section}
        folders={state}
        selected={
          selected
            ? {
                folder: selected,
                entries:
                  scenario === 'loading'
                    ? { status: 'loading' }
                    : scenario === 'error'
                      ? { status: 'error', message: 'Synthetic contents unavailable.' }
                      : {
                          status: 'ready',
                          value:
                            scenario === 'empty'
                              ? []
                              : [
                                  { id: 'a', name: 'Example document.pdf', kind: 'file' },
                                  { id: 'b', name: 'Example folder', kind: 'folder' },
                                ],
                        },
                sharing:
                  selected.access === 'owner'
                    ? scenario === 'loading'
                      ? { status: 'loading' }
                      : scenario === 'error'
                        ? { status: 'error', message: 'Synthetic sharing list unavailable.' }
                        : {
                            status: 'ready',
                            value: { members, shares: sharesByFolder[selected.id] ?? [] },
                          }
                    : undefined,
              }
            : undefined
        }
        changePending={busy}
        changeError={error}
        onSectionChange={(next) => {
          setSection(next)
          setSelected(undefined)
        }}
        onOpen={(id) => {
          setSelected(readyFolders.find((folder) => folder.id === id))
          setError(undefined)
        }}
        onBack={() => {
          setSelected(undefined)
          setError(undefined)
        }}
        onRetryFolders={() => setScenario('ready')}
        onRetryEntries={() => setScenario('ready')}
        onRetrySharing={() => setScenario('ready')}
        onSaveSharing={save}
        onRemoveSharing={(id) => {
          if (selected) {
            const folderId = selected.id
            confirm(() =>
              setSharesByFolder((old) => ({
                ...old,
                [folderId]: (old[folderId] ?? []).filter((share) => share.id !== id),
              })),
            )
          }
        }}
      />
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Fixture />)
