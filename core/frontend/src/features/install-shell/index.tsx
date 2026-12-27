import { useState, useSyncExternalStore } from 'react'

import { PillButton } from '@/shared/ui'

interface InstallEvent extends Event {
  prompt: () => Promise<unknown>
}
let offer: InstallEvent | null = null
const listeners = new Set<() => void>()
function update(next: InstallEvent | null) {
  offer = next
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// The browser can offer installation before the lazy Control Center mounts.
export function listenForInstallation() {
  window.addEventListener('beforeinstallprompt', (event) => {
    if (
      !('prompt' in event) ||
      typeof event.prompt !== 'function' ||
      window.matchMedia('(display-mode: standalone)').matches
    )
      return
    event.preventDefault()
    update(event as InstallEvent)
  })
  window.addEventListener('appinstalled', () => update(null))
}

export function InstallShell() {
  const available = useSyncExternalStore(subscribe, () => offer)
  const [failed, setFailed] = useState(false)
  if (!available)
    return failed ? <p role="status">Installation unavailable. Check your browser menu.</p> : null
  return (
    <PillButton
      onClick={async () => {
        if (offer !== available) return
        update(null)
        try {
          await available.prompt()
        } catch {
          setFailed(true)
        }
      }}
    >
      Install useCloudOS
    </PillButton>
  )
}
