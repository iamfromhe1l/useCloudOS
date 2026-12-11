import { Button, Icon } from '@usecloud/ui'

import styles from './Workspace.module.css'

const sections = {
  Overview: 'gridView',
  Restore: 'restartAlt',
  Activity: 'info',
  Settings: 'settings',
} as const

export function BackupSectionNavigation({
  selected,
  onSelect,
  registerButton,
}: {
  selected: string
  onSelect: (section: string) => void
  registerButton: (section: string, button: HTMLButtonElement | null) => void
}) {
  return (
    <nav className={styles.sections} aria-label="Backup sections">
      {Object.entries(sections).map(([section, icon]) => (
        <Button
          key={section}
          className={`uc-selectable ${styles.sectionButton}`}
          ref={(button) => registerButton(section, button)}
          tone="quiet"
          aria-pressed={selected === section}
          onClick={() => onSelect(section)}
        >
          <Icon name={icon} className="size-5 shrink-0" />
          {section}
        </Button>
      ))}
    </nav>
  )
}
