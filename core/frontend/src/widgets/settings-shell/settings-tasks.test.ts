import { expect, it } from 'vitest'

import { destinations, findSettings } from './settings-tasks'

it('links only to existing sections and views', () => {
  const tasks = findSettings('', true)
  expect(new Set(tasks.map((task) => task.id))).toEqual(
    new Set(destinations.map((task) => task.id)),
  )
  expect(tasks.filter((task) => task.view).map((task) => [task.id, task.view])).toEqual([
    ['apps', 'migration'],
    ['apps', 'runtime'],
    ['users', 'family'],
  ])
})
it('does not expose admin views to users or unconfirmed sessions', () => {
  for (const term of ['family', 'household', 'runtime', 'ups', 'publisher', 'smart', 'updates']) {
    expect(findSettings(term, false)).toEqual([])
    expect(findSettings(term, true)).toHaveLength(1)
  }
  expect(findSettings('migration', false)[0]?.view).toBe('migration')
})
it('matches literal terms across task and section with no URL interpolation', () => {
  expect(findSettings('  verSION  ABOUT ', false).map((task) => task.id)).toEqual(['about'])
  expect(findSettings('dark theme', false)[0]?.id).toBe('appearance')
  for (const term of ['.*', '?section=apps', '<script>'])
    expect(findSettings(term, true)).toEqual([])
})
