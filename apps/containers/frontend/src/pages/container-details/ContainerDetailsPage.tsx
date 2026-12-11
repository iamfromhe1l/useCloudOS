import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'

import { ContainerDetailsApp } from '@/widgets/container-details'
import { ContainerNavigator } from '@/widgets/containers-app'

import styles from './Workspace.module.css'

export function ContainerDetailsPage() {
  const { id = '' } = useParams()
  const workspace = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const element = workspace.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const split = element.getBoundingClientRect().width >= 880
      if (!split && element.querySelector('nav:focus-within')) {
        element.querySelector<HTMLAnchorElement>('[data-inventory-back]')?.focus()
      }
      setWide(split)
    })
    observer.observe(element, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={workspace} className={styles.workspace} data-split={wide}>
      {wide && <ContainerNavigator selected={id} />}
      <div className={styles.detail}>
        <ContainerDetailsApp key={id} id={id} wide={wide} />
      </div>
    </div>
  )
}
