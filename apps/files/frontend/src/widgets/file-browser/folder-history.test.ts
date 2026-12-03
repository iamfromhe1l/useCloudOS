import { expect, it } from 'vitest'

import { initialFolderHistory, reduceFolderHistory } from './folder-history'

it('preserves history for duplicate visits and replaces the forward branch on navigation', () => {
  const root = initialFolderHistory
  expect(reduceFolderHistory(root, { type: 'back' })).toBe(root)
  const first = reduceFolderHistory(root, { type: 'visit', path: 'one' })
  const second = reduceFolderHistory(first, { type: 'visit', path: 'two' })
  const back = reduceFolderHistory(second, { type: 'back' })
  expect(reduceFolderHistory(back, { type: 'visit', path: 'one' })).toBe(back)
  expect(reduceFolderHistory(back, { type: 'forward' })).toEqual(second)
  expect(reduceFolderHistory(second, { type: 'forward' })).toBe(second)
  expect(reduceFolderHistory(back, { type: 'visit', path: 'three' })).toEqual({
    paths: ['', 'one', 'three'],
    index: 2,
  })
  expect(root).toEqual({ paths: [''], index: 0 })
})

it('bounds each window to the most recent 50 visits', () => {
  let state = initialFolderHistory
  for (let i = 1; i <= 70; i++)
    state = reduceFolderHistory(state, { type: 'visit', path: 'folder-' + i })
  expect(state.paths).toHaveLength(50)
  expect(state.paths[0]).toBe('folder-21')
  expect(state.paths[state.index]).toBe('folder-70')
  expect(state.index).toBe(49)
})
