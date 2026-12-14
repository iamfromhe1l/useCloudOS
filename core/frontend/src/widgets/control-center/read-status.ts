/** A retained value is not a confirmed current read while a query is active or paused. */
export function activeRead(
  state: { fetchStatus: 'idle' | 'fetching' | 'paused'; isPending: boolean },
  checking: string,
  lastKnown?: string,
): string | undefined {
  const caption =
    state.fetchStatus === 'paused'
      ? 'Waiting for connection…'
      : state.fetchStatus === 'fetching' || state.isPending
        ? checking
        : undefined
  return caption && lastKnown ? caption + ' Last known: ' + lastKnown : caption
}
