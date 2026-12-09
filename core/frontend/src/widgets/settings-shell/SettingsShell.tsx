import * as Tabs from '@radix-ui/react-tabs'
import { type ReactNode, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AppWindow } from '@/entities/application'
import { useMediaQuery } from '@/shared/lib'
import { Icon, type IconName } from '@/shared/ui'

import styles from './SettingsShell.module.css'
const destinations: { id: string; label: string; icon: IconName }[] = [
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'apps', label: 'Apps', icon: 'apps' },
  { id: 'storage', label: 'Storage', icon: 'hardDrive' },
  { id: 'users', label: 'Account & trust', icon: 'checkCircle' },
  { id: 'accessibility', label: 'Accessibility', icon: 'tune' },
  { id: 'system', label: 'Device info', icon: 'dns' },
  { id: 'about', label: 'About', icon: 'info' },
  { id: 'network', label: 'Network (later)', icon: 'networkWifi' },
]
export function SettingsShell({ sections }: { sections: Record<string, ReactNode> }) {
  const compact = useMediaQuery('(max-width:599px)')
  const [params, setParams] = useSearchParams()
  const navigation = useRef<HTMLDivElement>(null)
  const selected = destinations.some((item) => item.id === params.get('section'))
    ? params.get('section')!
    : 'appearance'
  useEffect(() => {
    if (!compact) return
    navigation.current?.querySelector('[data-state="active"]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }, [compact, selected])
  return (
    <AppWindow appId="settings">
      <Tabs.Root
        value={selected}
        onValueChange={(section) => setParams({ section })}
        className={styles.layout}
        orientation={compact ? 'horizontal' : 'vertical'}
      >
        <Tabs.List ref={navigation} aria-label="Settings sections" className={styles.navigation}>
          {destinations.map((item) => (
            <Tabs.Trigger key={item.id} value={item.id} className={styles.navItem}>
              <Icon name={item.icon} className="size-5" />
              <span>{item.label}</span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <div className={styles.content}>
          {destinations.map((item) => (
            <Tabs.Content value={item.id} key={item.id} className={styles.pane}>
              {sections[item.id]}
            </Tabs.Content>
          ))}
        </div>
      </Tabs.Root>
    </AppWindow>
  )
}
