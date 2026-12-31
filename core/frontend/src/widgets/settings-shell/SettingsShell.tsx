import * as Tabs from '@radix-ui/react-tabs'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigationType, useSearchParams } from 'react-router-dom'

import { AppWindow } from '@/entities/application'
import { useCompactShell } from '@/shared/lib'
import { AppLayout, Icon, PillButton, Tooltip } from '@/shared/ui'

import { destinations } from './settings-tasks'
import { SettingsFind } from './SettingsFind'
import styles from './SettingsShell.module.css'
export function SettingsShell({
  sections,
  subject,
  admin = false,
}: {
  sections: Record<string, ReactNode>
  subject?: string
  admin?: boolean
}) {
  const [compact, setCompact] = useState(true)
  const compactShell = useCompactShell()
  const findButton = useRef<HTMLButtonElement>(null)
  // Escape and a shell resize can commit in either order. Follow the trigger
  // only if it still held focus when the old slot was removed.
  const restoreTrigger = useRef(false)
  const attachTrigger = useCallback((button: HTMLButtonElement | null) => {
    if (!button) restoreTrigger.current = document.activeElement === findButton.current
    findButton.current = button
    if (button && restoreTrigger.current) {
      restoreTrigger.current = false
      if (document.activeElement === document.body) button.focus()
    }
  }, [])
  const search = useRef<{ open: () => void }>(null)
  const trigger = (
    <PillButton
      ref={attachTrigger}
      iconOnly={compact}
      tone={compactShell ? 'neutral' : 'quiet'}
      aria-haspopup="dialog"
      aria-label="Find settings"
      className="shrink-0"
      onClick={() => search.current?.open()}
    >
      <Icon name="search" className="size-5" />
      {!compact && 'Find settings'}
    </PillButton>
  )
  const layout = useRef<HTMLDivElement>(null)
  const unit = useRef<HTMLSpanElement>(null)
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
  const location = useLocation()
  const previousLocation = useRef(location)
  const navigationType = useNavigationType()
  const [jump, setJump] = useState(0)
  const pending = useRef<string | null>(null)
  function choose(section: string, view?: string) {
    const target = new URLSearchParams(view ? { section, view } : { section })
    pending.current = target.toString()
    if (params.toString() !== pending.current)
      setParams(target, { state: { settingsFrom: location.key } })
    setJump((n) => n + 1)
  }
  useLayoutEffect(() => {
    const from = previousLocation.current
    previousLocation.current = location
    const history = navigationType === 'POP' && from.key !== location.key
    const returning = history && from.state?.settingsFrom === location.key
    const forward = history && location.state?.settingsFrom === from.key
    if (!returning && !forward && pending.current !== params.toString()) return
    // Tabs mounts the new panel after the route commit. Respect any intervening focus move.
    const previous = document.activeElement
    const frame = requestAnimationFrame(() => {
      pending.current = null
      if (document.activeElement !== previous && document.activeElement !== document.body) return
      if (returning) {
        const trigger = findButton.current
        trigger?.focus({ preventScroll: true })
        trigger?.scrollIntoView?.({ block: 'nearest' })
        return
      }
      const panel = layout.current?.querySelector<HTMLElement>(
        '[role="tabpanel"][data-state="active"]',
      )
      const title = panel?.querySelector<HTMLElement>('h2') ?? panel
      if (!title) return
      title.tabIndex = -1
      title.focus({ preventScroll: true })
      title.scrollIntoView?.({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, params, location, navigationType])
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
      const port = compact ? list : list.parentElement?.parentElement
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
    if (list.parentElement?.parentElement) observer.observe(list.parentElement.parentElement)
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
    <AppWindow
      appId="settings"
      actions={compactShell ? undefined : <Tooltip label="Find settings">{trigger}</Tooltip>}
    >
      <SettingsFind
        key={JSON.stringify([subject, params.toString()])}
        ref={search}
        trigger={findButton}
        admin={Boolean(subject && admin)}
        choose={choose}
      />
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
            <div
              className={
                compact
                  ? 'flex min-w-0 flex-wrap items-center justify-center'
                  : 'flex flex-col gap-1'
              }
            >
              {compactShell && trigger}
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
                    data-group-start={
                      item.id === 'users' || item.id === 'system' ? true : undefined
                    }
                  >
                    <Icon name={item.icon} className="size-5" />
                    <span>{item.label}</span>
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
            </div>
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
