import { useRef, useState } from 'react'

export function useFolderView() {
  const [selection, setSelection] = useState<Set<string> | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [sort, setSort] = useState('name')
  const [hidden, setHidden] = useState(false)
  function changeListing<T>(set: (value: T) => void) {
    return (value: T) => {
      set(value)
      setOffset(0)
      setSelection(null)
    }
  }
  const [offset, setOffset] = useState(0)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  function resetFolderView() {
    setOffset(0)
    setDraft('')
    setSearch('')
    setSelection(null)
  }
  function submitSearch(query: string, refetch: () => unknown) {
    if (query === search && offset === 0) {
      void refetch()
    }
    setSearch(query)
    setOffset(0)
    setSelection(null)
  }
  function clearSearch(refetch: () => unknown) {
    setDraft('')
    submitSearch('', refetch)
    searchInput.current?.focus()
  }
  function toggleEntry(path: string) {
    setSelection((current) => {
      if (!current) return current
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }
  return {
    sort,
    hidden,
    setSort: changeListing<string>(setSort),
    setHidden: changeListing<boolean>(setHidden),
    offset,
    setOffset,
    draft,
    setDraft,
    search,
    submitSearch,
    clearSearch,
    searchInput,
    selection,
    setSelection,
    toggleEntry,
    resetFolderView,
  }
}
