import { expect, it } from 'vitest'

import { planFolder } from './plan'

function local(relative: string, name = relative.split('/').at(-1) ?? '') {
  const file = new File(['x'], name)
  return Object.defineProperty(file, 'webkitRelativePath', { value: relative })
}

it('anchors each step to the reviewed directory and creates shared parents once', () => {
  const plan = planFolder([local('旅行/a/photo'), local('旅行/a/map')], 'Docs', 2)
  expect(plan.steps.map((s) => s.path)).toEqual([
    'Docs/旅行',
    'Docs/旅行/a',
    'Docs/旅行/a/photo',
    'Docs/旅行/a/map',
  ])
  expect(plan.bytes).toBe(2)
})

it.each([
  'a',
  '/a/b',
  'a//b',
  'a/./b',
  'a/../b',
  'a/.upload-x/y',
  'a/%2e',
  'a/b\\c',
  'a/\u0000b',
  'a/\u202eb',
  'a/\ud800',
  'C:/x',
  'a/' + 'é'.repeat(128),
  'a/'.repeat(13) + 'x',
])('rejects unsafe directory selection %j', (path) => {
  expect(() => planFolder([local(path)], '', 9)).toThrow()
})

it('rejects missing paths, mismatched leaves, unsafe destinations and unsupported objects', () => {
  expect(() => planFolder([], '', 1)).toThrow()
  expect(() => planFolder([new File([], 'x')], '', 1)).toThrow()
  expect(() => planFolder([local('a/x', 'y')], '', 1)).toThrow()
  expect(() => planFolder([local('a/x')], '../Docs', 1)).toThrow()
  expect(() => planFolder([local('a/x')], ('a'.repeat(255) + '/').repeat(16) + 'x', 1)).toThrow()
  expect(() =>
    planFolder([{ webkitRelativePath: 'a/x', name: 'x', size: 0 } as File], '', 1),
  ).toThrow()
})

it.each([
  ['a/x', 'b/x'],
  ['a/x', 'a/x'],
  ['a/x', 'a/X'],
  ['a/x', 'a/x/y'],
  ['a/x/y', 'a/x'],
  ['a/e\u0301/y', 'a/é/x'],
])('rejects conflicting paths %s and %s', (a, b) => {
  expect(() => planFolder([local(a), local(b)], '', 2)).toThrow()
})

it('bounds total bytes, file count, operation count and depth', () => {
  const files = Array.from({ length: 20 }, (_, i) => local('a/' + i))
  expect(planFolder(files, '', 20).count).toBe(20)
  expect(() => planFolder(files, '', 19)).toThrow()
  expect(() => planFolder(files, '', NaN)).toThrow()
  expect(() => planFolder([...files, local('a/x')], '', 21)).toThrow()
  expect(() =>
    planFolder(
      files.map((_, i) => local('a/' + i + '/b/x')),
      '',
      20,
    ),
  ).toThrow()
  expect(planFolder([local('a/'.repeat(12) + 'x')], '', 1).steps).toHaveLength(13)
})
