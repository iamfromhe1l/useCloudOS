export function precedes(left: Uint8Array, right: Uint8Array) {
  const i = left.findIndex((v, i) => v !== right[i])
  return i < 0 ? left.length < right.length : i < right.length && left[i]! < right[i]!
}
export async function snapshotJson(
  route: string,
  signal: AbortSignal,
  left: number,
  failure: (status: number) => Error,
  accept?: (headers: Headers) => boolean,
) {
  const response = await fetch('/api/apps/backup/' + route, {
    signal,
    redirect: 'error',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (!(
    response.status === 200 &&
    (!accept || accept(response.headers)) &&
    response.headers.get('content-type')?.split(';')[0]?.trim() === 'application/json' &&
    response.body
  )) {
    void response.body?.cancel().catch(() => undefined)
    throw failure(response.status === 200 ? 0 : response.status)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })

  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      left -= value.byteLength
      if (left < 0) throw failure(0)
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode()) as unknown
  } finally {
    void reader.cancel().catch(() => undefined)
  }
}
