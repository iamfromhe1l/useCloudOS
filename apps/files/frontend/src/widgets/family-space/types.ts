// Confirmed presentation data only. The parent owns actual access and operations.
export type FamilySection = 'mine' | 'shared'
export type SharedAccess = 'view' | 'edit'
export type FolderAccess = 'owner' | SharedAccess
export type ViewState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; value: T }

export interface FamilyFolderSummary {
  id: string
  name: string
  access: FolderAccess
  canAdd: boolean
  canShare: boolean
}
export interface FamilyEntry {
  size?: number
  modifiedAt?: string
  path: string
  name: string
  kind: 'file' | 'folder' | 'other'
}
export interface FamilyMember {
  id: string
  name: string
}
export interface FamilyShare extends FamilyMember {
  access: SharedAccess
}
export interface FamilyFolderView {
  folder: FamilyFolderSummary
  path: string
  page?: { total: number; offset: number; limit: number }
  entries: ViewState<readonly FamilyEntry[]>
  // A missing sharing view is not evidence of an empty membership list.
  sharing?: ViewState<{
    members: readonly FamilyMember[]
    shares: readonly FamilyShare[]
    inactiveCount?: number
  }>
}
export type ContentChange =
  { status: 'idle' | 'pending' } | { status: 'success' | 'error'; message: string }
