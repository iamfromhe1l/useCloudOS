export const MAX_UPLOAD_SELECTION = 20
const MAX_BASENAME_BYTES = 255
const MAX_DESTINATION_BYTES = 4096
const RESERVED_PREFIX = '.upload-'

const encoder = new TextEncoder()
function utf8Length(value: string): number {
  return encoder.encode(value).length
}

export function isInvalidDestination(path: string): boolean {
  if (path === '') return true
  if (utf8Length(path) > MAX_DESTINATION_BYTES) return true
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') return true
    if (utf8Length(segment) > MAX_BASENAME_BYTES) return true
    if (segment.startsWith(RESERVED_PREFIX)) return true
  }
  return ['\\', '%', '\0', '\r', '\n'].some((value) => path.includes(value))
}
