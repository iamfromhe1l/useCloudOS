const encoder = new TextEncoder()
const MAX_NAME_BYTES = 255
const MAX_EXT_BYTES = 64

function splitStemExt(name: string): [string, string] {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return [name, '']
  const ext = name.slice(dot)
  if (encoder.encode(ext).length > MAX_EXT_BYTES) return [name, '']
  return [name.slice(0, dot), ext]
}

function truncateStem(stem: string, maxBytes: number): string {
  if (maxBytes <= 0) return ''
  let bytes = 0
  let end = 0
  for (const ch of stem) {
    const size = encoder.encode(ch).length
    if (bytes + size > maxBytes) break
    bytes += size
    end += ch.length
  }
  return stem.slice(0, end)
}

export function allocateCopyNames(sources: readonly string[], taken: readonly string[]): string[] {
  const used = new Set<string>(taken)
  for (const source of sources) used.add(source)

  const destinations: string[] = []
  for (const source of sources) {
    const [stem, ext] = splitStemExt(source)
    for (let count = 1; ; count++) {
      const suffix = (count === 1 ? ' copy' : ` copy ${count}`) + ext
      const name = truncateStem(stem, MAX_NAME_BYTES - encoder.encode(suffix).length) + suffix
      if (!used.has(name)) {
        used.add(name)
        destinations.push(name)
        break
      }
    }
  }
  return destinations
}
