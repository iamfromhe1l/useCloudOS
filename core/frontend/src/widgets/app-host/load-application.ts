// A Custom Element cannot be unregistered. Only reuse a registration that
// completed for this exact installed release in this document.
export class RegistrationConflict extends Error {}
const registrations = new Map<string, { identity: string; ready?: Promise<void> }>()
const retries = new Map<string, number>()
export function loadApplication(url: string, name: string, digest: string) {
  const identity = JSON.stringify([url, digest])
  const existing = registrations.get(name)
  if (existing && existing.identity !== identity)
    return Promise.reject(new RegistrationConflict('Element identity changed'))
  if (existing?.ready) return existing.ready
  if (customElements.get(name))
    return Promise.reject(new RegistrationConflict('Unknown registration'))
  const attempt = retries.get(url) ?? 0
  const source = attempt ? url + '?retry=' + attempt : url
  let timer: number
  const ready = Promise.race([
    import(/* @vite-ignore */ source).then(() => customElements.whenDefined(name)),
    new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('Application timed out')), 15000)
    }),
  ])
    .then(() => {
      retries.delete(url)
    })
    .catch((error) => {
      // A timed-out import can still register later. Never assign its name
      // to a different release in this document.
      registrations.set(name, { identity })
      retries.set(url, attempt + 1)
      throw error
    })
    .finally(() => window.clearTimeout(timer))
  registrations.set(name, { identity, ready })
  return ready
}
