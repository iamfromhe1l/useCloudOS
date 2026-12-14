// Explicitly invoked on an operator-authorized QA guest; never part of synthetic CI.
import { execFileSync } from 'node:child_process'
import { lstat, readFile } from 'node:fs/promises'

import { chromium, expect } from '@playwright/test'

const commit = '09996221e8077597a4932fab14f1d5760a3ae0c8'
const marker = '/etc/usecloud-qa/family-native-smoke.json'
let phase = 'local QA guard'
const requireCheck = (ok) => {
  if (!ok) throw new Error('QA requirement not met')
}

async function preflight() {
  requireCheck(
    !process.env.DEBUG && !process.env.PWDEBUG && process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0',
  )
  requireCheck(process.platform === 'linux' && process.arch === 'x64' && process.getuid() !== 0)
  requireCheck(/^13(?:\.|$)/.test((await readFile('/etc/debian_version', 'utf8')).trim()))
  requireCheck((await readFile('/proc/1/comm', 'utf8')).trim() === 'systemd')
  const info = await lstat(marker)
  requireCheck(info.isFile() && info.uid === 0 && !(info.mode & 0o022) && info.size < 4096)
  const config = JSON.parse(await readFile(marker, 'utf8'))
  const { origin, runId, source } = config
  const url = new URL(origin)
  requireCheck(
    url.protocol === 'https:' &&
      url.hostname === '127.0.0.1' &&
      url.origin === origin &&
      source === commit &&
      /^[a-z0-9]{8,16}$/.test(runId) &&
      process.env.USECLOUD_FAMILY_QA_RUN === runId,
  )
  requireCheck(['OWNER', 'A', 'B'].every((name) => process.env['USECLOUD_FAMILY_QA_' + name]))
  for (const unit of ['cloud-core.service', 'usecloud-app-files.service']) {
    requireCheck(
      execFileSync('systemctl', ['is-active', unit], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() === 'active',
    )
  }
  return { origin, runId }
}

const family = (page) => page.getByRole('region', { name: 'Family files' })
const area = (page, name) =>
  page.getByRole('group', { name: 'File area' }).getByRole('button', { name, exact: true })
const button = (page, name) => family(page).getByRole('button', { name, exact: true })
const sharing = (page) => family(page).getByRole('region', { name: 'Folder sharing' })

async function readJSON(context, path) {
  const reply = await context.request.get(path, { maxRedirects: 0 })
  requireCheck(reply.ok())
  return reply.json()
}

async function login(context, username, password, role) {
  const page = await context.newPage()
  await page.goto('/')
  await page.getByLabel('Username', { exact: true }).fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('banner', { name: 'System bar' })).toBeVisible()
  const session = await readJSON(context, '/api/v1/session')
  requireCheck(session.username === username && session.role === role && session.id)
  return { page, id: session.id }
}

async function setMembership(owner, username, enrolled) {
  await owner.goto('/settings')
  await owner.getByRole('tab', { name: 'Account & trust', exact: true }).click()
  await owner.getByRole('link', { name: 'Manage family' }).click()
  await owner
    .getByRole('button', { name: (enrolled ? 'Enroll ' : 'Exclude ') + username, exact: true })
    .click()
  const confirmation = owner.getByRole('group', { name: 'Confirm family membership change' })
  await confirmation
    .getByRole('button', { name: enrolled ? 'Confirm enrollment' : 'Confirm exclusion' })
    .click()
  await expect(
    owner.getByRole('button', {
      name: (enrolled ? 'Exclude ' : 'Enroll ') + username,
      exact: true,
    }),
  ).toBeVisible()
}

async function files(page, location) {
  await page.goto('/apps/files')
  await expect(page.locator('usecloud-files-v0-7-0')).toBeVisible()
  if (location) {
    await area(page, location).click()
    await expect(family(page)).toBeVisible()
  }
}

