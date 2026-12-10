import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const MiB = 1024 * 1024

export interface ProcessMemory {
  rssMiB: number | null
  peakRssMiB: number | null
}

export interface TreeMemory extends ProcessMemory {
  processes: number
  rootRssMiB: number | null
  rootPeakRssMiB: number | null
  sumPresentProcessPeaksMiB: number | null
}

export interface MemorySample {
  method: 'proc' | 'windows-cim' | 'unsupported'
  browser: TreeMemory | null
  server: ProcessMemory | null
  note: string
}

interface WinProcess {
  ProcessId: number
  ParentProcessId: number
  WorkingSetSize: number
  PeakWorkingSetSize: number
}

async function windowsProcesses(): Promise<WinProcess[]> {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize,PeakWorkingSetSize | ConvertTo-Json -Compress',
    ],
    { maxBuffer: 64 * 1024 * 1024, timeout: 20_000 },
  )
  const parsed: unknown = JSON.parse(stdout)
  return Array.isArray(parsed) ? (parsed as WinProcess[]) : [parsed as WinProcess]
}

function windowsTree(list: WinProcess[], rootPid: number): TreeMemory | null {
  const byParent = new Map<number, WinProcess[]>()
  for (const process of list) {
    const siblings = byParent.get(process.ParentProcessId)
    if (siblings) siblings.push(process)
    else byParent.set(process.ParentProcessId, [process])
  }
  const root = list.find((process) => process.ProcessId === rootPid)
  if (!root) return null
  const queue = [root]
  let processes = 0
  let rssBytes = 0
  let peakBytes = 0
  while (queue.length > 0) {
    const current = queue.pop()
    if (!current) continue
    processes++
    rssBytes += current.WorkingSetSize
    peakBytes += current.PeakWorkingSetSize * 1024
    const children = byParent.get(current.ProcessId)
    if (children) queue.push(...children)
  }
  return {
    processes,
    rssMiB: rssBytes / MiB,
    peakRssMiB: (root.PeakWorkingSetSize * 1024) / MiB,
    rootRssMiB: root.WorkingSetSize / MiB,
    rootPeakRssMiB: (root.PeakWorkingSetSize * 1024) / MiB,
    sumPresentProcessPeaksMiB: peakBytes / MiB,
  }
}

function windowsSingle(list: WinProcess[], pid: number): ProcessMemory | null {
  const process = list.find((entry) => entry.ProcessId === pid)
  if (!process) return null
  return {
    rssMiB: process.WorkingSetSize / MiB,
    peakRssMiB: (process.PeakWorkingSetSize * 1024) / MiB,
  }
}

async function procStatus(pid: number): Promise<ProcessMemory | null> {
  try {
    const status = await readFile('/proc/' + pid + '/status', 'utf8')
    const read = (field: string) => {
      const value = status.match(new RegExp('^' + field + ':\\s+(\\d+) kB', 'm'))?.[1]
      return value === undefined ? null : Number(value) / 1024
    }
    return { rssMiB: read('VmRSS'), peakRssMiB: read('VmHWM') }
  } catch {
    return null
  }
}

async function procChildren(pid: number): Promise<number[]> {
  // Linux may create children from non-leader threads. Only traverse task
  // directories of the benchmark-owned process and its observed descendants.
  const tasks = await readdir('/proc/' + pid + '/task').catch(() => [])
  const children = new Set<number>()
  for (const task of tasks.filter((name) => /^\d+$/.test(name))) {
    const text = await readFile('/proc/' + pid + '/task/' + task + '/children', 'utf8').catch(
      () => '',
    )
    for (const child of text.split(/\s+/).filter(Boolean)) children.add(Number(child))
  }
  return [...children]
}

async function procTree(rootPid: number): Promise<TreeMemory | null> {
  const root = await procStatus(rootPid)
  if (!root) return null
  const queue = [rootPid]
  const seen = new Set<number>()
  let processes = 0
  let rssMiB = 0
  let peakMiB = 0
  while (queue.length > 0) {
    const pid = queue.pop()
    if (pid === undefined || seen.has(pid)) continue
    seen.add(pid)
    queue.push(...(await procChildren(pid)))
    const memory = await procStatus(pid)
    if (memory?.rssMiB != null && memory.peakRssMiB != null) {
      processes++
      rssMiB += memory.rssMiB
      peakMiB += memory.peakRssMiB
    }
  }
  return {
    processes,
    rssMiB: processes > 0 ? rssMiB : null,
    peakRssMiB: root.peakRssMiB,
    rootRssMiB: root.rssMiB,
    rootPeakRssMiB: root.peakRssMiB,
    sumPresentProcessPeaksMiB: processes > 0 ? peakMiB : null,
  }
}

export async function sampleMemory(
  browserRootPid: number,
  serverPid: number,
): Promise<MemorySample> {
  if (process.platform === 'linux') {
    return {
      method: 'proc',
      browser: await procTree(browserRootPid),
      server: await procStatus(serverPid),
      note: 'RSS sums may double-count shared pages; sumPresentProcessPeaksMiB sums individual lifetime high-water marks for sampled processes, not a simultaneous peak. Exited or unreadable children are unavailable; /proc reads are sequential, not atomic.',
    }
  }
  if (process.platform === 'win32') {
    const list = await windowsProcesses()
    return {
      method: 'windows-cim',
      browser: windowsTree(list, browserRootPid),
      server: windowsSingle(list, serverPid),
      note: 'Win32_Process working-set sums may double-count shared pages; sumPresentProcessPeaksMiB sums individual lifetime high-water marks for present processes, not a simultaneous peak. Exited children are unavailable.',
    }
  }
  return {
    method: 'unsupported',
    browser: null,
    server: null,
    note: 'Process-tree memory sampling is implemented for Linux /proc and Windows Win32_Process only.',
  }
}

/** Maximum observed RSS sum at sample times, not a continuous or unique-memory peak. */
export function maximumObservedTreeRss(samples: readonly (MemorySample | undefined)[]) {
  const observed = samples.flatMap((sample) =>
    sample?.browser?.rssMiB == null ? [] : [sample.browser.rssMiB],
  )
  return observed.length > 0 ? Math.max(...observed) : null
}
