import { useEffect, useReducer, useRef } from 'react'

import { initialFolderHistory, reduceFolderHistory } from './folder-history'

export function useFolderNavigation(resetFolderView: () => void) {
  const [history, dispatch] = useReducer(reduceFolderHistory, initialFolderHistory)
  const path = history.paths[history.index] ?? ''
  const canGoBack = history.index > 0
  const canGoForward = history.index < history.paths.length - 1
  const locationRef = useRef<HTMLButtonElement>(null)
  const focusLocation = useRef(false)
  useEffect(() => {
    if (focusLocation.current) {
      focusLocation.current = false
      locationRef.current?.focus()
    }
  }, [path])

  function navigate(value: string) {
    if (value === path) return
    dispatch({ type: 'visit', path: value })
    resetFolderView()
  }

  function navigateFromEntry(value: string) {
    if (value !== path) {
      focusLocation.current = true
      navigate(value)
    }
  }

  function stepHistory(type: 'back' | 'forward') {
    if (type === 'back' ? !canGoBack : !canGoForward) return
    dispatch({ type })
    resetFolderView()
  }

  return { path, canGoBack, canGoForward, navigate, navigateFromEntry, stepHistory, locationRef }
}
