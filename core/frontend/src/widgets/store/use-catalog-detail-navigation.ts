import { useEffect, useRef, useState } from 'react'

export function useCatalogDetailNavigation() {
  const [selected, setSelected] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const restoreFocus = useRef<string | null>(null)
  const featuredOrigin = useRef(false)
  useEffect(() => {
    if (restoreFocus.current === null) return
    const id = restoreFocus.current
    restoreFocus.current = null
    const root = rootRef.current
    if (!root) return
    const card = Array.from(root.querySelectorAll<HTMLElement>('[data-catalog-app]')).find(
      (el) => el.dataset.catalogApp === id,
    )
    const teaser = featuredOrigin.current
      ? Array.from(root.querySelectorAll<HTMLElement>('[data-featured-app]'))
          .find((el) => el.dataset.featuredApp === id)
          ?.querySelector<HTMLButtonElement>('[data-featured-details]')
      : null
    featuredOrigin.current = false
    const target =
      teaser ??
      card?.querySelector<HTMLButtonElement>('[data-catalog-details]') ??
      searchRef.current
    target?.focus()
  }, [selected])
  const backToCatalog = () => {
    restoreFocus.current = selected
    setSelected(null)
  }
  const openFeatured = (id: string) => {
    featuredOrigin.current = true
    setSelected(id)
  }
  return { selected, setSelected, rootRef, searchRef, backToCatalog, openFeatured }
}
