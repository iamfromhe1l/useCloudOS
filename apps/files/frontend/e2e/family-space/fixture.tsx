import '../../src/style.css'

import { applyThemeVariables, createThemeVariables } from '@usecloud/theme'
import { SegmentedControl } from '@usecloud/ui/selection'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'

import {
  type ContentChange,
  entrySummary,
  type EntryViewData,
  type FamilySection,
  FamilySpace,
  folderSummary,
  type FolderViewData,
  type GrantViewData,
  type SharedAccess,
  sharingSummary,
} from '../../src/widgets/family-space'

const mode = new URLSearchParams(location.search).get('theme') === 'light' ? 'light' : 'dark'
const seed = '#7659ab'
applyThemeVariables(document.documentElement, await createThemeVariables(seed, mode), mode, seed)

const owned = (id: string, name: string): FolderViewData => ({
  id,
  name,
  owned: true,
  capabilities: { view: true, edit: true, share: true, delete: false },
})
const grant = (id: string, name: string, edit: boolean): FolderViewData => ({
  id,
  name,
  owned: false,
  capabilities: { view: true, edit, share: false, delete: false },
})
const shared = [grant('photos', 'Summer photos', false), grant('recipes', 'Recipe ideas', true)]
const members = [
  { id: 'picker-river', name: 'River Example' },
  { id: 'picker-sam', name: 'Sam Example' },
]
const options = [
  { value: 'ready', label: 'Ready' },
  { value: 'loading', label: 'Waiting' },
  { value: 'error', label: 'Unavailable' },
  { value: 'empty', label: 'Empty' },
  { value: 'save-error', label: 'Change error' },
] as const
type Scenario = (typeof options)[number]['value']
const exampleEntries: EntryViewData[] = [
  { path: 'Example document.pdf', name: 'Example document.pdf', kind: 'file' },
  { path: 'Example folder', name: 'Example folder', kind: 'directory' },
]
const ready = <T,>(value: T) => ({ status: 'ready' as const, value })
function Fixture() {
  const [section, setSection] = useState<FamilySection>('mine')
  const [mine, setMine] = useState([
    owned('travel', 'Weekend plans'),
    owned('notes', 'Personal notes'),
  ])
  const [selectedId, setSelectedId] = useState<string>()
  const [path, setPath] = useState('')
  const [scenario, setScenario] = useState<Scenario>('ready')
  const [grants, setGrants] = useState<Record<string, GrantViewData[]>>({
    travel: [{ member: 'picker-river', access: 'view', active: true }],
  })
  const [contents, setContents] = useState<Record<string, EntryViewData[]>>({
    'travel|': exampleEntries,
    'photos|': exampleEntries,
    'recipes|': exampleEntries,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [change, setChange] = useState<ContentChange>({ status: 'idle' })
  const folders = section === 'mine' ? mine : shared
  const selected = folders.find((folder) => folder.id === selectedId)
  const summary = selected && folderSummary(selected)
  const locationKey = selectedId + '|' + path
  const entries = contents[locationKey] ?? []
  const view = <T,>(value: T, message: string) =>
    scenario === 'loading'
      ? { status: 'loading' as const }
      : scenario === 'error'
        ? { status: 'error' as const, message }
        : ready(value)
  const resetContent = () => setChange({ status: 'idle' })
  const navigate = (nextPath: string) => {
    setPath(nextPath)
    resetContent()
  }
  const confirmShare = (update: () => void) => {
    setError(undefined)
    setBusy(true)
    setTimeout(() => {
      if (scenario === 'save-error')
        setError('The fictional change was not confirmed. The displayed list is unchanged.')
      else update()
      setBusy(false)
    }, 150)
  }
  const save = (member: string, access: SharedAccess) => {
    if (selectedId)
      confirmShare(() =>
        setGrants((old) => ({
          ...old,
          [selectedId]: [
            ...(old[selectedId] ?? []).filter((item) => item.member !== member),
            { member, access, active: true },
          ],
        })),
      )
  }
  const revoke = (member: string) => {
    if (selectedId)
      confirmShare(() =>
        setGrants((old) => ({
          ...old,
          [selectedId]: (old[selectedId] ?? []).map((item) =>
            item.member === member ? { ...item, active: false } : item,
          ),
        })),
      )
  }
  const confirmContent = (update: () => void, message: string) => {
    setChange({ status: 'pending' })
    setTimeout(() => {
      if (scenario === 'save-error')
        setChange({
          status: 'error',
          message: 'Fictional change not confirmed. Nothing was added.',
        })
      else {
        update()
        setChange({ status: 'success', message })
      }
    }, 150)
  }
  const createPersonal = (name: string) => {
    if (mine.some((folder) => folder.name === name)) {
      setChange({ status: 'error', message: 'A folder with this name is already listed.' })
      return
    }
    confirmContent(
      () => setMine((old) => [...old, owned('example-' + old.length, name)]),
      'Fictional personal folder confirmed.',
    )
  }
  const addEntry = (name: string, kind: EntryViewData['kind']) => {
    if (entries.some((entry) => entry.name === name)) {
      setChange({
        status: 'error',
        message: 'An entry with this name already exists. No overwrite.',
      })
      return
    }
    const entry = { name, kind, path: path ? path + '/' + name : name }
    confirmContent(
      () => setContents((old) => ({ ...old, [locationKey]: [...(old[locationKey] ?? []), entry] })),
      'Fictional entry confirmed.',
    )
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
            resetContent()
          }}
        />
      </aside>
      <FamilySpace
        section={section}
        folders={view(
          scenario === 'empty' ? [] : folders.flatMap((folder) => folderSummary(folder) ?? []),
          'Synthetic folder list unavailable.',
        )}
        selected={
          summary && selected
            ? {
                folder: summary,
                path,
                entries: view(
                  (scenario === 'empty' ? [] : entries).map(entrySummary),
                  'Synthetic contents unavailable.',
                ),
                sharing: summary.canShare
                  ? view(
                      sharingSummary(members, grants[selected.id] ?? []),
                      'Synthetic sharing list unavailable.',
                    )
                  : undefined,
              }
            : undefined
        }
        canCreatePersonal={true}
        contentChange={change}
        changePending={busy}
        changeError={error}
        onSectionChange={(next) => {
          setSection(next)
          setSelectedId(undefined)
          navigate('')
        }}
        onOpen={(id) => {
          setSelectedId(id)
          navigate('')
          setError(undefined)
        }}
        onBack={() => {
          setSelectedId(undefined)
          navigate('')
          setError(undefined)
        }}
        onRetryFolders={() => setScenario('ready')}
        onRetryEntries={() => setScenario('ready')}
        onRetrySharing={() => setScenario('ready')}
        onSaveSharing={save}
        onRemoveSharing={revoke}
        onCreatePersonal={createPersonal}
        onOpenDirectory={(entry) => navigate(entry.path)}
        onUp={() => navigate(path.split('/').slice(0, -1).join('/'))}
        onCreateDirectory={(name) => addEntry(name, 'directory')}
        onUpload={(file) => addEntry(file.name, 'file')}
        onOpenDocument={(entry) =>
          setChange({
            status: 'success',
            message: 'Fictional open requested: ' + entry.name + '. No real document opened.',
          })
        }
        onDownload={(entry) =>
          setChange({
            status: 'success',
            message: 'Fictional download requested: ' + entry.name + '. No real file saved.',
          })
        }
      />
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Fixture />)
