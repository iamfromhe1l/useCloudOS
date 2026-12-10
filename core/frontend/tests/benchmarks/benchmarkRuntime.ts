import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { arch, availableParallelism, freemem, platform, release, totalmem, type } from 'node:os'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function sha256(url: URL): Promise<string> {
  return createHash('sha256')
    .update(await readFile(url))
    .digest('hex')
}

// Register each acquired resource immediately. Cleanup always visits every
// registration in reverse order, even when one close fails. Only labels, not
// arbitrary exception messages, are retained in the raw evidence.
export function createCleanupStack() {
  const tasks: { label: string; close: () => void | Promise<void> }[] = []
  return {
    add(label: string, close: () => void | Promise<void>) {
      tasks.push({ label, close })
    },
    async close() {
      const failed: string[] = []
      while (tasks.length > 0) {
        const task = tasks.pop()!
        try {
          await task.close()
        } catch {
          failed.push(task.label)
        }
      }
      return failed
    },
  }
}

export async function stopStaticServer(child: ChildProcess): Promise<void> {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('static server did not exit')), 10_000)
    const finish = (error?: Error) => {
      clearTimeout(timer)
      child.off('exit', exited)
      child.off('error', failed)
      if (error) reject(error)
      else resolve()
    }
    const exited = () => finish()
    const failed = (error: Error) => finish(error)
    child.once('exit', exited)
    child.once('error', failed)
    if (!child.kill()) finish(new Error('static server termination failed'))
  })
}

export async function waitForStaticServer(child: ChildProcess, timeoutMs = 10_000): Promise<void> {
  try {
    await new Promise<void>((resolve, reject) => {
      let stdout = ''
      const timer = setTimeout(() => finish(new Error('static server did not start')), timeoutMs)
      const finish = (error?: Error) => {
        clearTimeout(timer)
        child.stdout?.off('data', onData)
        child.off('error', failed)
        child.off('exit', exited)
        if (error) reject(error)
        else resolve()
      }
      const onData = (chunk: Buffer) => {
        stdout += chunk.toString()
        if (/^READY \d+\s*$/m.test(stdout)) finish()
      }
      const failed = (error: Error) => finish(error)
      const exited = (code: number | null) =>
        finish(new Error('static server exited with code ' + code))
      child.stdout?.on('data', onData)
      child.once('error', failed)
      child.once('exit', exited)
    })
  } catch (error) {
    // The caller cannot acquire the child until readiness resolves.
    // Therefore a failure on this path must close it here.
    try {
      await stopStaticServer(child)
    } catch {
      throw new AggregateError([error], 'static server startup and cleanup failed')
    }
    throw error
  }
}

export async function startStaticServer(port: number): Promise<ChildProcess> {
  const script = fileURLToPath(new URL('./staticServer.mjs', import.meta.url))
  const distDir = fileURLToPath(new URL('../../dist/', import.meta.url))
  const child = spawn(process.execPath, [script, distDir, String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  // Drain stderr without persisting arbitrary process output.
  child.stderr?.resume()
  await waitForStaticServer(child)
  return child
}

async function assetTreeDigest(root: URL) {
  const records: { path: string; sha256: string }[] = []
  async function visit(dir: URL, prefix: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const relative = prefix + entry.name
      const url = new URL(encodeURIComponent(entry.name) + (entry.isDirectory() ? '/' : ''), dir)
      if (entry.isDirectory()) await visit(url, relative + '/')
      else if (entry.isFile()) records.push({ path: relative, sha256: await sha256(url) })
      else throw new Error('non-regular build asset')
    }
  }
  await visit(root, '')
  records.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return {
    files: records.length,
    sha256: createHash('sha256').update(JSON.stringify(records)).digest('hex'),
  }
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
  const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
    cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
    timeout: 10_000,
  })
  const common = {
    npmVersion,
    requestedRevisionLabel: revision,
    harnessCheckoutRevision: stdout.trim(),
    measuredAssets: {
      core: await assetTreeDigest(new URL('../../dist/', import.meta.url)),
      files: await assetTreeDigest(
        new URL('../../../../apps/files/frontend/dist/', import.meta.url),
      ),
      backup: await assetTreeDigest(
        new URL('../../../../apps/backup/frontend/dist/', import.meta.url),
      ),
    },
    harnessSha256: await sha256(new URL('./window-cycle.benchmark.ts', import.meta.url)),
    fixtureRouterSha256: await sha256(new URL('./windowCycleFixtureRouter.ts', import.meta.url)),
    runtimeSha256: await sha256(new URL('./benchmarkRuntime.ts', import.meta.url)),
    timingSha256: await sha256(new URL('./windowCycleTiming.ts', import.meta.url)),
    processMemorySha256: await sha256(new URL('./processMemory.ts', import.meta.url)),
    staticServerSha256: await sha256(new URL('./staticServer.mjs', import.meta.url)),
    configSha256: await sha256(new URL('../../playwright.window-cycle.config.ts', import.meta.url)),
    fixtureManifestSha256: {
      files: await sha256(
        new URL('../../../../apps/files/manifest/manifest.yaml', import.meta.url),
      ),
      backup: await sha256(
        new URL('../../../../apps/backup/manifest/manifest.yaml', import.meta.url),
      ),
    },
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
      cpuMax: await readFile('/sys/fs/cgroup/cpu.max', 'utf8').then(
        (value) => value.trim(),
        () => null,
      ),
      memoryMax: await readFile('/sys/fs/cgroup/memory.max', 'utf8').then(
        (value) => value.trim(),
        () => null,
      ),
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
