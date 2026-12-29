import { Button } from '@usecloud/ui'
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

type Notice = 'stopped' | 'uncertain'
type Operation = { writing: boolean }
const Context = createContext<{
  blocked: boolean
  editing: boolean
  claim: () => (() => void) | undefined
  begin: (signal: AbortSignal) => Operation | undefined
  finish: (operation: Operation, notice?: Notice) => void
} | null>(null)

// Lifetime is the mounted Backup app. Never keep paths, plan IDs or file data here.
export function CopySession({ children }: PropsWithChildren) {
  const editor = useRef(false)
  const [editing, setEditing] = useState(false)
  function claim() {
    if (editor.current) return
    editor.current = true
    setEditing(true)
    return () => {
      editor.current = false
      setEditing(false)
    }
  }
  const active = useRef<Operation | null>(null)
  const [notice, setNotice] = useState<Notice>()
  function finish(operation: Operation, result?: Notice) {
    if (active.current !== operation) return
    active.current = null
    setNotice(result)
  }
  function begin(signal: AbortSignal) {
    if (active.current || signal.aborted || notice === 'uncertain') return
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
    <Context.Provider value={{ claim, editing, begin, finish, blocked: notice === 'uncertain' }}>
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

// The browser and comparison stay mounted together. Claim synchronously,
// release on close or identity change, and keep the selection local.
export function useCopyEditor<T>() {
  const session = useCopySession()
  const [picked, setPicked] = useState<T>()
  const release = useRef<(() => void) | undefined>(undefined)
  const trigger = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => () => release.current?.(), [])
  useLayoutEffect(() => {
    if (!picked && trigger.current) {
      trigger.current.focus()
      trigger.current = null
    }
  }, [picked])
  function open(button: HTMLButtonElement, choice: T) {
    const unlock = session?.claim()
    if (!unlock) return
    release.current = unlock
    trigger.current = button
    setPicked(choice)
  }
  function close() {
    release.current?.()
    release.current = undefined
    setPicked(undefined)
  }
  return { picked, open, close, busy: !session || session.editing }
}
