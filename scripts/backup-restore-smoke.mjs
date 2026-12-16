import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

export function parseArgs(args) {
  const values = new Map()
  for (let index = 0; index < args.length; index += 2) {
    const [flag, value] = args.slice(index, index + 2)
    if (!['--restic', '--restic-sha256'].includes(flag) || values.has(flag) || !value) {
      throw new Error('Expected --restic <absolute path> and --restic-sha256 <binary SHA-256>')
    }
    values.set(flag, value)
  }
  const binary = values.get('--restic')
  const sha256 = values.get('--restic-sha256')
  if (!binary || !isAbsolute(binary) || !/^[0-9a-f]{64}$/.test(sha256 ?? '')) {
    throw new Error('Expected --restic <absolute path> and --restic-sha256 <binary SHA-256>')
  }
  return { binary, sha256 }
}

async function listFiles(root, prefix = '') {
  const files = []
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const path = prefix ? prefix + '/' + entry.name : entry.name
    if (entry.isDirectory()) files.push(...(await listFiles(root, path)))
    else if (entry.isFile()) files.push(path)
    else throw new Error('Unexpected non-regular fixture entry')
  }
  return files.sort()
}

export async function verifyFiles(root, expected) {
  const paths = await listFiles(root)
  if (JSON.stringify(paths) !== JSON.stringify([...expected.keys()].sort())) {
    throw new Error('Fixture file list differs')
  }
  for (const [path, original] of expected) {
    const bytes = await readFile(join(root, path))
    if (digest(bytes) !== digest(original) || !bytes.equals(original)) {
      throw new Error('Fixture bytes or SHA-256 differ')
    }
  }
}

async function expectMismatch(root, files, message) {
  try {
    await verifyFiles(root, files)
  } catch (error) {
    if (error.message !== message) throw error
    return
  }
  throw new Error('Fixture verification accepted a mismatch')
}

async function withTemp(prefix, action) {
  const root = await mkdtemp(join(tmpdir(), prefix))
  try {
    return await action(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function runCycle(binary, root) {
  const [source, repository, restore, cache, config] = [
    'source',
    'repository',
    'restore',
    'cache',
    'config',
  ].map((name) => join(root, name))
  await Promise.all([source, repository, restore, cache, config].map((path) => mkdir(path)))
  const files = new Map([
    ['note.txt', Buffer.from('Synthetic backup smoke\n')],
    ['nested/sample.bin', Buffer.from([0, 255, 31, 128, 10, 0, 42])],
  ])
  for (const [path, bytes] of files) {
    const destination = join(source, path)
    await mkdir(dirname(destination), { recursive: true })
    await writeFile(destination, bytes, { flag: 'wx' })
  }

  const password = randomBytes(32).toString('hex')
  const env = {
    HOME: config,
    USERPROFILE: config,
    XDG_CONFIG_HOME: config,
    XDG_CACHE_HOME: cache,
    APPDATA: config,
    LOCALAPPDATA: cache,
    TMPDIR: root,
    TMP: root,
    TEMP: root,
    RESTIC_PASSWORD: password,
    ...(process.platform === 'win32' && { SystemRoot: process.env.SystemRoot }),
  }
  async function restic(args, expectedExit = 0, secret = password) {
    let stdout
    let exit = 0
    try {
      const result = await execute(binary, ['--repo', repository, '--cache-dir', cache, ...args], {
        cwd: source,
        env: { ...env, RESTIC_PASSWORD: secret },
        shell: false,
        windowsHide: true,
        timeout: 60_000,
        maxBuffer: 2 * 1024 * 1024,
      })
      stdout = result.stdout
    } catch (error) {
      exit = error.code
    }
    if (exit !== expectedExit) throw new Error('Unexpected Restic exit for ' + args[0])
    return stdout
  }

  const version = await restic(['version'])
  if (!/^restic 0\.20\.0(?:\s|$)/.test(version)) throw new Error('Expected Restic 0.20.0')
  await restic(['init'])
  const backup = await restic(['backup', '--json', '.'])
  const summary = backup
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .find((event) => event.message_type === 'summary')
  const snapshots = JSON.parse(await restic(['snapshots', '--json']))
  const id = snapshots[0]?.id
  if (
    snapshots.length !== 1 ||
    !/^[0-9a-f]{64}$/.test(id ?? '') ||
    !/^[0-9a-f]{8,64}$/.test(summary?.snapshot_id ?? '') ||
    !id.startsWith(summary.snapshot_id)
  ) {
    throw new Error('Backup summary and repository snapshot differ')
  }
  await restic(['snapshots', '--json'], 12, randomBytes(32).toString('hex'))
  await restic(['restore', id, '--target', restore, '--verify'])
  await verifyFiles(restore, files)

  const nested = join(restore, 'nested/sample.bin')
  await rm(nested)
  await expectMismatch(restore, files, 'Fixture file list differs')
  await writeFile(nested, Buffer.from([0, 255, 31, 128, 10, 0, 43]))
  await expectMismatch(restore, files, 'Fixture bytes or SHA-256 differ')
  await verifyFiles(source, files)
  return id
}

export async function smoke({ binary, sha256 }) {
  const info = await stat(binary)
  if (!info.isFile() || info.size > 128 * 1024 * 1024) throw new Error('Invalid Restic binary')
  const bytes = await readFile(binary)
  if (digest(bytes) !== sha256) throw new Error('Restic binary SHA-256 mismatch')
  return withTemp('usecloud-restic-binary-', async (root) => {
    const executable = join(root, process.platform === 'win32' ? 'restic.exe' : 'restic')
    await writeFile(executable, bytes, { mode: 0o700, flag: 'wx' })
    const ids = []
    for (let run = 0; run < 2; run++) {
      ids.push(
        await withTemp('usecloud-restic-smoke-', (directory) => runCycle(executable, directory)),
      )
    }
    return ids
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const ids = await smoke(parseArgs(process.argv.slice(2)))
    for (const [index, id] of ids.entries()) {
      console.log(`Run ${index + 1} passed, snapshot ${id}`)
    }
  } catch (error) {
    console.error('Restic smoke failed:', error.message)
    process.exitCode = 1
  }
}
