// Count text lines, not Docker records. A final newline terminates its line.
export function logLines(text: string, filter: string) {
  const lines = text ? text.split('\n') : []
  if (text.endsWith('\n')) lines.pop()
  if (!filter) return { text, total: lines.length, count: lines.length }
  const needle = filter.toLowerCase()
  const matches = lines.filter((line) => line.toLowerCase().includes(needle))
  return { text: matches.join('\n'), total: lines.length, count: matches.length }
}
