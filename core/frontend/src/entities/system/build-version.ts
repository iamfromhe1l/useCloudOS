export interface CoreBuildVersion {
  version: string
  commit: string | null
  buildTime: string | null
}

export function parseCoreBuildVersion(input: unknown): CoreBuildVersion {
  if (typeof input !== 'object' || input === null) {
    throw new Error('invalid build version payload')
  }
  const raw = input as Record<string, unknown>
  if (typeof raw.version !== 'string') {
    throw new Error('invalid build version payload')
  }
  const version = raw.version.trim()
  if (version.length === 0 || version.length > 64) {
    throw new Error('invalid build version payload')
  }
  const commit =
    typeof raw.commit === 'string' && /^[0-9a-fA-F]{7,40}$/.test(raw.commit) ? raw.commit : null
  const bt = raw.build_time
  const buildTime =
    typeof bt === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(bt) &&
    !Number.isNaN(Date.parse(bt)) &&
    new Date(bt).toISOString().replace('.000Z', 'Z') === bt
      ? bt
      : null
  return { version, commit, buildTime }
}
