export const MAX_ENTRIES = 10
export const MAX_TOTAL_BYTES = 32 * 1024 * 1024
const UTF8_FLAG = 0x0800
const DOS_DATE_1980_01_01 = (1 << 5) | (1 << 0) // month=1, day=1
const DOS_TIME_MIDNIGHT = 0

// Precomputed CRC-32 (IEEE) table.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function writeU16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value & 0xffff, true)
}

function writeU32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value >>> 0, true)
}

/**
 * Builds a dependency-free ZIP archive using the "stored" method (no
 * compression) from up to 10 entries totalling at most 32 MiB. Entry names
 * are expected to be caller-validated portable safe basenames.
 */
export function buildStoredZip(
  entries: readonly { name: string; bytes: Uint8Array<ArrayBuffer> }[],
): Blob {
  if (entries.length > MAX_ENTRIES) {
    throw new Error(`ZIP entry count exceeds ${MAX_ENTRIES}`)
  }
  let total = 0
  for (const entry of entries) {
    total += entry.bytes.length
    if (total > MAX_TOTAL_BYTES) {
      throw new Error('ZIP payload exceeds 32 MiB')
    }
  }

  const encoder = new TextEncoder()
  const parts: BlobPart[] = []
  const centralRecords: Uint8Array<ArrayBuffer>[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    if (nameBytes.length > 0xffff) {
      throw new Error('ZIP entry name too long')
    }
    const crc = crc32(entry.bytes)
    const size = entry.bytes.length
    const localHeaderOffset = offset

    const local = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(local.buffer)
    writeU32(lv, 0, 0x04034b50) // local file header signature
    writeU16(lv, 4, 20) // version needed
    writeU16(lv, 6, UTF8_FLAG)
    writeU16(lv, 8, 0) // method: stored
    writeU16(lv, 10, DOS_TIME_MIDNIGHT)
    writeU16(lv, 12, DOS_DATE_1980_01_01)
    writeU32(lv, 14, crc)
    writeU32(lv, 18, size) // compressed size
    writeU32(lv, 22, size) // uncompressed size
    writeU16(lv, 26, nameBytes.length)
    writeU16(lv, 28, 0) // extra field length
    local.set(nameBytes, 30)

    parts.push(local, entry.bytes)
    offset += local.length + size

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    writeU32(cv, 0, 0x02014b50) // central directory signature
    writeU16(cv, 4, 20) // version made by
    writeU16(cv, 6, 20) // version needed
    writeU16(cv, 8, UTF8_FLAG)
    writeU16(cv, 10, 0) // method: stored
    writeU16(cv, 12, DOS_TIME_MIDNIGHT)
    writeU16(cv, 14, DOS_DATE_1980_01_01)
    writeU32(cv, 16, crc)
    writeU32(cv, 20, size) // compressed size
    writeU32(cv, 24, size) // uncompressed size
    writeU16(cv, 28, nameBytes.length)
    writeU16(cv, 30, 0) // extra field length
    writeU16(cv, 32, 0) // comment length
    writeU16(cv, 34, 0) // disk number
    writeU16(cv, 36, 0) // internal attributes
    writeU32(cv, 38, 0) // external attributes
    writeU32(cv, 42, localHeaderOffset)
    central.set(nameBytes, 46)

    centralRecords.push(central)
  }

  const centralOffset = offset
  let centralSize = 0
  for (const record of centralRecords) {
    parts.push(record)
    centralSize += record.length
  }

  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  writeU32(ev, 0, 0x06054b50) // end of central directory signature
  writeU16(ev, 4, 0) // disk number
  writeU16(ev, 6, 0) // central directory start disk
  writeU16(ev, 8, entries.length) // entries on this disk
  writeU16(ev, 10, entries.length) // total entries
  writeU32(ev, 12, centralSize)
  writeU32(ev, 16, centralOffset)
  writeU16(ev, 20, 0) // comment length
  parts.push(eocd)

  return new Blob(parts, { type: 'application/zip' })
}
