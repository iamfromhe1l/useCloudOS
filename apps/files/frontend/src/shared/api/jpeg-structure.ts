const MAX_DIMENSION = 4096
const MAX_PIXELS = 12_000_000

function invalidJPEG(): never {
  throw new Error('Invalid JPEG')
}

/** Skip encoded data without decoding it. FF00 is data; restart markers stay within the scan. */
function endOfScan(view: DataView, start: number): number {
  let offset = start
  let seenData = false
  while (offset < view.byteLength) {
    if (view.getUint8(offset++) !== 0xff) {
      seenData = true
      continue
    }
    const prefix = offset - 1
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) offset += 1
    if (offset >= view.byteLength) invalidJPEG()
    const marker = view.getUint8(offset++)
    if (marker === 0) seenData = true
    else if (marker < 0xd0 || marker > 0xd7) {
      if (!seenData) invalidJPEG()
      return prefix
    }
  }
  return invalidJPEG()
}

/** Validate a single bounded baseline or progressive frame; the browser decodes pixels. */
export function validateJPEG(bytes: Uint8Array): void {
  if (bytes.length < 4) invalidJPEG()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint16(0) !== 0xffd8) invalidJPEG()
  let offset = 2
  let components = 0
  let seenScan = false
  while (offset < view.byteLength) {
    if (view.getUint8(offset++) !== 0xff) invalidJPEG()
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) offset += 1
    if (offset >= view.byteLength) invalidJPEG()
    const marker = view.getUint8(offset++)
    if (marker === 0xd9) {
      if (!seenScan || offset !== view.byteLength) invalidJPEG()
      return
    }

    const start = offset
    if (view.byteLength - start < 2) invalidJPEG()
    const length = view.getUint16(start)
    const end = start + length
    if (length < 2 || end > view.byteLength) invalidJPEG()
    offset = end
    if (marker === 0xc0 || marker === 0xc2) {
      if (components || length < 8 || view.getUint8(start + 2) !== 8) invalidJPEG()
      const height = view.getUint16(start + 3)
      const width = view.getUint16(start + 5)
      if (
        !width ||
        !height ||
        width > MAX_DIMENSION ||
        height > MAX_DIMENSION ||
        width * height > MAX_PIXELS
      )
        invalidJPEG()
      components = view.getUint8(start + 7)
      if ((components !== 1 && components !== 3) || length !== 8 + 3 * components) invalidJPEG()
    } else if (marker === 0xda) {
      if (!components || length < 6) invalidJPEG()
      const scanComponents = view.getUint8(start + 2)
      if (!scanComponents || scanComponents > components || length !== 6 + 2 * scanComponents)
        invalidJPEG()
      offset = endOfScan(view, end)
      seenScan = true
    } else if (
      marker !== 0xdb &&
      marker !== 0xc4 &&
      marker !== 0xdd &&
      marker !== 0xfe &&
      (marker < 0xe0 || marker > 0xef)
    ) {
      invalidJPEG()
    }
  }
  invalidJPEG()
}
