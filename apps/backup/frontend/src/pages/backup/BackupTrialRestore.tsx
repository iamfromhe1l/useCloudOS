import { Button } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import { planRoute, request } from '@/shared/api'

export function BackupTrialRestore({ planId, snapshot }: { planId: string; snapshot: string }) {
  const controller = useRef<AbortController>(null)
  const [running, setRunning] = useState(false)
  const [bytes, setBytes] = useState<number>()
  const [error, setError] = useState('')

  useEffect(() => () => controller.current?.abort(), [])

  async function run() {
    const task = new AbortController()
    controller.current = task
    setRunning(true)
    setBytes(undefined)
    setError('')
    try {
      const route = planRoute('restore', planId, { snapshot, trial: '1' })
      const result = await request<{ bytes: number }>(route, undefined, task.signal)
      if (!task.signal.aborted) setBytes(result.bytes)
    } catch (failure) {
      if (!task.signal.aborted) setError((failure as Error).message)
    } finally {
      if (!task.signal.aborted) setRunning(false)
    }
  }

  return (
    <div className="grid gap-2">
      <Button
        className="w-fit rounded-xl"
        tone="neutral"
        disabled={running}
        onClick={() => void run()}
      >
        Run trial restore
      </Button>
      <p className="text-sm text-on-surface-variant">
        Reads the selected file in temporary storage on this server. The source and repository stay
        unchanged.
      </p>
      {running && <p role="status">Checking the stored file…</p>}
      {bytes !== undefined && (
        <p role="status">
          Trial restore passed. Read {bytes.toLocaleString()} bytes and matched the stored file
          size. Results apply to this server.
        </p>
      )}
      {error && (
        <p className="text-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
