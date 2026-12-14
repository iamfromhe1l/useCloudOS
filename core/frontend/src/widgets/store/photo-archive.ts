// Discovery copy only. Never use these terms to identify or trust an installed package.
const archiveTerms = new Set([
  'immich',
  'photos',
  'photo archive',
  'фото',
  'фотоархив',
  'фотоархив immich',
])

export function showArchiveGuide(
  query: string,
  confirmed: boolean,
  installedOnly: boolean,
  resultCount: number,
) {
  return (
    confirmed &&
    !installedOnly &&
    resultCount === 0 &&
    archiveTerms.has(query.trim().toLowerCase().replace(/\s+/g, ' '))
  )
}
