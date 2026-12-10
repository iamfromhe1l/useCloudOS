import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { arch, availableParallelism, freemem, platform, release, totalmem, type } from 'node:os'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function sha256(url: URL): Promise<string> {
  return createHash('sha256')
    .update(await readFile(url))
    .digest('hex')
}

export async function startStaticServer(port: number): Promise<ChildProcess> {
  const script = fileURLToPath(new URL('./staticServer.mjs', import.meta.url))
  const distDir = fileURLToPath(new URL('../../dist/', import.meta.url))
  const child = spawn(process.execPath, [script, distDir, String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('static server did not start')), 10_000)
    child.stdout?.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('READY')) {
        clearTimeout(timer)
        resolve()
      }
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error('static server exited with code ' + code))
    })
  })
  return child
}

async function windowsOsCaption(): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(Get-CimInstance Win32_OperatingSystem).Caption',
      ],
      { timeout: 20_000 },
    )
    return stdout.trim()
  } catch {
    return type() + ' ' + release()
  }
}

export async function collectEnvironment(revision: string, npmVersion: string) {
  const common = {
    npmVersion,
    measuredApplicationRevision: revision,
    harnessSha256: await sha256(new URL('./window-cycle.benchmark.ts', import.meta.url)),
    fixtureRouterSha256: await sha256(new URL('./windowCycleFixtureRouter.ts', import.meta.url)),
    buildManifestSha256: await sha256(new URL('../../dist/.vite/manifest.json', import.meta.url)),
    nodeVersion: process.version,
    architecture: arch(),
    kernel: release(),
    availableParallelism: availableParallelism(),
    totalMemoryBytes: totalmem(),
    freeMemoryBytes: freemem(),
    platform: platform(),
    osType: type(),
  }
  if (platform() === 'linux') {
    return {
      ...common,
      os: (await readFile('/etc/os-release', 'utf8'))
        .split('\n')
        .find((line) => line.startsWith('PRETTY_NAME='))
        ?.slice(12)
        .replace(/^"|"$/g, ''),
      cpuMax: (await readFile('/sys/fs/cgroup/cpu.max', 'utf8')).trim(),
      memoryMax: (await readFile('/sys/fs/cgroup/memory.max', 'utf8')).trim(),
      meminfo: (await readFile('/proc/meminfo', 'utf8'))
        .split('\n')
        .filter((line) => /^(MemTotal|MemAvailable|SwapTotal):/.test(line)),
    }
  }
  if (platform() === 'win32') {
    return { ...common, os: await windowsOsCaption() }
  }
  return { ...common, os: type() + ' ' + release() }
}
