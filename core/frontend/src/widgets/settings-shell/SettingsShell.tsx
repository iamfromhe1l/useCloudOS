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
    if (!compact) return
    // Reflow must not scroll the selected tab over a focused pane control.
    const focused = document.activeElement
    if (
      focused instanceof HTMLElement &&
      layout.current?.contains(focused) &&
      focused.closest('[role="tabpanel"]')
    ) {
      focused.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      return
    }
    navigation.current?.querySelector('[data-state="active"]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }, [compact, selected])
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
