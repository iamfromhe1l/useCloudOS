// Presentation-only view data. IDs are opaque to the components. The owning
// application supplies confirmed display values; no identity or access checks
// are performed here.
export type FamilySection = 'mine' | 'shared'
export type SharedAccess = 'view' | 'edit'
export type FolderAccess = 'owner' | SharedAccess
export type ViewState<T> =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; value: T }

export interface FamilyFolderSummary {
  id: string
  name: string
  ownerName: string
  access: FolderAccess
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
  entries: ViewState<readonly { id: string; name: string; kind: 'file' | 'folder' }[]>
  // Supplied only when the parent has a confirmed sharing view. A missing
  // view is not evidence of privacy or an empty membership list.
  sharing?: ViewState<{
    members: readonly FamilyMember[]
    shares: readonly FamilyShare[]
  }>
}