async function openFolder(page, location, name) {
  await files(page, location)
  await button(page, name).click()
}

async function createFolder(page, name) {
  await family(page).getByRole('textbox', { name: 'Folder name' }).fill(name)
  await button(page, 'Create folder').click()
  await button(page, name).click()
}

async function upload(page, filename, bytes) {
  await family(page)
    .getByLabel('Choose a new file')
    .setInputFiles({ name: filename, mimeType: 'text/plain', buffer: bytes })
  await button(page, 'Upload new file').click()
  await expect(button(page, 'Download ' + filename)).toBeVisible()
}

async function download(page, filename, bytes) {
  const pending = page.waitForEvent('download')
  await button(page, 'Download ' + filename).click()
  const result = await pending
  requireCheck((await result.failure()) === null && result.suggestedFilename() === filename)
  requireCheck((await readFile(await result.path())).equals(bytes))
}

async function grant(page, folder, member, access) {
  await openFolder(page, 'My files', folder)
  await button(page, 'Manage sharing').click()
  await sharing(page).getByRole('combobox').selectOption({ label: member })
  await sharing(page).getByRole('radio', { name: access, exact: true }).click()
  await sharing(page).getByRole('button', { name: 'Save choice' }).click()
  await expect(
    sharing(page).getByText(access === 'View' ? 'Can view' : 'Can edit', { exact: true }),
  ).toBeVisible()
}

async function emptyIncoming(page) {
  await files(page, 'Shared with me')
  await expect(family(page).getByText('No folders shared with you')).toBeVisible()
}

