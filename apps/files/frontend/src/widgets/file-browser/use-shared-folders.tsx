import { type ReactNode, useState } from 'react'

import { useEntries, useStorageRoot } from '@/entities/file-entry'

import { favoriteStatus, pinFolder } from './favorites'
import { FileStorageLocations } from './FileStorageLocations'
import { SharedFavorites } from './SharedFavorites'
import { storageCapacity } from './storage-capacity'
import type { useFolderNavigation } from './use-folder-navigation'
import type { useFolderView } from './use-folder-view'

export function useSharedFolders(
  view: ReturnType<typeof useFolderView>,
  navigation: ReturnType<typeof useFolderNavigation>,
  inbox: string,
  areas?: ReactNode,
) {
  const { sort, hidden, search, offset, resetFolderView } = view
  const { path, navigateFromEntry, locationRef } = navigation
  const [favorites, setFavorites] = useState<string[]>([])
  // Keep the current visit guarded even if the shortcut is removed mid-read.
  const [unpinnedVisit, setUnpinnedVisit] = useState<string | null>(null)
  const [hasPinned, setHasPinned] = useState(false)
  const root = useStorageRoot()
  const entries = useEntries(
    path,
    sort,
    hidden,
    offset,
    search,
    (!!inbox && path === inbox) || favorites.includes(path),
  )
  const status = favoriteStatus(root, entries)
  const checkingFavorite = (favorites.includes(path) || path === unpinnedVisit) && status !== null
  if (unpinnedVisit !== null && (unpinnedVisit !== path || !checkingFavorite))
    setUnpinnedVisit(null)
  const visible = checkingFavorite ? [] : (entries.data?.entries ?? [])
  const shortcuts = (
    <SharedFavorites
      path={path}
      paths={favorites}
      status={
        status ??
        (!favorites.includes(path) && (search || offset)
          ? 'Return to the unfiltered first page to pin.'
          : null)
      }
      pin={() => {
        setHasPinned(true)
        setFavorites((previous) => pinFolder(previous, path))
      }}
      remove={(folder) => {
        if (folder === path && checkingFavorite) setUnpinnedVisit(path)
        setFavorites((previous) => previous.filter((item) => item !== folder))
      }}
      open={(folder) => {
        if (root.isError) void root.refetch()
        if (folder !== path) navigateFromEntry(folder)
        else {
          resetFolderView()
          locationRef.current?.focus()
          if (!search && !offset) void entries.refetch()
        }
      }}
    />
  )

  const compactFavorites =
    path || favorites.length > 0 || hasPinned ? (
      <details className="mb-2 min-w-0">
        <summary className="min-h-11 cursor-pointer py-3 text-label-large">
          Favorites · this session
        </summary>
        {shortcuts}
      </details>
    ) : null

  const capacity = storageCapacity(root.data, root.isError)
  const sidebar = (
    <FileStorageLocations
      areas={areas}
      page={!entries.isError && !entries.isPlaceholderData && !entries.isFetching ? visible : []}
      path={path}
      navigate={navigation.navigate}
      capacity={capacity}
    >
      {shortcuts}
    </FileStorageLocations>
  )
  return { root, entries, visible, checkingFavorite, sidebar, capacity, compactFavorites }
}
