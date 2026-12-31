import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'
const { JOURNEY: work, JOURNEY_URL: origin, INVITATION } = process.env
const plan = await readFile(work + '/plan', 'utf8')
const browser = await chromium.launch({ executablePath: process.env.USECLOUD_CHROMIUM })
const page = await browser.newPage({
  baseURL: origin,
  ignoreHTTPSErrors: true,
  serviceWorkers: 'block',
  viewport: { width: 1440, height: 940 },
  reducedMotion: 'reduce',
})
page.setDefaultTimeout(8000)
const button = (name) => page.getByRole('button', { name, exact: true })
const login = async (user) => {
  await page.getByLabel('Username', { exact: true }).fill(user)
  await page.getByLabel('Password', { exact: true }).fill('synthetic-test-only')
  await button('Sign in').click()
  await expect(page.getByRole('navigation', { name: 'Desktop applications' })).toBeVisible({
    timeout: 12000,
  })
}
const open = async (name) => {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name, exact: true })
    .click()
}
const writes = [],
  unexpected = [],
  reads = [],
  copy = []
const original = randomBytes(37),
  changed = Buffer.from(original)
changed[0] ^= 255
const src = 'Album/nested/memory.bin',
  dst = 'Recovered/saved.bin'
const bytes = (path) => readFile(work + '/shared/' + path)
try {
  await page.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      path = u.pathname
    if (u.origin !== origin) {
      unexpected.push(path)
      return route.abort()
    }
    if (req.method() !== 'GET')
      writes.push(
        req.method() +
          ' ' +
          path +
          (u.searchParams.has('mode') ? ' ' + u.searchParams.get('mode') : ''),
      )
    if (path === '/api/apps/files/restore-copy') copy.push(req)
    // Only directory listings are metadata. Count whole archives, picks,
    // direct files, subtree and all other restore variants as reads.
    if (path === '/api/apps/backup/restore') {
      const q = u.searchParams
      const listing =
        q.get('browse') === '1' &&
        q.get('plan') === plan &&
        q.get('snapshot') === 'fixture' &&
        [...q.keys()].every((k) => ['browse', 'plan', 'snapshot', 'folder', 'after'].includes(k))
      if (!listing) reads.push(req)
    }
    if (path === '/api/apps/backup/recovery-kit') unexpected.push(path)
    return route.continue()
  })
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname
    if (
      r.status() >= 400 &&
      ![
        '401 /api/v1/session',
        '401 /api/v1/sessions',
        '404 /api/v1/system/info',
        '404 /api/v1/storage/filesystems',
      ].includes(r.status() + ' ' + path)
    )
      unexpected.push(r.status() + ' ' + path)
  })
  await page.goto('/')
  await login('owner')
  await open('Store')
  await button('Setup profiles').click()
  await page.getByRole('radio', { name: 'Family' }).press('Space')
  for (const name of ['Files', 'Backup'])
    await page.getByRole('switch', { name: 'Include ' + name }).press('Space')
  await button('Review plan').click()
  await button('Do later').press('Enter')
  await expect(button('Review Backup in Store')).toBeFocused()
  const expected = ['POST /api/v1/login']
  assert.deepEqual(writes, expected)
  await open('Files')
  await button('Album').click()
  await button('nested').click()
  const picker = page.waitForEvent('filechooser')
  await button('Upload files').click()
  await (
    await picker
  ).setFiles({ name: 'memory.bin', mimeType: 'application/octet-stream', buffer: original })
  await expect(button('memory.bin')).toBeVisible()
  assert.deepEqual(await bytes(src), original)
  await open('Backup')
  const select = page.getByRole('combobox', { name: 'Backup plan', exact: true })
  await select.selectOption(plan)
  expected.push('PUT /api/apps/files/content')
  assert.deepEqual(writes, expected)
  await button('Back up now').click()
  await page
    .getByRole('navigation', { name: 'Backup sections' })
    .getByRole('button', { name: 'Restore', exact: true })
    .click()
  await page.getByLabel('Backup date').selectOption('fixture')
  assert.deepEqual(await bytes(src), original)
  expected.push('POST /api/apps/backup/backup')
  assert.deepEqual(writes, expected)
  // Simulate an independent update after capture, preserving length and path.
  await writeFile(work + '/shared/' + src, changed, { flag: 'r+' })
  await button('nested').press('Enter')
  await button('Restore as a copy: memory.bin').press('Enter')
  const region = page.getByRole('region', { name: 'Restore as a copy' })
  await region.getByLabel('Existing Shared folder').fill('Recovered')
  await region.getByLabel('New file name').fill('saved.bin')
  assert.deepEqual(writes, expected)
  await button('Review copy').press('Enter')
  const confirm = button('Confirm and create copy')
  await expect(confirm).toBeEnabled()
  expected.push('POST /api/apps/files/restore-copy preview')
  assert.deepEqual(writes, expected)
  assert.equal(reads.length, 0)
  assert.deepEqual(await readdir(work + '/shared/Recovered'), [])
  await confirm.click()
  await expect(region.getByText(/Copy created in Shared/)).toBeVisible()
  expected.push('POST /api/apps/files/restore-copy create')
  assert.deepEqual(writes, expected)
  assert.equal(reads.length, 1)
  const query = new URL(reads[0].url()).searchParams
  assert.match(query.get('revision'), /^[0-9a-f]{64}$/)
  assert.equal(query.size, 8)
  assert.deepEqual(Object.fromEntries(query), {
    plan,
    snapshot: 'fixture',
    source: 'Album',
    copy: 'entry',
    file: '.',
    entry: 'nested/memory.bin',
    size: String(original.length),
    revision: query.get('revision'),
  })
  assert.equal(copy.length, 2)
  for (const [i, req] of copy.entries()) {
    assert.deepEqual(Object.fromEntries(new URL(req.url()).searchParams), {
      mode: i ? 'create' : 'preview',
      source: src,
      target: dst,
    })
    assert.equal((await req.response()).status(), i ? 201 : 200)
  }
  assert.equal(
    (await reads[0].response()).headers()['x-usecloud-copy-sha256'],
    createHash('sha256').update('usecloud-copy-v1\0').update(original).digest('hex'),
  )
  await open('Files')
  await button('Recovered').click()
  await expect(button('saved.bin')).toBeVisible()
  assert.deepEqual(await bytes(src), changed)
  assert.deepEqual(await bytes(dst), original)
  assert.deepEqual(await readdir(work + '/shared/Recovered'), ['saved.bin'])
  await button('My files').click()
  await expect(button('Owner only')).toBeVisible()
  const ownerList = await (await page.request.get('/api/apps/files/family/folders')).json()
  const privateID = ownerList.myFolders.find((f) => f.name === 'Owner only').id
  await open('Settings')
  await page.getByRole('tab', { name: 'Account & trust', exact: true }).click()
  await button('Sign out').click()
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible()
  const family = '/api/apps/files/family/folders'
  assert.equal((await page.request.get(family)).status(), 401)
  await login('reader')
  await open('Files')
  await expect(button('Album')).toBeVisible()
  await expect(button('Owner only')).toHaveCount(0)
  await expect(button('Upload files')).toBeDisabled()
  await expect(button('New folder')).toBeDisabled()
  // The member gets shared.read only in the shell. Test the separate Family
  // authorization boundary with this same browser session, never forced grants.
  const session = await (await page.request.get('/api/v1/session')).json()
  assert.equal(session.id, 'reader')
  assert.equal(session.role, 'user')
  const incoming = await page.request.get(family)
  assert.equal(incoming.status(), 200)
  const list = await incoming.json()
  assert.deepEqual(list.myFolders, [])
  assert.deepEqual(
    list.sharedWithMe.map((f) => f.id),
    [INVITATION],
  )
  for (const right of ['edit', 'share', 'delete'])
    assert.equal(list.sharedWithMe[0].capabilities[right], false)
  const entries = (id) =>
    page.request.get(
      '/api/apps/files/family/entries?folder=' +
        encodeURIComponent(id) +
        '&path=&offset=0&limit=100',
    )
  assert.equal((await entries(INVITATION)).status(), 200)
  const denied = await entries(privateID)
  assert.equal(denied.status(), 403)
  assert.deepEqual(await denied.json(), {
    error: { code: 'ACCESS_DENIED', message: 'Family operation could not be completed' },
  })
  expected.push('POST /api/v1/logout', 'POST /api/v1/login')
  assert.deepEqual(writes, expected)
  assert.equal(reads.length, 1)
  assert.deepEqual((await readdir(work + '/shared', { recursive: true })).sort(), [
    'Album',
    'Album/nested',
    src,
    'Recovered',
    dst,
  ])
  assert.deepEqual(unexpected, [])
  console.log('HOUSEHOLD_BROWSER_COMPLETE')
} catch (e) {
  console.error('Journey failed', {
    assertion: e instanceof assert.AssertionError,
    writes: writes.length,
    reads: reads.length,
    unexpected: unexpected.length,
  })
  process.exitCode = 1
} finally {
  await browser.close()
}
