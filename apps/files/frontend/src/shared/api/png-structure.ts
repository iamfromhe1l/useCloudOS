const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const
const MAX_DIMENSION = 4096
const MAX_PIXELS = 12000000
// Do not pass animation or independently compressed ancillary metadata to the decoder.
const ALLOWED_ANCILLARY = new Set([
  'PLTE',
  'tRNS',
  'gAMA',
  'sRGB',
  'cHRM',
  'pHYs',
  'bKGD',
  'sBIT',
  'tIME',
  'hIST',
  'tEXt',
])

function chunkType(view: DataView, at: number): string {
  return String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3),
  )
}

export function validateStaticPNG(bytes: Uint8Array): void {
  const fail = (): never => {
    throw new Error('Invalid PNG')
  }
  if (!(bytes instanceof Uint8Array) || bytes.length < 33) fail()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = 0; i < SIGNATURE.length; i++) {
    if (bytes[i] !== SIGNATURE[i]) fail()
  }
  let offset = 8
  let seenIHDR = false
  let seenIDAT = false
  while (offset < view.byteLength) {
    if (view.byteLength - offset < 12) fail()
    const length = view.getUint32(offset, false)
    const end = offset + 8 + length + 4
    if (end > view.byteLength || end < offset) fail()
    const type = chunkType(view, offset + 4)
    if (offset === 8 && type !== 'IHDR') fail()
    if (type === 'IHDR') {
      if (seenIHDR) fail()
      seenIHDR = true
      if (length !== 13) fail()
      const width = view.getUint32(offset + 8, false)
      const height = view.getUint32(offset + 12, false)
      if (width === 0 || height === 0) fail()
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) fail()
      if (width * height > MAX_PIXELS) fail()
    } else if (type === 'IEND') {
      if (!seenIHDR || !seenIDAT || length !== 0) fail()
      if (end !== view.byteLength) fail()
      return
    } else if (type === 'IDAT') {
      if (!seenIHDR) fail()
      seenIDAT = true
    } else if (!ALLOWED_ANCILLARY.has(type)) {
      fail()
    }
    offset = end
  }
  fail()
}
