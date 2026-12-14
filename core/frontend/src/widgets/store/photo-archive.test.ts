import { expect, it } from 'vitest'

import { showArchiveGuide } from './photo-archive'

it('limits archive guidance to confirmed empty searches outside Installed', () => {
  for (const term of [' IMMICH ', 'photo  archive', 'Фотоархив', 'photos']) {
    expect(showArchiveGuide(term, true, false, 0)).toBe(true)
    expect(showArchiveGuide(term, false, false, 0)).toBe(false)
    expect(showArchiveGuide(term, true, true, 0)).toBe(false)
    expect(showArchiveGuide(term, true, false, 1)).toBe(false)
  }
  for (const term of ['', 'files', 'immich clone']) {
    expect(showArchiveGuide(term, true, false, 0)).toBe(false)
  }
})
