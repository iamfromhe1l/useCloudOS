import { maximum } from './integrity'

// WebCrypto cannot interrupt a running digest. Keep its slot until it settles,
// even if Details closes or the user switches to another file.
let busy = false

export function localHashAvailable() {
  return typeof globalThis.crypto?.subtle?.digest === 'function'
}

function read(file: File, signal: AbortSignal) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    const abort = () => reader.abort()
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer && reader.result.byteLength === file.size)
        resolve(reader.result)
      else reject(new Error())
    }
    reader.onerror = reader.onabort = () => reject(new Error())
    reader.onloadend = () => signal.removeEventListener('abort', abort)
    reader.readAsArrayBuffer(file)
    signal.addEventListener('abort', abort, { once: true })
  })
}

export function validCopySize(size: number) {
  return Number.isSafeInteger(size) && size >= 0 && size <= maximum
}

export async function compareCopy(file: File, size: number, digest: string, signal: AbortSignal) {
  if (!localHashAvailable()) return 'unsupported'
  if (!validCopySize(file.size)) return 'large'
  if (busy) return 'busy'
  if (signal.aborted) return 'cancelled'
  if (file.size !== size) return 'different'
  busy = true
  try {
    const bytes = await read(file, signal)
    if (signal.aborted) return 'cancelled'
    const result = await crypto.subtle.digest('SHA-256', bytes)
    if (signal.aborted) return 'cancelled'
    if (!(result instanceof ArrayBuffer) || result.byteLength !== 32) return 'error'
    const hash = Array.from(new Uint8Array(result), (n) => n.toString(16).padStart(2, '0')).join('')
    return hash === digest ? 'match' : 'different'
  } catch {
    return signal.aborted ? 'cancelled' : 'error'
  } finally {
    busy = false
  }
}
