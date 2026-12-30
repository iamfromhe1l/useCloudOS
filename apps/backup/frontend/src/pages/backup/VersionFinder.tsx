import { usePermission } from '@usecloud/app-sdk/react'
import { Button, TextField } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { entryCopyPoint, RestoreCopy, useCopyEditor } from '@/features/restore-copy'

import type { Point } from './confirmedPoints'
import { type Match, searchError, searchRoute, searchSnapshot } from './searchReport'

type Props = { plan: string; source: string; dates: Point[] }
type Result = { date: Point; files: Match[] }
const action = 'max-w-full whitespace-normal @max-[12rem]:px-1'
export function VersionFinder(props: Props) {
  const read = usePermission('storage.shared.read')
  const run = usePermission('background.run')
  return read && run ? <Finder {...props} /> : null
}
function Finder(props: Props) {
  const [expanded, setExpanded] = useState(false)
  return (
    <section
      aria-label="File versions"
      className="grid min-w-0 gap-2 text-body-small wrap-anywhere"
    >
      <Button
        aria-expanded={expanded}
        className={'w-fit ' + action}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? 'Close version finder' : 'Find versions'}
      </Button>
      {expanded && <Panel {...props} />}
    </section>
  )
}
function Panel({ plan, source, dates }: Props) {
  const [query, setQuery] = useState('')
  const [selected, select] = useState<string[]>([])
  const [results, setResults] = useState<Result[]>([])
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)
  const active = useRef<AbortController | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  const chosen = dates.filter((d) => selected.includes(d.id))
  const scope = (p: Point) => ({ plan, source, snapshot: p.id, revision: p.revision })
  const valid =
    chosen.length > 0 && chosen.length <= 3 && chosen.every((p) => searchRoute(scope(p), query))
  function reset() {
    if (cancel.current?.matches(':focus')) field.current?.focus()
    active.current?.abort()
    active.current = null
    setStep(0)
    setError('')
    setResults([])
  }
  async function find() {
    if (!valid || active.current) return
    reset()
    field.current?.focus()
    const run = new AbortController()
    active.current = run
    const collected: Result[] = []
    for (const date of chosen) {
      setStep(collected.length + 1)
      const timer = setTimeout(() => {
        if (active.current === run) {
          reset()
          setError('Search timed out.')
        }
      }, 45000)
      try {
        const matches = await searchSnapshot(scope(date), query, run.signal)
        if (run.signal.aborted) return
        collected.push({ date, files: matches.filter((m) => m.kind === 'file') })
      } catch (e) {
        if (!run.signal.aborted) {
          reset()
          setError(date.date + ' · ' + searchError(e))
        }
        return
      } finally {
        clearTimeout(timer)
      }
    }
    if (cancel.current?.matches(':focus')) field.current?.focus()
    active.current = null
    setStep(0)
    setResults(collected)
  }
  return (
    <div className="grid min-w-0 gap-3 rounded-shape-panel-inner bg-surface-container p-3 @max-[12rem]:px-1">
      <form
        className="grid min-w-0 gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void find()
        }}
      >
        <strong>
          Folder · <bdi className="whitespace-pre-wrap">{source}</bdi>
        </strong>
        <TextField
          ref={field}
          label="File name or path"
          variant="filled"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            reset()
            setQuery(e.target.value)
          }}
        />
        <fieldset className="grid min-w-0 gap-1">
          <legend className="mb-1">Choose up to 3 snapshots</legend>
          <div className="grid max-h-64 min-w-0 gap-1 overflow-auto p-1 @md:grid-cols-2">
            {dates.map((d) => {
              const checked = selected.includes(d.id)
              return (
                <label
                  aria-label={d.date + ' · ' + d.id}
                  key={d.id}
                  className="flex min-h-12 min-w-0 flex-wrap items-center gap-2 rounded-shape-row bg-surface p-2 has-checked:bg-secondary-container has-checked:text-on-secondary-container @max-[12rem]:px-1"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && selected.length >= 3}
                    onChange={() => {
                      reset()
                      select(checked ? selected.filter((id) => id !== d.id) : [...selected, d.id])
                    }}
                  />
                  <span className="grid min-w-0 flex-1 basis-32">
                    <time dateTime={d.iso} className="font-semibold">
                      {d.date}
                    </time>
                    <bdi>{d.id}</bdi>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        <p className="text-on-surface-variant">Reads each selected snapshot in full.</p>
        {query && chosen.length > 0 && !valid && (
          <p>Use a name or path up to 256 bytes without control characters.</p>
        )}
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button type="submit" tone="primary" className={action} disabled={!valid || !!step}>
            {error ? 'Retry search' : 'Search dates'}
          </Button>
          {step > 0 && (
            <Button ref={cancel} type="button" className={action} onClick={reset}>
              Cancel search
            </Button>
          )}
        </div>
      </form>
      <p role="status" className="empty:hidden">
        {error ||
          (step
            ? 'Checking ' + step + ' of ' + chosen.length
            : results.length
              ? 'Snapshots checked: ' + results.length
              : '')}
      </p>
      {results.length > 0 && <Timeline plan={plan} source={source} results={results} />}
    </div>
  )
}
function Timeline({ plan, source, results }: Omit<Props, 'dates'> & { results: Result[] }) {
  const { picked, open, close, busy } =
    useCopyEditor<NonNullable<ReturnType<typeof entryCopyPoint>>>()
  const cryptoReady = typeof globalThis.crypto?.subtle?.digest === 'function'
  return (
    <ol aria-label="Versions by snapshot" className="grid min-w-0 gap-3">
      {results.map(({ date, files }) => (
        <li
          key={date.id}
          className="grid min-w-0 gap-2 border-s-2 border-primary ps-2 @max-[12rem]:ps-1"
        >
          <h3 className="text-title-medium font-semibold">
            <time dateTime={date.iso}>{date.date}</time>
          </h3>
          <bdi>{date.id}</bdi>
          {!files.length && <p>No matching files in this snapshot.</p>}
          {files.map(({ path, size }) => {
            const point =
              cryptoReady &&
              entryCopyPoint(plan, date.id, {
                directory: source,
                entry: path,
                size,
                revision: date.revision,
              })
            return (
              <div
                key={path}
                className="grid min-w-0 gap-2 rounded-shape-row bg-surface p-2 @max-[12rem]:px-1"
              >
                <bdi className="font-semibold whitespace-pre-wrap">{path}</bdi>
                <span>{size.toLocaleString()} B</span>
                {point ? (
                  <Button
                    tone="outlined"
                    disabled={busy}
                    className={'w-fit ' + action}
                    aria-label={'Restore as copy ' + path + ' · ' + date.id}
                    onClick={(e) => open(e.currentTarget, point)}
                  >
                    Restore as copy
                  </Button>
                ) : (
                  <span>Copy unavailable</span>
                )}
                {picked?.snapshot === date.id && picked.file?.entry === path && (
                  <RestoreCopy
                    point={picked}
                    name={date.id}
                    time={date.iso}
                    blocked={!cryptoReady}
                    onClose={close}
                  />
                )}
              </div>
            )
          })}
        </li>
      ))}
    </ol>
  )
}
