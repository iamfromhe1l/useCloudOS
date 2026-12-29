import type { EntryViewData, FolderViewData, GrantViewData } from '@/shared/api/family'

import type {
  FamilyEntry,
  FamilyFolderSummary,
  FamilyMember,
  FamilyShare,
  SharedAccess,
} from './types'
export type { EntryViewData, FolderViewData, GrantViewData } from '@/shared/api/family'

// Pure presentation mapping, not an HTTP client or a substitute for the server's access decision.
export function folderSummary(folder: FolderViewData): FamilyFolderSummary | undefined {
  if (!folder.capabilities.view) return undefined
  return {
    id: folder.id,
    name: folder.name,
    access: folder.owned ? 'owner' : folder.capabilities.edit ? 'edit' : 'view',
    canAdd: folder.capabilities.edit,
    canShare: folder.owned && folder.capabilities.share,
  }
}

export function entrySummary(entry: EntryViewData): FamilyEntry {
  return {
    path: entry.path,
    name: entry.name,
    kind: entry.kind === 'directory' ? 'folder' : entry.kind === 'file' ? 'file' : 'other',
  }
}

// Use the same roster for the report, picker and confirmation. Numbers distinguish
// names in this roster only. They never identify the subject of an operation.
export function memberLabels(roster: readonly FamilyMember[]) {
  const names = new Map<string, string[]>()
  for (const { id, name } of roster) {
    const ids = names.get(name) ?? []
    ids.push(id)
    names.set(name, ids)
  }
  for (const ids of names.values()) ids.sort()
  const used = new Set(names.keys())
  return roster.map((member) => {
    const ids = names.get(member.name)!
    if (ids.length === 1) return member
    let name = member.name + ' · ' + (ids.indexOf(member.id) + 1)
    while (used.has(name)) name += '•'
    return { ...member, name }
  })
}

export function sharingSummary(roster: readonly FamilyMember[], grants: readonly GrantViewData[]) {
  const members = memberLabels(roster)
  const shares: FamilyShare[] = grants
    .filter((grant) => grant.active)
    .map((grant) => ({
      id: grant.member,
      name:
        members.find((member) => member.id === grant.member)?.name ?? 'Member details unavailable',
      access: grant.access,
    }))
  return { members, shares, inactiveCount: grants.filter((grant) => !grant.active).length }
}

export function confirmSharingChange(
  members: readonly FamilyMember[],
  grants: readonly GrantViewData[],
  memberId: string,
  access?: SharedAccess,
) {
  const member = memberLabels(members).find((item) => item.id === memberId)
  if (!member) return undefined
  const active = grants.filter((grant) => grant.member === memberId && grant.active)
  if (access === undefined)
    return active.length === 0 ? 'Access removed for ' + member.name + '.' : undefined
  if (active.length === 1 && active[0]?.access === access)
    return (access === 'view' ? 'View' : 'Edit') + ' access confirmed for ' + member.name + '.'
  return undefined
}
