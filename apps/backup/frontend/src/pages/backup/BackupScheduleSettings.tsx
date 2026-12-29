import { Button, Icon, SelectField, StatusChip, TextField } from '@usecloud/ui'
import { useState } from 'react'

import type { Schedule } from '@/shared/api'

import styles from './Workspace.module.css'

export function BackupScheduleSettings({
  schedule,
  stale,
  name,
  source,
  manage,
  pending,
  save,
}: {
  stale: boolean
  schedule?: Schedule
  name: string
  source: string
  manage: (patch: { name?: string; paused?: boolean }) => Promise<boolean>
  pending: boolean
  save: (cadence: string) => Promise<boolean>
}) {
  const [draftName, setDraftName] = useState<string>()
  const planName = draftName ?? name
  const [draft, setDraft] = useState<string>()
  const saved = schedule?.cadence ?? 'manual'
  const cadence = draft ?? saved
  return (
    <section className={styles.panel + ' grid gap-3'}>
      <h2 className={styles.sectionTitle}>
        <Icon name="settings" className="size-7 shrink-0 text-primary" />
        Plan settings
      </h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (event) => {
          event.preventDefault()
          if (planName.trim() !== name && (await manage({ name: planName.trim() })))
            setDraftName(undefined)
        }}
      >
        <div className="min-w-0 flex-1 basis-48">
          <TextField
            variant="filled"
            label="Plan name"
            value={planName}
            placeholder={source}
            maxLength={120}
            onChange={(event) => setDraftName(event.target.value)}
            disabled={pending}
          />
        </div>
        <Button tone="tonal" type="submit" disabled={pending || planName.trim() === name}>
          Save plan name
        </Button>
      </form>
      <div className="grid gap-3 rounded-shape-large bg-surface-container p-4 [overflow-wrap:anywhere]">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-title-medium font-semibold">Backup schedule</h3>
          <StatusChip tone={stale || schedule?.paused ? 'warning' : 'neutral'}>
            {stale
              ? 'Last known'
              : schedule?.paused
                ? 'Paused'
                : schedule
                  ? 'Scheduled'
                  : 'Manual only'}
          </StatusChip>
        </header>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={async (event) => {
            event.preventDefault()
            if (cadence !== saved && (await save(cadence))) setDraft(undefined)
          }}
        >
          <div className="min-w-0 flex-1 basis-48">
            <SelectField
              label="Backup frequency"
              value={cadence}
              onChange={(event) => setDraft(event.target.value)}
              disabled={pending}
            >
              <option value="manual">Manual only</option>
              <option value="6h">Every 6 hours</option>
              <option value="12h">Every 12 hours</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </SelectField>
          </div>
          <Button tone="tonal" type="submit" disabled={pending || cadence === saved}>
            Save schedule
          </Button>
        </form>
        {schedule && !schedule.paused && (
          <p className="flex flex-wrap items-center gap-2 text-body-small text-on-surface-variant">
            {stale ? 'Last known next scheduled backup:' : 'Next scheduled backup:'}{' '}
            <time className="font-semibold text-on-surface" dateTime={schedule.next}>
              {new Date(schedule.next).toLocaleString()}
            </time>
          </p>
        )}
        {schedule && (
          <div className="grid gap-2">
            {schedule.paused && (
              <p role="status">
                {stale
                  ? 'Schedule was paused at the last update.'
                  : 'Schedule paused. Manual backups and restores are available.'}
              </p>
            )}
            <Button
              className="w-fit"
              tone="neutral"
              disabled={pending}
              onClick={() => void manage({ paused: !schedule.paused })}
            >
              {schedule.paused ? 'Resume schedule' : 'Pause schedule'}
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
