import { Button } from '@usecloud/ui'
import { useState } from 'react'

import type { Schedule } from '@/shared/api'

export function BackupScheduleSettings({
  schedule,
  pending,
  save,
}: {
  schedule?: Schedule
  pending: boolean
  save: (cadence: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<string>()
  const saved = schedule?.cadence ?? 'manual'
  const cadence = draft ?? saved
  return (
    <section className="grid gap-3 rounded-2xl bg-surface-container p-4 sm:p-6">
      <h2 className="text-xl font-medium">Backup schedule</h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (event) => {
          event.preventDefault()
          if (cadence !== saved && (await save(cadence))) setDraft(undefined)
        }}
      >
        <label className="grid min-w-0 flex-1 gap-2">
          Backup frequency
          <select
            className="min-w-0 rounded-xl border border-outline bg-surface p-3"
            value={cadence}
            onChange={(event) => setDraft(event.target.value)}
            disabled={pending}
          >
            <option value="manual">Manual only</option>
            <option value="6h">Every 6 hours</option>
            <option value="12h">Every 12 hours</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </label>
        <Button type="submit" disabled={pending || cadence === saved}>
          Save schedule
        </Button>
      </form>
      {schedule && (
        <p>
          Next scheduled backup:{' '}
          <time dateTime={schedule.next}>{new Date(schedule.next).toLocaleString()}</time>
        </p>
      )}
    </section>
  )
}
