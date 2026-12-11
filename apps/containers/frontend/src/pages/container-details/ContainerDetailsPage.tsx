import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'

import { ContainerDetailsApp } from '@/widgets/container-details'
import { ContainerNavigator } from '@/widgets/containers-app'

import styles from './Workspace.module.css'

export function ContainerDetailsPage() {
  const { id = '' } = useParams()
  const workspace = useRef<HTMLDivElement>(null)
  const signal = useRef<HTMLSpanElement>(null)
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const element = workspace.current
    const indicator = signal.current
    if (!element || !indicator || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const split = entry.contentRect.width > 0
      if (!split && element.querySelector('nav:focus-within')) {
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
      <div className={styles.workspace} data-split={wide}>
        {wide && <ContainerNavigator selected={id} />}
        <div className={styles.detail}>
          <ContainerDetailsApp key={id} id={id} wide={wide} />
        </div>
      </div>
    </div>
  )
}
