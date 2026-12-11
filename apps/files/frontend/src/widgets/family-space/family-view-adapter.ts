import type {
  FamilyEntry,
  FamilyFolderSummary,
  FamilyMember,
  FamilyShare,
  SharedAccess,
} from './types'

// Shapes from FAMILY-FOUNDATION.md at 8e82879. Pure presentation mapping,
// not an HTTP client or a substitute for the server's access decision.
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
  access: SharedAccess
  active: boolean
}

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

export function sharingSummary(members: readonly FamilyMember[], grants: readonly GrantViewData[]) {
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
