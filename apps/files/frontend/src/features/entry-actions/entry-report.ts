async function boundedJSON(body: ReadableStream<Uint8Array>, canonical: boolean) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let text = ''
  let left = 256 * 1024
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        text += decoder.decode()
        const data: unknown = JSON.parse(text)
        if (canonical) {
          // The gateway emits compact JSON. Reject duplicate keys and rounded
          // numeric tokens, allowing Go's HTML-safe escaping in file names.
          const raw = JSON.stringify(data)
          if (
            text !== raw &&
            text !==
              raw.replace(
                /[<>&\u2028\u2029]/g,
                (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
              )
          )
            return null
        }
        return data
      }
      left -= value.byteLength
      if (left < 0) return null
      text += decoder.decode(value, { stream: true })
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
}

export async function readEntryReport<T>(
  route: 'duplicate-insights' | 'folder-compare' | 'integrity' | 'tree-search',
  query: URLSearchParams,
  cancel: AbortSignal,
  decode: (data: unknown) => T,
  failure?: (status: number) => T,
) {
  const signal = AbortSignal.any([
    cancel,
    AbortSignal.timeout(route === 'folder-compare' ? 18000 : 12000),
  ])
  try {
    const response = await fetch('/api/apps/files/' + route + '?' + query, {
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      headers: { Accept: 'application/json' },
    })
    if (response.status === 401 || response.status === 403) return 'denied'
    if (response.status === 429) return 'busy'
    if (response.status === 408) return 'cancelled'
    if (response.status === 504) return 'timeout'
    if (response.status !== 200 && failure) return failure(response.status)
    if (
      response.status !== 200 ||
      !response.body ||
      response.headers.get('content-type')?.split(';')[0] !== 'application/json'
    )
      return 'unavailable'
    const data = await boundedJSON(response.body, route !== 'duplicate-insights')
    signal.throwIfAborted()
    return decode(data)
  } catch {
    return cancel.aborted ? 'cancelled' : signal.aborted ? 'timeout' : 'unavailable'
  }
}
