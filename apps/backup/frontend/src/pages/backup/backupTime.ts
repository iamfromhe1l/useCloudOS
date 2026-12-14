export function parseBackupTime(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(value)
  ) {
    return null
  }
  const timestamp = new Date(value)
  if (
    Number.isNaN(timestamp.getTime()) ||
    timestamp.toISOString().slice(0, 19) !== value.slice(0, 19)
  ) {
    return null
  }
  return timestamp
}
