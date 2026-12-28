import { afterEach, expect, it, vi } from 'vitest'

import type { InstalledApplication } from '@/entities/application'

import {
  checkInstall,
  clearReference,
  installKey,
  pendingInstall,
  readReference,
  reserveReference,
} from './install-attempt'

const digest = 'b'.repeat(64)
const app = {
  digest,
  status: 'running',
  manifest: { metadata: { id: 'sample', version: '1.0.0' } },
} as InstalledApplication
const key = installKey({ id: 'fixture', role: 'admin' }, 'sample')!
afterEach(() => {
  sessionStorage.clear()
  vi.unstubAllGlobals()
})
it('does not share a pending attempt across roles, apps or admins or overwrite one on repeat', () => {
  const ref = reserveReference(key, digest, '1.0.0')!
  expect(readReference(key)).toEqual(ref)
  expect(reserveReference(key, digest, '1.0.0')).toBeUndefined()
  expect(installKey({ id: 'fixture', role: 'user' }, 'sample')).toBeNull()
  expect(pendingInstall(installKey({ id: 'second', role: 'admin' }, 'sample'))).toBe(false)
  expect(pendingInstall(installKey({ id: 'fixture', role: 'admin' }, 'another'))).toBe(false)
  clearReference(key, { ...ref, attempt: 'other' })
  expect(pendingInstall(key)).toBe(true)
  clearReference(key, ref)
  expect(pendingInstall(key)).toBe(false)
})
it('does not use partial or malformed references', () => {
  sessionStorage.setItem(key, '{}')
  expect(readReference(key)).toBeUndefined()
  expect(pendingInstall(key)).toBe(true)
})
it('requires a receipt even with identical current bytes and ignores incomplete reads', async () => {
  const ref = reserveReference(key, digest, '1.0.0')!
  let result = 'unknown'
  const fetch = vi.fn(() => Promise.resolve(Response.json({ result })))
  vi.stubGlobal('fetch', fetch)
  const read = vi.fn(async () => [app])
  const check = () => checkInstall('sample', ref, new AbortController().signal, read)
  expect((await check()).confirmed).toBe(false)
  expect(read).not.toHaveBeenCalled()
  result = 'registered'
  expect((await check()).message).toContain('Running.')
  read.mockResolvedValueOnce([app, app])
  expect((await check()).confirmed).toBe(false)
  read.mockResolvedValueOnce([{ ...app, digest: 'other' }])
  expect((await check()).message).toContain('different package')
  read.mockResolvedValueOnce([])
  expect((await check()).message).toContain('no longer listed')
  result = 'rejected'
  expect((await check()).message).toContain('listed separately')
  read.mockResolvedValueOnce([])
  expect((await check()).message).toContain('review the package')
  expect(fetch).toHaveBeenCalledWith(
    '/api/v1/apps/sample/install-attempt/' + ref.attempt + '?digest=' + digest,
    expect.objectContaining({ cache: 'no-store' }),
  )
})
