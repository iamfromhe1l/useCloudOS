import { Button } from '@usecloud/ui'
import { createContext, type PropsWithChildren, useContext, useRef, useState } from 'react'

type Notice = 'stopped' | 'uncertain'
type Operation = { writing: boolean }
const Context = createContext<{
  blocked: boolean
  begin: (signal: AbortSignal) => Operation
  finish: (operation: Operation, notice?: Notice) => void
} | null>(null)

// Lifetime is the mounted Backup app. Never keep paths, plan IDs or file data here.
export function CopySession({ children }: PropsWithChildren) {
  const active = useRef<Operation | null>(null)
  const [notice, setNotice] = useState<Notice>()
  function finish(operation: Operation, result?: Notice) {
    if (active.current !== operation) return
    active.current = null
    setNotice(result)
  }
  function begin(signal: AbortSignal) {
    const operation = { writing: false }
    active.current = operation
    setNotice(undefined)
    signal.addEventListener(
      'abort',
      () => finish(operation, operation.writing ? 'uncertain' : 'stopped'),
      { once: true },
    )
    return operation
  }
  return (
    <Context.Provider value={{ begin, finish, blocked: notice === 'uncertain' }}>
      <div className="flex h-full min-w-0 flex-col">
        {notice && (
          <div className="m-2 flex max-h-[40%] flex-wrap items-center justify-between gap-2 overflow-auto rounded-shape-medium bg-secondary-container p-3 [overflow-wrap:anywhere] text-on-secondary-container">
            <p role="alert" className="min-w-0 flex-1 basis-40">
              {notice === 'uncertain'
                ? 'Copy not confirmed. Check Files before trying again.'
                : 'Stopped before writing. No copy created.'}
            </p>
            <Button tone="neutral" onClick={() => setNotice(undefined)}>
              {notice === 'uncertain' ? 'I checked Files' : 'Dismiss'}
            </Button>
          </div>
        )}
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    </Context.Provider>
  )
}
export function useCopySession() {
  return useContext(Context)
}
