// Explicitly invoked on an operator-authorized QA guest; never part of synthetic CI.
import { execFileSync } from 'node:child_process'
import { lstat, readFile } from 'node:fs/promises'

import { chromium, expect } from '@playwright/test'

import {
  confirmFirstSessionClosed,
  confirmIndependentSession,
  exactOrigin,
  loginPrincipal,
  logoutConfirmed,
  readJSON,
  requireCheck,
  validateMarker,
  verifyInstance,
} from './family-native-guard.mjs'

const marker = '/etc/usecloud-qa/family-native-smoke.json'
let phase = 'local QA guard'

async function preflight() {
  requireCheck(
    !process.env.DEBUG && !process.env.PWDEBUG && process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '0',
  )
  requireCheck(process.platform === 'linux' && process.arch === 'x64' && process.getuid() !== 0)
  requireCheck(/^13(?:\.|$)/.test((await readFile('/etc/debian_version', 'utf8')).trim()))
  requireCheck((await readFile('/proc/1/comm', 'utf8')).trim() === 'systemd')
  const parent = await lstat('/etc/usecloud-qa')
  requireCheck(parent.isDirectory() && parent.uid === 0 && !(parent.mode & 0o022))
  const info = await lstat(marker)
  requireCheck(info.isFile() && info.uid === 0 && !(info.mode & 0o022) && info.size < 4096)
  const config = JSON.parse(await readFile(marker, 'utf8'))
  const selected = validateMarker(config, process.env.USECLOUD_FAMILY_QA_RUN)
  requireCheck(['OWNER', 'A', 'B'].every((name) => process.env['USECLOUD_FAMILY_QA_' + name]))
  for (const unit of ['cloud-core.service', 'usecloud-app-files.service']) {
    requireCheck(
      execFileSync('systemctl', ['is-active', unit], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() === 'active',
    )
  }
  return selected
}

const family = (page) => page.getByRole('region', { name: 'Family files' })
const area = (page, name) =>
  page.getByRole('group', { name: 'File area' }).getByRole('button', { name, exact: true })
const button = (page, name) => family(page).getByRole('button', { name, exact: true })
const sharing = (page) => family(page).getByRole('region', { name: 'Folder sharing' })

async function login(context, config, username, password, role, id) {
  const principal = await loginPrincipal(context, config, username, password, role, id)
  const page = await context.newPage()
  await navigate(page, config, '/')
  await expect(page.getByRole('banner', { name: 'System bar' })).toBeVisible()
  return { page, ...principal }
}

async function navigate(page, config, path) {
  await verifyInstance(page.context(), config)
  const expected = config.origin + path
  const response = await page.goto(expected)
  requireCheck(response?.url() === expected && page.url() === expected)
}

async function setMembership(owner, config, username, enrolled) {
  const expectedId =
    username === 'qa-family-' + config.runId + '-a'
      ? config.accountIds.a
      : username === 'qa-family-' + config.runId + '-b'
        ? config.accountIds.b
        : undefined
  requireCheck(expectedId)
  const check = async (member) => {
    const candidates = (await readJSON(owner.context(), config, '/api/v1/family/members')).accounts
    const matches = candidates.filter((entry) => entry.name === username)
    requireCheck(
      matches.length === 1 && matches[0].id === expectedId && matches[0].member === member,
    )
  }
  await navigate(owner, config, '/settings')
  await owner.getByRole('tab', { name: 'Account & trust', exact: true }).click()
  await owner.getByRole('link', { name: 'Manage family' }).click()
  await check(!enrolled)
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
  await check(enrolled)
}

async function files(page, config, location) {
  await navigate(page, config, '/apps/files')
  await expect(page.locator('usecloud-files-v0-7-0')).toBeVisible()
  if (location) {
    await area(page, location).click()
    await expect(family(page)).toBeVisible()
  }
}

async function openFolder(page, config, location, name) {
  await files(page, config, location)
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

async function grant(page, config, folder, member, access) {
  await openFolder(page, config, 'My files', folder)
  await button(page, 'Manage sharing').click()
  await sharing(page).getByRole('combobox').selectOption({ label: member })
  await sharing(page).getByRole('radio', { name: access, exact: true }).click()
  await sharing(page).getByRole('button', { name: 'Save choice' }).click()
  await expect(
    sharing(page).getByText(access === 'View' ? 'Can view' : 'Can edit', { exact: true }),
  ).toBeVisible()
}

async function emptyIncoming(page, config) {
  await files(page, config, 'Shared with me')
  await expect(family(page).getByText('No folders shared with you')).toBeVisible()
}

async function run() {
  const config = await preflight()
  const { origin, runId, accountIds } = config
  phase = 'browser and version'
  const browser = await chromium.launch({ executablePath: process.env.USECLOUD_CHROMIUM })
  const contexts = []
  let unexpectedOrigin = false
  try {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
      { width: 1440, height: 900 },
    ]) {
      const context = await browser.newContext({
        baseURL: origin,
        viewport,
        acceptDownloads: true,
        serviceWorkers: 'block',
      })
      contexts.push(context)
      await context.route('**/*', (route) => {
        if (exactOrigin(route.request().url(), origin)) return route.continue()
        unexpectedOrigin = true
        return route.abort()
      })
    }
    const [admin, first, second, independent] = contexts
    const aName = 'qa-family-' + runId + '-a'
    const bName = 'qa-family-' + runId + '-b'
    const owner = (
      await login(
        admin,
        config,
        'owner',
        process.env.USECLOUD_FAMILY_QA_OWNER,
        'admin',
        accountIds.owner,
      )
    ).page
    const apps = (await readJSON(admin, config, '/api/v1/apps')).applications
    const app = apps.find((item) => item.manifest.metadata.id === 'files')
    requireCheck(
      app?.trust === 'verified' &&
        app.status === 'running' &&
        app.manifest.metadata.version === '0.7.0',
    )
    const candidates = (await readJSON(admin, config, '/api/v1/family/members')).accounts
    for (const [name, id] of [
      [aName, accountIds.a],
      [bName, accountIds.b],
    ]) {
      requireCheck(candidates.some((item) => item.id === id && item.name === name && !item.member))
    }
    const a = await login(
      first,
      config,
      aName,
      process.env.USECLOUD_FAMILY_QA_A,
      'user',
      accountIds.a,
    )
    const b = await login(
      second,
      config,
      bName,
      process.env.USECLOUD_FAMILY_QA_B,
      'user',
      accountIds.b,
    )
    requireCheck(a.sessionCount === 1 && b.sessionCount === 1)
    const other = await login(
      independent,
      config,
      aName,
      process.env.USECLOUD_FAMILY_QA_A,
      'user',
      accountIds.a,
    )
    confirmIndependentSession(a, other)

    phase = 'enroll fresh synthetic accounts'
    await setMembership(owner, config, aName, true)
    await setMembership(owner, config, bName, true)
    for (const page of [a.page, b.page]) {
      await files(page, config, 'My files')
      await expect(family(page).getByText('No personal folders yet')).toBeVisible()
      await emptyIncoming(page, config)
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
      await files(page, config, 'My files')
      await createFolder(page, name)
      await upload(page, 'note.txt', bytes)
      await download(page, 'note.txt', bytes)
    }
    await openFolder(other.page, config, 'My files', planned)
    await download(other.page, 'note.txt', sharedBytes)
    await logoutConfirmed(first, config)
    const remaining = (await readJSON(independent, config, '/api/v1/sessions')).sessions
    confirmFirstSessionClosed(remaining, other)
    await grant(other.page, config, planned, bName, 'View')
    await files(b.page, config, 'Shared with me')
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
    await grant(other.page, config, planned, bName, 'Edit')
    await openFolder(b.page, config, 'Shared with me', planned)
    await expect(family(b.page).getByText('Can edit', { exact: true })).toBeVisible()
    const added = Buffer.from('Synthetic QA added by recipient\n')
    await upload(b.page, 'added.txt', added)
    await expect(button(b.page, 'Manage sharing')).toHaveCount(0)
    await openFolder(other.page, config, 'My files', planned)
    await download(other.page, 'added.txt', added)
    await button(other.page, 'Manage sharing').click()
    await sharing(other.page)
      .getByRole('button', { name: 'Remove access for ' + bName })
      .click()
    await sharing(other.page).getByRole('button', { name: 'Confirm removal' }).click()
    await expect(sharing(other.page).getByText('No members selected')).toBeVisible()
    await emptyIncoming(b.page, config)

    phase = 'exclude and rejoin with prior grant inactive'
    await grant(other.page, config, planned, bName, 'View')
    await openFolder(b.page, config, 'Shared with me', planned)
    await download(b.page, 'note.txt', sharedBytes)
    await setMembership(owner, config, bName, false)
    await files(b.page, config)
    await expect(area(b.page, 'My files')).toHaveCount(0)
    requireCheck((await readJSON(second, config, '/api/v1/session')).id === b.id)
    await setMembership(owner, config, bName, true)
    requireCheck((await readJSON(second, config, '/api/v1/session')).id === b.id)
    await openFolder(b.page, config, 'My files', bFolder)
    await download(b.page, 'note.txt', bBytes)
    await emptyIncoming(b.page, config)
    await openFolder(other.page, config, 'My files', planned)
    await download(other.page, 'note.txt', sharedBytes)
    await download(other.page, 'added.txt', added)
    await button(other.page, 'Manage sharing').click()
    await expect(sharing(other.page).getByText('No members selected')).toBeVisible()
    await openFolder(other.page, config, 'My files', privateName)
    await download(other.page, 'note.txt', privateBytes)
    requireCheck(!unexpectedOrigin)
    phase = 'complete'
  } finally {
    // Log out each isolated session, including on test failure. Never print
    // external errors, API data, credentials or session cookies.
    const results = await Promise.allSettled(
      contexts.map((context) => logoutConfirmed(context, config)),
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
