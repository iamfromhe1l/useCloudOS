import { familyApi, type FolderViewData, type GrantViewData } from '@/shared/api/family'

import { distinctLabels } from './family-view-adapter'

export async function readOutgoing(folders: readonly FolderViewData[], signal: AbortSignal) {
  const invalid = () => new Error('Incomplete sharing information')
  const rows: { id: string; name: string; grants: GrantViewData[] }[] = []
  const seen = new Set<string>()
  // One owner-only read at a time. Never enumerate folder contents.
  for (const folder of folders) {
    signal.throwIfAborted()
    if (
      typeof folder.id !== 'string' ||
      !folder.id.trim() ||
      typeof folder.name !== 'string' ||
      !folder.name.trim() ||
      seen.has(folder.id) ||
      folder.owned !== true ||
      folder.capabilities.view !== true ||
      folder.capabilities.share !== true
    )
      throw invalid()
    seen.add(folder.id)
  }
  for (const folder of distinctLabels(folders)) {
    signal.throwIfAborted()
    const { grants } = await familyApi.grants(folder.id, signal)
    const active = grants.filter((grant) => {
      if (typeof grant.active !== 'boolean') throw invalid()
      return grant.active
    })
    if (active.length) rows.push({ id: folder.id, name: folder.name, grants: active })
  }
  if (!rows.length) return []
  signal.throwIfAborted()
  const { members } = await familyApi.members(signal)
  if (
    members.some(
      (m) =>
        typeof m.id !== 'string' || !m.id.trim() || typeof m.name !== 'string' || !m.name.trim(),
    )
  )
    throw invalid()
  const ids = new Map(distinctLabels(members).map((member) => [member.id, member.name]))
  if (ids.size !== members.length) throw invalid()
  return rows.map(({ id, name, grants }) => {
    if (
      new Set(grants.map((g) => g.member)).size !== grants.length ||
      grants.some((g) => !ids.has(g.member) || (g.access !== 'view' && g.access !== 'edit'))
    )
      throw invalid()
    return {
      id,
      name,
      shares: grants.map(({ member, access }) => ({ id: member, name: ids.get(member)!, access })),
    }
  })
}
