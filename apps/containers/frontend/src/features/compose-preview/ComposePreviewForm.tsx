import { type ChangeEvent, useEffect, useRef, useState } from 'react'

import { PillButton, StatusChip } from '@/shared/ui'

import { ComposePreviewResult } from './ComposePreviewResult'
import { type ComposePreview, MAX_COMPOSE_BYTES } from './parseCompose'
import { profiles, reviewInput } from './releaseRequirements'

export function ComposePreviewForm() {
  const [source, setSource] = useState('')
  const [result, setResult] = useState<ComposePreview>({ kind: 'empty' })
  const [reading, setReading] = useState(false)
  const [fileName, setFileName] = useState('')
  const readGeneration = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLElement>(null)
  const pendingFocus = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (result.kind === 'empty') return
    const trigger = pendingFocus.current
    pendingFocus.current = null
    if (trigger?.matches(':focus')) preview.current?.focus()
  }, [result])

  function changeSource(value: string) {
    pendingFocus.current = null
    readGeneration.current++
    setReading(false)
    setFileName('')
    if (
      value.length > MAX_COMPOSE_BYTES ||
      new TextEncoder().encode(value).length > MAX_COMPOSE_BYTES
    ) {
      setSource('')
      setResult({ kind: 'error', message: 'Compose files must be 64 KiB or smaller.' })
      return
    }
    setSource(value)
    setResult({ kind: 'empty' })
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    pendingFocus.current = null
    const generation = ++readGeneration.current
    setSource('')
    setFileName('')
    setResult({ kind: 'empty' })
    if (file.size > MAX_COMPOSE_BYTES) {
      setReading(false)
      setResult({ kind: 'error', message: 'Compose files must be 64 KiB or smaller.' })
      return
    }
    setReading(true)
    try {
      const value = await file.text()
      if (generation === readGeneration.current) {
        setSource(value)
        setFileName(file.name)
      }
    } catch {
      if (generation === readGeneration.current)
        setResult({ kind: 'error', message: 'The selected file could not be read.' })
    } finally {
      if (generation === readGeneration.current) setReading(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone="neutral">Local preview only</StatusChip>
        <p className="text-body-small text-on-surface-variant">
          No install or launch. Input stays in this view; do not include secrets.
        </p>
      </div>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <form
          className="min-w-0 space-y-2 rounded-shape-large bg-surface-container p-3 sm:space-y-3 sm:p-4"
          onSubmit={(event) => {
            event.preventDefault()
            const generation = ++readGeneration.current
            pendingFocus.current = (event.nativeEvent as SubmitEvent).submitter
            void reviewInput(source).then((next) => {
              if (generation === readGeneration.current) setResult(next)
            })
          }}
        >
          <label htmlFor="compose-source" className="block text-title-medium font-semibold">
            Compose YAML
          </label>
          <p id="compose-help" className="text-body-small text-on-surface-variant">
            Paste Compose YAML or choose a local file (up to 64 KiB). A matching release plan also
            shows its requirements.
          </p>
          <textarea
            id="compose-source"
            aria-describedby="compose-help"
            className="block min-h-32 w-full min-w-0 resize-y rounded-shape-medium border border-outline-variant bg-surface-container-low p-3 font-mono text-body-small focus-visible:outline-2 focus-visible:outline-primary"
            rows={6}
            value={source}
            onChange={(event) => changeSource(event.target.value)}
            spellCheck={false}
            autoComplete="off"
            placeholder={'services:\n  example:\n    image: example/image:1.0'}
          />
          <input
            ref={input}
            type="file"
            accept=".yaml,.yml,text/yaml,text/x-yaml,application/yaml"
            aria-label="Choose local Compose file"
            hidden
            onChange={(event) => void chooseFile(event)}
            tabIndex={-1}
          />
          <div className="flex flex-wrap items-center gap-2">
            <PillButton type="button" tone="neutral" onClick={() => input.current?.click()}>
              Choose file
            </PillButton>
            <PillButton
              onBlur={() => {
                pendingFocus.current = null
              }}
              type="submit"
              tone="primary"
              disabled={reading || !source.trim()}
            >
              Preview
            </PillButton>
            <PillButton
              type="button"
              tone="quiet"
              disabled={!source && result.kind === 'empty' && !reading}
              onClick={() => changeSource('')}
            >
              Clear
            </PillButton>
          </div>
          {!source && !reading && (result.kind === 'empty' || result.kind === 'group') && (
            <div className="space-y-2 border-t border-outline-variant pt-3">
              <h3 className="text-title-medium font-semibold">Release requirements</h3>
              <p className="text-body-small text-on-surface-variant">
                Compare a planned server and storage layout without a file.
              </p>
              {profiles.map((profile) => (
                <PillButton
                  key={profile.plan.candidate}
                  type="button"
                  tone="neutral"
                  onClick={(event) => {
                    pendingFocus.current = event.currentTarget
                    setResult({ kind: 'group', profile, origin: 'bundled' })
                  }}
                >
                  Review {profile.plan.name} {profile.plan.release}
                </PillButton>
              ))}
            </div>
          )}
          {fileName && (
            <p
              role="status"
              className="text-body-small [overflow-wrap:anywhere] text-on-surface-variant"
            >
              Local file loaded: {fileName}
            </p>
          )}
          {reading && (
            <p role="status" className="text-body-small">
              Reading local file…
            </p>
          )}
        </form>
        <section
          ref={preview}
          tabIndex={-1}
          aria-label="Compose preview"
          className="min-w-0 space-y-3 rounded-shape-medium focus-visible:outline-2 focus-visible:outline-primary"
        >
          <div role="status" className="sr-only">
            {result.kind === 'group'
              ? result.profile.plan.name + ' requirements ready. Installation blocked.'
              : result.kind === 'ready'
                ? 'Preview ready: ' + result.services.length + ' services.'
                : ''}
          </div>
          <ComposePreviewResult result={result} />
        </section>
      </div>
    </div>
  )
}
