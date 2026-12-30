import { createUseCloudClient } from '@usecloud/app-sdk'

export type FamilyShareAccess = 'view' | 'edit'
export interface FolderViewData {
  id: string
  name: string
  owned: boolean
  capabilities: { view: boolean; edit: boolean; share: boolean; delete: boolean }
}
export interface EntryViewData {
  name: string
  path: string
  kind: 'file' | 'directory' | 'symlink'
}
export interface GrantViewData {
  member: string
  access: FamilyShareAccess
  active: boolean
}
// These IDs are opaque family subjects supplied by the Files member picker,
// not Core Settings account IDs or display names.
export interface FamilyMemberData {
  id: string
  name: string
}
export interface FamilyFolderList {
  myFolders: FolderViewData[]
  sharedWithMe: FolderViewData[]
}
export interface FamilyFilter {
  q: string
  sort: 'name' | 'size' | 'modified' | 'type'
}
export interface FamilyEntriesPage {
  q?: string
  sort?: FamilyFilter['sort']
  entries: (EntryViewData & { size: number; modifiedAt: string })[]
  total: number
  offset: number
  limit: number
}

const api = createUseCloudClient('files')
const route = (resource: string, params?: Record<string, string>) =>
  '/family/' + resource + (params ? '?' + new URLSearchParams(params).toString() : '')
const json = (method: 'POST' | 'PUT', body: object): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/** Ordinary API methods only. No identity/capability inference, no operation
 * on import, and no integration with production Files navigation yet. */
export const familyApi = {
  folders: (signal?: AbortSignal) => api.request<FamilyFolderList>(route('folders'), { signal }),
  createFolder: (name: string) =>
    api.request<FolderViewData>(route('folders'), json('POST', { name })),
  members: (signal?: AbortSignal) =>
    api.request<{ members: FamilyMemberData[] }>(route('members'), { signal }),
  grants: (folder: string, signal?: AbortSignal) =>
    api.request<{ grants: GrantViewData[] }>(route('grants', { folder }), { signal }),
  setGrant: (folder: string, member: string, access: FamilyShareAccess) =>
    api.request<void>(route('grants', { folder }), json('PUT', { member, access })),
  revokeGrant: (folder: string, member: string) =>
    api.request<void>(route('grants', { folder, member }), { method: 'DELETE' }),
  entries: async (
    folder: string,
    path: string,
    offset = 0,
    limit = 100,
    signal?: AbortSignal,
    filter?: FamilyFilter,
  ) => {
    const params: Record<string, string> = {
      folder,
      path,
      offset: String(offset),
      limit: String(limit),
    }
    const filtered = filter && (filter.q !== '' || filter.sort !== 'name')
    if (filtered) {
      if (filter.q) params.q = filter.q
      params.sort = filter.sort
    }
    const page = await api.request<FamilyEntriesPage>(route('entries', params), {
      signal,
      cache: 'no-store',
    })
    // A legacy service can answer 200 with an unfiltered page.
    if (
      filtered &&
      (page.q !== filter.q ||
        page.sort !== filter.sort ||
        page.offset !== offset ||
        page.limit !== limit ||
        !Number.isSafeInteger(page.total) ||
        page.total < 0 ||
        page.total > 50000 ||
        page.entries.length !== Math.min(limit, Math.max(0, page.total - offset)))
    ) {
      throw new Error('Folder search was not confirmed.')
    }
    return page
  },
  createDirectory: (folder: string, path: string) =>
    api.request<void>(route('directories', { folder }), json('POST', { path })),
  uploadNew: (folder: string, path: string, file: File) =>
    api.request<void>(route('content', { folder, path }), { method: 'PUT', body: file }),
}

// The server supplies the attachment. No active content rendering is added.
export function familyAttachmentURL(folder: string, path: string) {
  return '/api/apps/files' + route('content', { folder, path })
}
