import * as Tabs from '@radix-ui/react-tabs'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AppWindow } from '@/entities/application'
import { AppLayout, Icon, type IconName } from '@/shared/ui'

import styles from './SettingsShell.module.css'
const destinations: { id: string; label: string; icon: IconName }[] = [
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'apps', label: 'Apps', icon: 'apps' },
  { id: 'storage', label: 'Storage', icon: 'hardDrive' },
  { id: 'users', label: 'Account & trust', icon: 'checkCircle' },
  { id: 'accessibility', label: 'Accessibility', icon: 'tune' },
  { id: 'system', label: 'Device info', icon: 'dns' },
  { id: 'about', label: 'About', icon: 'info' },
  { id: 'network', label: 'Network', icon: 'networkWifi' },
]
export function SettingsShell({ sections }: { sections: Record<string, ReactNode> }) {
  const layout = useRef<HTMLDivElement>(null)
  const unit = useRef<HTMLSpanElement>(null)
  const [compact, setCompact] = useState(true)
  useLayoutEffect(() => {
    const box = layout.current
    const rem = unit.current
    if (!box || !rem) return
    const measure = () => {
      const width = box.getBoundingClientRect().width
      const remWidth = rem.getBoundingClientRect().width
      setCompact(remWidth === 0 || width < 52.5 * remWidth)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    observer.observe(rem)
    return () => observer.disconnect()
  }, [])
  const [params, setParams] = useSearchParams()
  const navigation = useRef<HTMLDivElement>(null)
  const selected = destinations.some((item) => item.id === params.get('section'))
    ? params.get('section')!
    : 'appearance'
  const requestedSection = useRef(selected)
  useEffect(() => {
    requestedSection.current = selected
  }, [selected])
  function selectSection(section: string) {
    // Radix can emit the same selection from pointer and focus before the
    // route commits. One selection must produce one history entry.
    if (requestedSection.current === section) return
    requestedSection.current = section
    setParams({ section })
  }
  useEffect(() => {
    const list = navigation.current
    if (!list) return
    // Keep the tab in its own scrollport without moving focus out of the panel.
    const reveal = () => {
      const tab = list.querySelector<HTMLElement>('[aria-selected="true"]')
      if (!tab) return
      const rect = tab.getBoundingClientRect()
      const port = compact ? list : list.parentElement
      if (!port) return
      const bounds = port.getBoundingClientRect()
      if (compact) {
        if (rect.left < bounds.left) port.scrollLeft += rect.left - bounds.left
        else if (rect.right > bounds.right) port.scrollLeft += rect.right - bounds.right
      } else {
        if (rect.top < bounds.top) port.scrollTop += rect.top - bounds.top
        else if (rect.bottom > bounds.bottom) port.scrollTop += rect.bottom - bounds.bottom
      }
    }
    // Browser history can leave focus on the previous tab. Move it only
    // within the tablist, never out of an independently focused panel.
    if (list.contains(document.activeElement)) {
      list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true })
    }
    reveal()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(reveal)
    observer.observe(list)
    if (list.parentElement) observer.observe(list.parentElement)
    return () => observer.disconnect()
  }, [compact, selected])
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (
      focused instanceof HTMLElement &&
      layout.current?.contains(focused) &&
      focused.closest('[role="tabpanel"]')
    )
      focused.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [compact])
  return (
    <AppWindow appId="settings">
      <Tabs.Root
        value={selected}
        onValueChange={selectSection}
        ref={layout}
        data-compact={compact}
        className={styles.layout}
        orientation={compact ? 'horizontal' : 'vertical'}
      >
        <span ref={unit} aria-hidden="true" className={styles.measure} />
        <AppLayout
          profile="section-navigation"
          bodyLabel="Settings content"
          startSidebarLabel="Settings navigation"
          startSidebar={
            <Tabs.List
              ref={navigation}
              aria-label="Settings sections"
              className={styles.navigation}
            >
              {destinations.map((item) => (
                <Tabs.Trigger
                  key={item.id}
                  value={item.id}
                  className={styles.navItem}
                  data-group-start={item.id === 'users' || item.id === 'system' ? true : undefined}
                >
                  <Icon name={item.icon} className="size-5" />
                  <span>{item.label}</span>
                </Tabs.Trigger>
              ))}
            </Tabs.List>
          }
        >
          {destinations.map((item) => (
            <Tabs.Content value={item.id} key={item.id} className={styles.pane}>
              {sections[item.id]}
            </Tabs.Content>
          ))}
        </AppLayout>
      </Tabs.Root>
    </AppWindow>
  )
}