async function run() {
  const { origin, runId } = await preflight()
  phase = 'browser and version'
  const browser = await chromium.launch({ executablePath: process.env.USECLOUD_CHROMIUM })
  const contexts = []
  try {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      contexts.push(await browser.newContext({ baseURL: origin, viewport, acceptDownloads: true }))
    }
    const [admin, first, second] = contexts
    const version = await readJSON(admin, '/api/v1/version')
    requireCheck([commit, commit.slice(0, 12)].includes(version.commit))
    requireCheck((await admin.request.get('/api/v1/session', { maxRedirects: 0 })).status() === 401)
    const aName = 'qa-family-' + runId + '-a'
    const bName = 'qa-family-' + runId + '-b'
    const owner = (await login(admin, 'owner', process.env.USECLOUD_FAMILY_QA_OWNER, 'admin')).page
    const a = await login(first, aName, process.env.USECLOUD_FAMILY_QA_A, 'user')
    const b = await login(second, bName, process.env.USECLOUD_FAMILY_QA_B, 'user')
    requireCheck(a.id !== b.id)
    const apps = (await readJSON(admin, '/api/v1/apps')).applications
    const app = apps.find((item) => item.manifest.metadata.id === 'files')
    requireCheck(
      app?.trust === 'verified' &&
        app.status === 'running' &&
        app.manifest.metadata.version === '0.7.0',
    )
    const candidates = (await readJSON(admin, '/api/v1/family/members')).accounts
    for (const [name, id] of [
      [aName, a.id],
      [bName, b.id],
    ]) {
      requireCheck(candidates.some((item) => item.id === id && item.name === name && !item.member))
    }

    phase = 'enroll fresh synthetic accounts'
    await setMembership(owner, aName, true)
    await setMembership(owner, bName, true)
    for (const page of [a.page, b.page]) {
      await files(page, 'My files')
      await expect(family(page).getByText('No personal folders yet')).toBeVisible()
      await emptyIncoming(page)
    }

    phase = 'own documents and explicit View'
    const planned = 'QA ' + runId + ' shared'
    const privateName = 'QA ' + runId + ' private'
    const bFolder = 'QA ' + runId + ' recipient own'
    const sharedBytes = Buffer.from('Synthetic QA shared document\n')
    const privateBytes = Buffer.from('Synthetic QA private document\n')
    const bBytes = Buffer.from('Synthetic QA recipient own document\n')
    for (const [page, name, bytes] of [
      [a.page, planned, sharedBytes],
      [a.page, privateName, privateBytes],
      [b.page, bFolder, bBytes],
    ]) {
      await files(page, 'My files')
      await createFolder(page, name)
      await upload(page, 'note.txt', bytes)
      await download(page, 'note.txt', bytes)
    }
    await grant(a.page, planned, bName, 'View')
    await files(b.page, 'Shared with me')
    await expect(
      family(b.page).getByRole('list', { name: 'Folders' }).getByRole('listitem'),
    ).toHaveCount(1)
    await expect(button(b.page, privateName)).toHaveCount(0)
    await button(b.page, planned).click()
    await expect(family(b.page).getByText('View only')).toBeVisible()
    await expect(button(b.page, 'Upload new file')).toHaveCount(0)
    await expect(button(b.page, 'Manage sharing')).toHaveCount(0)
    await download(b.page, 'note.txt', sharedBytes)

    phase = 'Edit and explicit revoke'
    await grant(a.page, planned, bName, 'Edit')
    await openFolder(b.page, 'Shared with me', planned)
    await expect(family(b.page).getByText('Can edit', { exact: true })).toBeVisible()
    const added = Buffer.from('Synthetic QA added by recipient\n')
    await upload(b.page, 'added.txt', added)
    await expect(button(b.page, 'Manage sharing')).toHaveCount(0)
    await openFolder(a.page, 'My files', planned)
    await download(a.page, 'added.txt', added)
    await button(a.page, 'Manage sharing').click()
    await sharing(a.page)
      .getByRole('button', { name: 'Remove access for ' + bName })
      .click()
    await sharing(a.page).getByRole('button', { name: 'Confirm removal' }).click()
    await expect(sharing(a.page).getByText('No members selected')).toBeVisible()
    await emptyIncoming(b.page)

    phase = 'exclude and rejoin with prior grant inactive'
    await grant(a.page, planned, bName, 'View')
    await openFolder(b.page, 'Shared with me', planned)
    await download(b.page, 'note.txt', sharedBytes)
    await setMembership(owner, bName, false)
    await files(b.page)
    await expect(area(b.page, 'My files')).toHaveCount(0)
    requireCheck((await readJSON(second, '/api/v1/session')).id === b.id)
    await setMembership(owner, bName, true)
    requireCheck((await readJSON(second, '/api/v1/session')).id === b.id)
    await openFolder(b.page, 'My files', bFolder)
    await download(b.page, 'note.txt', bBytes)
    await emptyIncoming(b.page)
    await openFolder(a.page, 'My files', planned)
    await download(a.page, 'note.txt', sharedBytes)
    await download(a.page, 'added.txt', added)
    await button(a.page, 'Manage sharing').click()
    await expect(sharing(a.page).getByText('No members selected')).toBeVisible()
    await openFolder(a.page, 'My files', privateName)
    await download(a.page, 'note.txt', privateBytes)
    phase = 'complete'
  } finally {
    // Log out each isolated session, including on test failure. Never print
    // external errors, API data, credentials or session cookies.
    const results = await Promise.allSettled(
      contexts.map(async (context) => {
        const response = await context.request.get('/api/v1/session', { maxRedirects: 0 })
        if (response.ok())
          requireCheck((await context.request.post('/api/v1/logout', { maxRedirects: 0 })).ok())
        else requireCheck(response.status() === 401)
      }),
    )
    await browser.close()
    if (results.some((result) => result.status === 'rejected')) {
      if (phase === 'complete') phase = 'session cleanup'
      console.error('QA session cleanup was not confirmed')
    }
  }
  requireCheck(phase === 'complete')
  console.log('Native Family smoke PASS; synthetic accounts and documents retained for QA review.')
}

run().catch(() => {
  console.error('Native Family smoke NOT PASS: ' + phase)
  process.exitCode = 1
})
