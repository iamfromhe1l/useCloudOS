import { Button } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import { planRoute, request } from '@/shared/api'

type TrialResult = { bytes: number; folder: boolean; files: number; directories: number }

function entryCount(count: number, noun: string) {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`
}

export function BackupTrialRestore({
  planId,
  snapshot,
  folder,
}: {
  planId: string
  snapshot: string
  folder: boolean
}) {
  const controller = useRef<AbortController>(null)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<TrialResult>()
  const [error, setError] = useState('')

  useEffect(() => () => controller.current?.abort(), [])

  async function run() {
    const task = new AbortController()
    controller.current = task
    setRunning(true)
    setResult(undefined)
    setError('')
    try {
      const route = planRoute('restore', planId, { snapshot, trial: '1' })
      const result = await request<TrialResult>(route, undefined, task.signal)
      if (!task.signal.aborted) setResult(result)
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
        {folder ? 'Reads and checks the folder archive' : 'Reads the selected file'} in temporary
        storage on this server. The source and repository stay unchanged.
      </p>
      {running && <p role="status">Checking the stored {folder ? 'folder archive' : 'file'}…</p>}
      {result && (
        <p role="status">
          Trial restore passed. Read {result.bytes.toLocaleString()} bytes
          {result.folder
            ? ` and checked the archive structure: ${entryCount(result.files, 'file')}, ${entryCount(result.directories, 'folder')}.`
            : ' and matched the stored file size.'}{' '}
          Results apply to this server.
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
