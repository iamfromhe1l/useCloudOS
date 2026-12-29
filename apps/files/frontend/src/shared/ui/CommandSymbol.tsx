/** File-specific Material symbols use the same mask as the entry icons. */
export function CommandSymbol({ source }: { source: string }) {
  return (
    <span
      aria-hidden="true"
      className="size-5 shrink-0 bg-current"
      style={{ maskImage: `url("${source}")`, maskSize: 'contain', maskRepeat: 'no-repeat' }}
    />
  )
}
