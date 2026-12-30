import { afterEach, expect, it, vi } from 'vitest'

import { familyApi, familyAttachmentURL } from './index'

afterEach(() => vi.unstubAllGlobals())
it('uses the existing Files SDK with ordinary family responses and opaque picker identifiers', async () => {
  const pickerId = 'family-picker-example'
  const folder = {
    id: 'folder-example',
    name: 'Example folder',
    owned: true,
    capabilities: { view: true, edit: true, share: true, delete: false },
  }
  const received: { path: string; method: string; body: BodyInit | null | undefined }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost')
      const method = init?.method ?? 'GET'
      received.push({ path: url.pathname + url.search, method, body: init?.body })
      expect(init?.credentials).toBe('same-origin')
      if (method !== 'GET') return Promise.resolve(new Response(null, { status: 204 }))
      const data = url.pathname.endsWith('/folders')
        ? { myFolders: [folder], sharedWithMe: [] }
        : url.pathname.endsWith('/members')
          ? { members: [{ id: pickerId, name: 'Example member' }] }
          : url.pathname.endsWith('/grants')
            ? { grants: [{ member: pickerId, access: 'view', active: true }] }
            : { entries: [], total: 0, offset: 0, limit: 100 }
      return Promise.resolve(new Response(JSON.stringify(data), { status: 200 }))
    }),
  )
  expect(await familyApi.folders()).toEqual({ myFolders: [folder], sharedWithMe: [] })
  const { members } = await familyApi.members()
  expect(members[0]?.id).toBe(pickerId)
  await familyApi.grants(folder.id)
  await familyApi.entries(folder.id, 'Example documents')
  await familyApi.setGrant(folder.id, members[0]!.id, 'edit')
  await familyApi.revokeGrant(folder.id, members[0]!.id)
  await familyApi.createDirectory(folder.id, 'Example documents')
  const file = new File(['fictional'], 'Example.txt', { type: 'text/plain' })
  await familyApi.uploadNew(folder.id, 'Example.txt', file)
  expect(received).toEqual([
    { path: '/api/apps/files/family/folders', method: 'GET', body: undefined },
    { path: '/api/apps/files/family/members', method: 'GET', body: undefined },
    { path: '/api/apps/files/family/grants?folder=folder-example', method: 'GET', body: undefined },
    {
      path: '/api/apps/files/family/entries?folder=folder-example&path=Example+documents&offset=0&limit=100',
      method: 'GET',
      body: undefined,
    },
    {
      path: '/api/apps/files/family/grants?folder=folder-example',
      method: 'PUT',
      body: JSON.stringify({ member: pickerId, access: 'edit' }),
    },
    {
      path: '/api/apps/files/family/grants?folder=folder-example&member=family-picker-example',
      method: 'DELETE',
      body: undefined,
    },
    {
      path: '/api/apps/files/family/directories?folder=folder-example',
      method: 'POST',
      body: JSON.stringify({ path: 'Example documents' }),
    },
    {
      path: '/api/apps/files/family/content?folder=folder-example&path=Example.txt',
      method: 'PUT',
      body: file,
    },
  ])
  expect(familyAttachmentURL(folder.id, 'Example document.txt')).toBe(
    '/api/apps/files/family/content?folder=folder-example&path=Example+document.txt',
  )
})
it('preserves ordinary unavailability rather than returning a fabricated empty list', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { message: 'Unavailable' } }), { status: 503 }),
    ),
  )
  await expect(familyApi.folders()).rejects.toMatchObject({ status: 503 })
})

it('uses the returned folder view on ordinary create confirmation', async () => {
  const folder = {
    id: 'new-example',
    name: 'Example folder',
    owned: true,
    capabilities: { view: true, edit: true, share: true, delete: false },
  }
  const fetch = vi.fn(async () => new Response(JSON.stringify(folder), { status: 201 }))
  vi.stubGlobal('fetch', fetch)
  expect(await familyApi.createFolder('Example folder')).toEqual(folder)
  expect(fetch).toHaveBeenCalledWith(
    '/api/apps/files/family/folders',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ name: 'Example folder' }) }),
  )
})

it('sends only the selected folder and confirms search, sort and page before use', async () => {
  const signal = new AbortController().signal
  const page = { q: 'résumé +1', sort: 'size', entries: [], limit: 100, offset: 100, total: 100 }
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(page))
    .mockResolvedValueOnce(Response.json({ ...page, q: undefined, sort: undefined }))
    .mockResolvedValueOnce(Response.json({ ...page, offset: 0 }))
    .mockResolvedValueOnce(Response.json({ ...page, total: 102 }))
    .mockResolvedValueOnce(Response.json({ ...page, sort: 'type' }))
  vi.stubGlobal('fetch', fetch)
  const read = () =>
    familyApi.entries('abc', 'Albums', 100, 100, signal, { q: page.q, sort: 'size' })
  await expect(read()).resolves.toMatchObject(page)
  expect(fetch).toHaveBeenCalledWith(
    '/api/apps/files/family/entries?folder=abc&path=Albums&offset=100&limit=100&q=r%C3%A9sum%C3%A9+%2B1&sort=size',
    expect.objectContaining({ signal, cache: 'no-store' }),
  )
  for (let i = 0; i < 4; i++) await expect(read()).rejects.toThrow('not confirmed')
})
