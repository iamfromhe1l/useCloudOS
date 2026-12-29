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

// Reserve every real name, including folders without grants. Ordinals are
// presentation only, stable across reordering, never mutation identifiers.
export function distinctLabels<T extends { id: string; name: string }>(roster: readonly T[]): T[] {
  const groups = new Map<string, string[]>()
  for (const { id, name } of roster) {
    const group = groups.get(name) ?? []
    group.push(id)
    groups.set(name, group)
  }
  const labels = new Map<string, string>()
  for (const [name, ids] of groups) {
    if (ids.length < 2) continue
    let ordinal = 0
    for (const id of ids.sort()) {
      let label
      do {
        label = name + ' · ' + ++ordinal
      } while (groups.has(label))
      labels.set(id, label)
    }
  }
  return roster.map((item) =>
    labels.has(item.id) ? { ...item, name: labels.get(item.id)! } : item,
  )
}

export function sharingSummary(roster: readonly FamilyMember[], grants: readonly GrantViewData[]) {
  const members = distinctLabels(roster)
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
  const member = distinctLabels(members).find((item) => item.id === memberId)
  if (!member) return undefined
  const active = grants.filter((grant) => grant.member === memberId && grant.active)
  if (access === undefined)
    return active.length === 0 ? 'Access removed for ' + member.name + '.' : undefined
  if (active.length === 1 && active[0]?.access === access)
    return (access === 'view' ? 'View' : 'Edit') + ' access confirmed for ' + member.name + '.'
  return undefined
}
