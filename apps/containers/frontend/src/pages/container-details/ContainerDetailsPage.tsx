import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'

import { ContainerDetailsApp } from '@/widgets/container-details'
import { useContainerNavigator } from '@/widgets/containers-app'

import styles from './Workspace.module.css'

export function ContainerDetailsPage() {
  const { id = '' } = useParams()
  const workspace = useRef<HTMLDivElement>(null)
  const signal = useRef<HTMLSpanElement>(null)
  const [wide, setWide] = useState(false)
  const navigator = useContainerNavigator(id, wide)
  useEffect(() => {
    const element = workspace.current
    const indicator = signal.current
    if (!element || !indicator || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const split = entry.contentRect.width > 0
      const navigation = element.querySelector('nav[aria-label="Container inventory"]')
      const region = navigation?.closest('[role="region"]')
      const destinations = element.querySelector('[aria-label="Container destinations"]')
      if (
        !split &&
        ((region ?? navigation)?.matches(':focus-within') || destinations?.matches(':focus-within'))
      ) {
        element.querySelector<HTMLAnchorElement>('[data-inventory-back]')?.focus()
      }
      setWide(split)
    })
    observer.observe(indicator)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={workspace} className={styles.frame}>
      <span aria-hidden="true" ref={signal} className={styles.signal} />
      <ContainerDetailsApp
        id={id}
        wide={wide}
        startSidebar={wide ? navigator.list : undefined}
        navigationSidebar={wide ? navigator.navigation : undefined}
      />
    </div>
  )
}
