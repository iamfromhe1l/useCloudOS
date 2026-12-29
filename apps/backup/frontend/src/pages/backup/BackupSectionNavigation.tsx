import { Button, Icon } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import styles from './Workspace.module.css'

const sections = {
  Overview: 'gridView',
  Restore: 'restartAlt',
  Activity: 'info',
  Settings: 'settings',
} as const

export function BackupSectionNavigation({
  selected,
  context,
  onSelect,
  registerButton,
}: {
  selected: string
  context: { source: string; lastKnown: boolean }
  onSelect: (section: string) => void
  registerButton: (section: string, button: HTMLButtonElement | null) => void
}) {
  return (
    <div className={styles.sectionRail}>
      <nav className={styles.sections} aria-label="Backup sections">
        {Object.entries(sections).map(([section, icon]) => (
          <Button
            key={section}
            className={`uc-selectable ${styles.sectionButton}`}
            ref={(button) => registerButton(section, button)}
            tone={selected === section ? 'tonal' : 'quiet'}
            aria-pressed={selected === section}
            onClick={() => onSelect(section)}
          >
            <Icon name={icon} className="size-5 shrink-0" />
            {section}
          </Button>
        ))}
      </nav>
      <div className={styles.sectionContext} aria-label="Plan context">
        <p className="text-label-medium text-on-surface-variant">
          {context.lastKnown ? 'Last known plan source' : 'Plan source'}
        </p>
        <p className="text-body-small wrap-anywhere">{context.source}</p>
      </div>
    </div>
  )
}

export function useBackupSectionNavigation() {
  const [tab, setTab] = useState('Overview')
  const sectionButtons = useRef<Record<string, HTMLButtonElement | null>>({})
  const requestedFocus = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (requestedFocus.current !== tab) return
    requestedFocus.current = undefined
    sectionButtons.current[tab]?.focus()
  }, [tab])

  function openSection(section: string) {
    requestedFocus.current = section
    setTab(section)
  }
  function registerButton(section: string, button: HTMLButtonElement | null) {
    sectionButtons.current[section] = button
  }

  return { tab, setTab, openSection, registerButton }
}
