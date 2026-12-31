import { PillButton, TextField } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import type { FileEntry } from '@/entities/file-entry'

import { checkBytes, integrityQuery, maximum } from './integrity'
import { LocalCopy } from './LocalCopy'

const messages = {
  pending: 'Reading file…',
  cancelled: 'Check cancelled.',
  changed: 'File changed or unavailable. Refresh Files.',
  large: 'Check files up to 128 MiB.',
  denied: 'Access denied.',
  busy: 'Another check is running.',
  timeout: 'Check timed out.',
  unavailable: 'Could not check this file.',
}
type Result = Awaited<ReturnType<typeof checkBytes>> | 'pending' | null

export function FileIntegrity({ entry, hidden }: { entry: FileEntry; hidden: boolean }) {
  const query = integrityQuery(entry, hidden)
  const active = useRef<AbortController | null>(null)
  const [result, setResult] = useState<Result>(null)
  const [expected, setExpected] = useState('')
  useLayoutEffect(() => {
    const clear = () => {
      active.current?.abort()
      active.current = null
      setExpected('')
      setResult(null)
    }
    window.addEventListener('pagehide', clear)
    return () => {
      window.removeEventListener('pagehide', clear)
      active.current?.abort()
      active.current = null
    }
  }, [])
  async function toggle() {
    if (!query) return
    if (active.current) {
      active.current.abort()
      active.current = null
      setResult('cancelled')
      return
    }
    const request = new AbortController()
    active.current = request
    setExpected('')
    setResult('pending')
    const next = await checkBytes(query, request.signal)
    if (active.current !== request) return
    active.current = null
    setResult(next)
  }
  const digest = result && typeof result === 'object' ? result.digest : null
  const input = expected.trim()
  const valid = /^[0-9a-fA-F]{64}$/.test(input)
  const shared = (
    <section
      aria-label="File integrity"
      className="min-w-0 space-y-2 text-body-small wrap-anywhere"
    >
      <h4 className="text-title-medium font-semibold">SHA-256</h4>
      {!query ? (
        <p>{entry.size > maximum ? messages.large : messages.unavailable}</p>
      ) : (
        <>
          <p className="text-on-surface-variant">Reads the current file · Up to 128 MiB</p>
          <PillButton tone={result === 'pending' ? 'outlined' : 'tonal'} onClick={toggle}>
            {result === 'pending' ? 'Cancel' : digest ? 'Recheck' : 'Check file'}
          </PillButton>
          <p role="status">
            {typeof result === 'string' ? messages[result] : digest ? 'File read complete.' : ''}
          </p>
          {digest && (
            <>
              <code className="block font-mono wrap-anywhere select-all">{digest}</code>
              <TextField
                label="Expected SHA-256"
                hint="Optional · Compared here only"
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                value={expected}
                onChange={(event) => setExpected(event.target.value)}
                error={input && !valid ? 'Enter 64 hex digits.' : undefined}
              />
              <p role="status" className="font-semibold">
                {valid ? (input.toLowerCase() === digest ? 'Hashes match' : 'Hashes differ') : ''}
              </p>
              <p className="text-on-surface-variant">A match does not prove safety or backup.</p>
            </>
          )}
        </>
      )}
    </section>
  )
  return (
    <>
      {shared}
      {query && digest && <LocalCopy digest={digest} size={entry.size} />}
    </>
  )
}
