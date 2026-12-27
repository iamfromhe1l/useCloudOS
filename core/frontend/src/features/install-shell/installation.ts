import { useSyncExternalStore } from 'react'

interface Choice {
  outcome: 'accepted' | 'dismissed'
}
interface InstallEvent extends Event {
  prompt: () => Promise<Choice | void>
  userChoice?: Promise<Choice>
}

type Installation =
  InstallEvent | 'manual' | 'pending' | 'accepted' | 'dismissed' | 'failed' | 'installed'
let state: Installation = 'manual'
const listeners = new Set<() => void>()
function update(next: Installation) {
  state = next
  listeners.forEach((listener) => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useInstallation() {
  return useSyncExternalStore(subscribe, () => state)
}

export const standaloneQuery = '(display-mode: standalone)'
export function standalone(display = window.matchMedia(standaloneQuery).matches) {
  return display || ('standalone' in navigator && navigator.standalone === true)
}

// Capture the one-use browser event before Control Center loads.
export function listenForInstallation() {
  window.addEventListener('beforeinstallprompt', (event) => {
    if (
      !('prompt' in event) ||
      typeof event.prompt !== 'function' ||
      standalone() ||
      state === 'pending' ||
      state === 'installed'
    )
      return
    event.preventDefault()
    update(event as InstallEvent)
  })
  window.addEventListener('appinstalled', () => update('installed'))
}

export async function requestInstallation(offer: InstallEvent) {
  if (state !== offer || standalone()) return
  update('pending')
  try {
    const result = (await offer.prompt()) ?? (await offer.userChoice)
    // appinstalled can arrive while the prompt is open.
    const choice = result?.outcome
    if (stateIsPending())
      update(choice === 'accepted' || choice === 'dismissed' ? choice : 'manual')
  } catch {
    if (stateIsPending()) update('failed')
  }
}
function stateIsPending() {
  return state === 'pending'
}
