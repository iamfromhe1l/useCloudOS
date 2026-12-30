import { PillButton } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { compareCopy, localHashAvailable, validCopySize } from './local-copy'

const messages = {
  ready: '',
  pending: 'Checking local copy…',
  match: 'Copy matches · Same size and SHA-256 at check time.',
  different: 'Copy differs · Size or SHA-256 does not match.',
  cancelled: 'Comparison cancelled.',
  large: 'Choose a file up to 128 MiB.',
  busy: 'Another comparison is finishing. Try again shortly.',
  error: 'Could not check this copy. Choose the file again.',
  unsupported: 'Local comparison needs Web Crypto in a secure browser context.',
}

export function LocalCopy({ digest, size }: { digest: string; size: number }) {
  const picker = useRef<HTMLInputElement>(null)
  const choose = useRef<HTMLButtonElement>(null)
  const compare = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  const active = useRef<AbortController | null>(null)
  const [file, setFile] = useState<File>()
  const [name, setName] = useState('')
  const [state, setState] = useState<keyof typeof messages>('ready')
  const pending = state === 'pending'
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )

  useLayoutEffect(() => {
    if (state === 'pending' && compare.current?.matches(':focus')) {
      compare.current.scrollIntoView({ block: 'center' })
    }
    if (restore.current) {
      restore.current = false
      choose.current?.focus()
      choose.current?.scrollIntoView({ block: 'center' })
    }
  }, [state])

  function reset() {
    active.current?.abort()
    active.current = null
    setState(pending ? 'cancelled' : 'ready')
    setName('')
    setFile(undefined)
    choose.current?.focus()
  }

  async function check() {
    if (!file || active.current) return
    const controller = new AbortController()
    active.current = controller
    setState('pending')
    const result = await compareCopy(file, size, digest, controller.signal)
    if (active.current !== controller) return
    active.current = null
    restore.current = !!compare.current?.matches(':focus')
    setFile(undefined)
    setState(result)
  }

  return (
    <section aria-label="Local copy" className="min-w-0 space-y-2 text-body-small wrap-anywhere">
      <h4 className="text-title-medium font-semibold">Local copy</h4>
      {!localHashAvailable() ? (
        <p>{messages.unsupported}</p>
      ) : (
        <>
          <p className="text-on-surface-variant">Up to 128 MiB · Stays in this browser</p>
          <input
            hidden
            type="file"
            ref={picker}
            aria-label="Local file"
            onChange={(event) => {
              const next = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!next || active.current) return
              setName(next.name)
              const valid = validCopySize(next.size)
              setFile(valid ? next : undefined)
              setState(valid ? 'ready' : 'large')
            }}
          />
          {name && (
            <p>
              <bdi>{name}</bdi>
            </p>
          )}
          <p role="status" className="font-semibold">
            {messages[state]}
          </p>
          <div className="flex flex-wrap gap-2">
            <PillButton
              ref={choose}
              tone="outlined"
              aria-disabled={pending}
              onClick={() => {
                if (!pending) picker.current?.click()
              }}
            >
              {name ? 'Change copy' : 'Choose copy'}
            </PillButton>
            {file && (
              <PillButton
                ref={compare}
                tone={pending ? 'outlined' : 'tonal'}
                onClick={pending ? reset : check}
              >
                {pending ? 'Cancel' : 'Compare'}
              </PillButton>
            )}
            {name && !pending && (
              <PillButton tone="quiet" onClick={reset}>
                Clear
              </PillButton>
            )}
          </div>
        </>
      )}
    </section>
  )
}
