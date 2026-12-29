// Driven only by TestStoreArchiveBrowser. The pipe transports actual requests
// and responses in order. No listener, network fallback or recorded API bodies.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { chromium, expect } from '@playwright/test'

import { memosBrowser } from './memos-browser.mjs'
import { memosPath } from './memos-oracle.mjs'

const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]()
const receive = async () => JSON.parse((await lines.next()).value)
const fields = await receive()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH })
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  const base = '/api/v1/store/releases'
  const exact = base + '/immich/3.4.2'
  const candidate = '/api/v1/store/candidates/jellyfin'
  const paperPath = '/api/v1/store/candidates/paperless'
  const memos = memosBrowser(page)
  const paperReads = []
  const reports = []
  let resumed = false
  let leaked = false
  const sensitive = /REDACT-ME|synthetic-private-descriptor|ignoredMatches|appliedIgnoreRules/
  page.on('console', (message) => {
    if (sensitive.test(message.text())) leaked = true
  })
  // Independent documentation oracle only. Chromium receives the router body.
  const paperContract = JSON.parse(
    readFileSync(new URL('../../backend/internal/platform/paperless.md', import.meta.url), 'utf8')
      .split('```json\n')[1]
      .split('\n```')[0],
  )
  let releasePaper
  const paperHeld = new Promise((resolve) => {
    releasePaper = resolve
  })
  const syncPath = '/api/v1/store/candidates/syncthing'
  const syncReads = []
  let project
  const reads = []
  const calls = []
  const origin = 'https://localhost'
  let queue = Promise.resolve()
  async function dispatch(route) {
    const req = route.request()
    const url = new URL(req.url())
    assert.equal(url.origin, origin)
    const path = url.pathname + url.search
    if (path === '/store') return route.fulfill({ path: 'dist/index.html' })
    if (/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)) return route.fulfill({ path: 'dist' + path })
    if (!path.startsWith('/api/')) return route.abort()
    const method = req.method()
    if (path.startsWith(base)) calls.push(method + ' ' + path)
    process.stdout.write(
      JSON.stringify({
        method,
        path,
        body: req.postData() ?? '',
        origin: req.headers().origin ?? '',
        accept: req.headers().accept ?? '',
        media: req.headers()['content-type'] ?? '',
      }) + '\n',
    )
    const response = await receive()
    if (path === memosPath) return memos.dispatch(route, response)
    if (path.startsWith(paperPath + '/evidence/')) {
      const service = path.split('/').at(-1)
      assert.equal(method, 'GET')
      assert.equal(req.postData(), null)
      assert.ok(!sensitive.test(response.body))
      if (response.status === 200) {
        const data = JSON.parse(response.body)
        assert.equal(data.service, service)
        assert.equal(data.manifestDigest, paperContract.metadata[service].manifestDigest)
        assert.equal(data.platform, 'linux/amd64')
        assert.equal(data.origin, 'unproven')
        if (data.status === 'unknown') assert.ok(!Object.hasOwn(data, 'report'))
        reports.push([service, data.status])
      } else {
        assert.equal(response.status, 403)
        assert.ok(!/manifestDigest|report|sha256:/.test(response.body))
        reports.push([service, 'denied'])
      }
    }
    if (path === paperPath && reports.length === 7 && !resumed) {
      assert.equal(response.status, 200)
      assert.deepEqual(JSON.parse(response.body), paperContract)
      resumed = true
    } else if (path === paperPath) {
      assert.equal(method, 'GET')
      assert.equal(req.postData(), null)
      assert.equal(req.headers().accept, 'application/json')
      paperReads.push(response.status)
      if (paperReads.length <= 2) {
        assert.equal(response.status, 200)
        assert.deepEqual(JSON.parse(response.body), paperContract)
        if (paperReads.length === 2) {
          await paperHeld
          return route.abort('failed')
        }
      } else {
        assert.equal(response.status, 401)
        assert.doesNotMatch(response.body, /paperless|metadata|sha256:/i)
      }
    }
    if (path === syncPath) {
      assert.equal(method, 'GET')
      assert.equal(req.postData(), null)
      assert.equal(req.headers().accept, 'application/json; profile="syncthing-review-v2"')
      syncReads.push(response.status)
      if (syncReads.length <= 2) {
        assert.equal(response.status, 200)
        const legacy = {
          metadata: {
            release: 'v2.2.0',
            publishedAt: '2026-12-08T10:17:33Z',
            source: 'https://github.com/syncthing/syncthing',
            revision: '4c7658921531133bfcb7f73679bf4263555d5332',
            repository: 'ghcr.io/syncthing/syncthing',
            tag: '2.2.0',
            platform: 'linux/amd64',
            indexDigest: 'sha256:49a99e4b6c1304ecd7b726a0fc04c6481a51aa47b5b1cecfb7b595f2ef4f9078',
            manifestDigest:
              'sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5',
            attestationManifestDigest:
              'sha256:11c88f9c11ea2dff08b8e58980611a6c3c836d164972effeaf7be1a176a7bddf',
            predicateDigest:
              'sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e',
          },
          digest: 'metadata-match-only',
          slsaDescriptor: 'linked',
          statement: 'unread',
          provenance: 'unproven',
          package: null,
          publisher: null,
          approval: 'none',
          installation: 'blocked',
          layout: 'blocked',
          peerTraffic: 'blocked',
          device: 'unknown',
          mobile: 'unknown',
          placement: 'unknown',
          runtime: 'unknown',
          network: 'unknown',
          backup: 'unknown',
          syncIsBackup: false,
          deletionsMayPropagate: true,
          proposed: {
            privateState: 'retained',
            syncFolder: 'dedicated-rw-after-authorization',
            gui: 'separate',
            lan: 'default-off',
          },
        }
        assert.deepEqual(JSON.parse(response.legacySync), legacy)
        assert.deepEqual(JSON.parse(response.body), {
          ...legacy,
          profile: 'syncthing-review-v2',
          statement: 'historical-extract',
          review: {
            statementBytes: 22237,
            extractDigest:
              'sha256:5532991dabe68c60c5668fa3f51094ec3e0fd5dcda75b9c4a1bf2fff4cad2889',
            claims: 'partial-match',
            materials: 'incomplete',
            publisherSignature: 'not-verified',
          },
          controls: {
            layoutPlan: 'synthetic-only',
            guiPlan: 'synthetic-only',
            guiAccess: 'blocked',
            config: 'unknown',
            auth: 'unknown',
            tls: 'unknown',
          },
        })
        if (syncReads.length === 2) return route.abort('failed')
      } else {
        assert.equal(response.status, 401)
        for (const body of [response.body, response.legacySync])
          assert.doesNotMatch(body, /syncthing|metadata|sha256:|extractDigest|guiPlan/i)
      }
    }
    if (path === candidate) {
      assert.equal(method, 'GET')
      assert.equal(req.postData(), null)
      assert.equal(req.headers().accept, 'application/json; profile="jellyfin-build-v1"')
      reads.push(response.status)
      if (reads.length <= 2) {
        assert.equal(response.status, 200)
        const evidence = JSON.parse(response.body)
        assert.equal(evidence.projectBuild.status, 'HOLD')
        assert.equal(evidence.projectBuild.blockers.length, 16)
        if (reads.length === 1) project = evidence.projectBuild
        else assert.deepEqual(evidence.projectBuild, project)
        assert.equal(evidence.digest, 'metadata-match-only')
        assert.equal(evidence.provenance, 'unproven')
        assert.equal(evidence.package, null)
        assert.equal(evidence.approval, 'none')
        assert.equal(evidence.installation, 'blocked')
        assert.deepEqual(evidence.proposed, {
          '/config': 'retained',
          '/cache': 'separate',
          '/media': 'read-only',
          lan: 'default-off',
        })
        for (const key of ['placement', 'runtime', 'backup', 'network'])
          assert.equal(evidence[key], 'unknown')
        if (reads.length === 2) return route.abort('failed')
      } else assert.equal(response.status, 401)
    }
    if (path === exact + '/approve') {
      assert.equal(response.status, 204)
      assert.deepEqual(req.postDataJSON(), fields)
      return route.abort('failed')
    }
    if (path === exact + '/review/0') {
      const value = JSON.parse(response.body)
      assert.equal(value.production, 'blocked')
      assert.equal(
        value.package,
        calls.filter((c) => c.endsWith('/review/0')).length === 1
          ? 'signature-matched-offline'
          : 'unknown',
      )
    }
    return route.fulfill({
      status: response.status,
      body: response.body,
      contentType: response.type,
    })
  }
  await page.route('**/*', (route) => (queue = queue.then(() => dispatch(route))))
  await page.goto(origin + '/store')
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('Recipes').click()
  const dialog = page.getByRole('dialog')
  await memos.admin()
  const paperSummary = page.locator('summary').filter({ hasText: 'Paperless' })
  await paperSummary.press('Enter')
  const paperTrigger = paperSummary
    .locator('..')
    .getByRole('button', { name: 'Check evidence', exact: true })
  await expect(paperTrigger).toBeVisible()
  assert.deepEqual(paperReads, [])
  await paperTrigger.press('Enter')
  const card = dialog.getByRole('region', { name: 'Components and known risks' })
  const select = card.getByLabel('Service image')
  const reportButton = card.getByRole('button')
  await expect(reportButton).toHaveText('View report')
  assert.deepEqual(reports, [])
  await reportButton.press('Enter')
  await expect(card.getByText('31', { exact: true })).toBeVisible()
  await expect(card.getByText('Matches 0 · Fix known for 0')).toBeVisible()
  await expect(card.getByText(/Zero matches do not establish safety/)).toBeVisible()
  await expect(card.getByText('Incomplete coverage')).toBeVisible()
  await expect(card.getByText(/Publisher unverified. Installation blocked/)).toBeVisible()
  for (const [index, name] of ['db', 'broker', 'webserver'].entries()) {
    await select.selectOption(name)
    await expect(reportButton).toHaveText('View report')
    await expect(card.locator('dd')).toHaveCount(0)
    assert.equal(reports.length, index + 1)
    await reportButton.press('Enter')
    await expect(
      card.getByText(
        name === 'webserver'
          ? 'SBOM linked. Report counts unknown.'
          : 'No linked report. Counts unknown.',
      ),
    ).toBeVisible()
    await expect(card.locator('dd')).toHaveCount(0)
  }
  await reportButton.press('Enter')
  await expect(card.getByText('Historical counts')).toBeVisible()
  await expect(card.getByText('Matches 2 · Fix known for 1')).toBeVisible()
  await reportButton.press('Enter')
  await expect(reportButton).toHaveText('Refresh report')
  await expect(card.getByText('Historical counts')).toHaveCount(0)
  await expect(card.getByText('Matches 2 · Fix known for 1')).toBeVisible()
  await expect(card.getByText('Incomplete coverage')).toBeVisible()
  await card.locator('summary').press('Enter')
  await expect(card.locator('time')).toHaveCount(2)
  await expect(dialog.getByRole('button', { name: /install|update|trust|approve/i })).toHaveCount(0)
  assert.ok(!sensitive.test(await dialog.innerText()))
  await reportButton.press('Enter')
  await expect(dialog.getByText('Administrator access required.')).toBeVisible()
  await expect(card).toHaveCount(0)
  await expect(dialog.getByText('Technical details')).toHaveCount(0)
  await expect(dialog.getByRole('heading')).toBeFocused()
  assert.deepEqual(reports, [
    ['webserver', 'available'],
    ['db', 'unknown'],
    ['broker', 'unknown'],
    ['webserver', 'unknown'],
    ['webserver', 'stale'],
    ['webserver', 'available'],
    ['webserver', 'denied'],
  ])
  await page.keyboard.press('Escape')
  await paperTrigger.press('Enter')
  await expect(card.getByRole('button')).toHaveText('View report')
  await expect(card.locator('dd')).toHaveCount(0)
  await expect(dialog.getByText('Technical details', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /install|launch|pair/i })).toHaveCount(0)
  for (const label of [
    'PostgreSQL image index unsupported',
    'Unverified · Language pack unknown',
    'Isolated folder for disposable copies only',
    'Recovery not tested',
    'Origin unproven',
  ]) {
    await expect(dialog.getByText(label, { exact: true })).toBeVisible()
  }
  await dialog.getByText('Technical details', { exact: true }).click()
  const { webserver, db, broker } = paperContract.metadata
  for (const image of [webserver, db, broker]) {
    await dialog
      .locator('summary')
      .filter({ hasText: ' · ' + image.tag })
      .click()
    await expect(dialog.getByText(image.manifestDigest, { exact: true })).toBeVisible()
  }
  assert.deepEqual(paperReads, [200])
  await button('Check again').click()
  try {
    await expect(dialog.getByRole('status')).toBeVisible()
    await expect(dialog.getByText('Technical details')).toHaveCount(0)
  } finally {
    releasePaper()
  }
  await expect(dialog.getByRole('alert')).toHaveText('Evidence unavailable. Nothing confirmed.')
  await expect(dialog.getByText('Technical details')).toHaveCount(0)
  assert.deepEqual(paperReads, [200, 200])
  await button('Retry').click()
  await expect(dialog.getByRole('alert')).toHaveText('Administrator access required.')
  await expect(button('Retry')).toHaveCount(0)
  await expect(dialog.getByText('Technical details')).toHaveCount(0)
  assert.deepEqual(calls, [])
  await page.reload()
  await button('Recipes').click()
  const syncSummary = page.locator('summary').filter({ hasText: 'Syncthing' })
  await syncSummary.press('Enter')
  const trigger = syncSummary
    .locator('..')
    .getByRole('button', { name: 'Check evidence', exact: true })
  await expect(trigger).toBeVisible()
  assert.deepEqual(syncReads, [])
  await trigger.press('Enter')
  await expect(dialog).toHaveAccessibleName('Syncthing · v2.2.0')
  for (const text of [
    'Offline snapshot · Installation blocked',
    'Metadata match only',
    'Origin unproven',
    'Historical SLSA extract',
    'Claims partially match · Materials incomplete',
    'Publisher signature not verified',
    'No package, publisher or approval. Current registry state unknown.',
    'Peer traffic blocked',
    'Sync is not a backup',
    'Remote deletions can propagate even to receive-only folders. Keep a separate backup.',
    'Unknown: storage placement, configuration, sign-in, TLS, runtime, network, devices, mobile and backup status.',
  ])
    await expect(dialog.getByText(text, { exact: true })).toBeVisible()
  for (const label of ['Storage layout', 'Admin UI']) {
    await expect(
      dialog
        .getByText(label, { exact: true })
        .locator('..')
        .getByText('Blocked · Synthetic plan only', { exact: true }),
    ).toBeVisible()
  }
  await expect(dialog.getByRole('button', { name: /install|pair|launch/i })).toHaveCount(0)
  await dialog.getByText('Technical details').press('Enter')
  for (const detail of [
    'syncthing-review-v2',
    '22237 bytes',
    'sha256:5532991dabe68c60c5668fa3f51094ec3e0fd5dcda75b9c4a1bf2fff4cad2889',
  ])
    await expect(dialog.getByText(detail, { exact: true })).toBeVisible()
  await expect(dialog.getByText('ghcr.io/syncthing/syncthing:2.2.0')).toBeVisible()
  await expect(
    dialog.getByText('sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e'),
  ).toBeVisible()
  assert.deepEqual(syncReads, [200])
  await button('Check again').press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText('Evidence unavailable. Nothing confirmed.')
  await expect(dialog).toHaveAccessibleName('Syncthing')
  await expect(dialog.getByText('Metadata match only')).toHaveCount(0)
  await expect(dialog.getByText('Historical SLSA extract')).toHaveCount(0)
  assert.deepEqual(syncReads, [200, 200])
  await button('Retry').press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText('Administrator access required.')
  await expect(button('Retry')).toHaveCount(0)
  await expect(dialog.getByText('Technical details')).toHaveCount(0)
  assert.deepEqual(syncReads, [200, 200, 401])
  assert.deepEqual(calls, [])
  await page.reload()
  await button('Recipes').click()
  const summary = page.locator('summary').filter({ hasText: 'Jellyfin' })
  await summary.press('Enter')
  const check = button('Check evidence')
  await expect(check).toBeVisible()
  assert.deepEqual(reads, [])
  await check.press('Enter')
  await expect(dialog).toHaveAccessibleName('Jellyfin · v12.4')
  for (const text of [
    'Offline snapshot · Installation blocked',
    'Metadata match only',
    'Origin unproven',
    'No Store package, signature evidence or approval.',
    'Proposed setup',
    'Read-only',
    'Retained',
    'Separate',
    'Off by default',
    'Placement, runtime, backup and network unknown. Playback untested.',
  ]) {
    await expect(dialog.getByText(text, { exact: true })).toBeVisible()
  }
  const build = dialog.getByRole('region', { name: 'Project build' })
  await expect(build.getByText('On hold · 16 blockers')).toBeVisible()
  await expect(build.getByText('No publisher, output digest or package.')).toBeVisible()
  await expect(build.getByRole('listitem')).toHaveText([
    /Base images\s*3$/,
    /Build tools\s*6$/,
    /Dependencies\s*6$/,
    /Independent lock\s*1$/,
  ])
  await build.getByText('Build sources').press('Enter')
  await expect(build.getByText(/Origin is unproven/)).toBeVisible()
  const { candidate: id, platform, server, web, packaging, dockerfile, blockers } = project
  await expect(build.locator('dd code')).toHaveText([
    id,
    platform,
    server,
    web,
    packaging,
    dockerfile,
    blockers.slice(0, 3).join(', '),
    blockers.slice(3, 9).join(', '),
    blockers.slice(9, 15).join(', '),
    blockers[15],
  ])
  await build.getByText('Build sources').press('Enter')
  await dialog.getByText('Technical details').press('Enter')
  await expect(dialog.getByText('ghcr.io/jellyfin/jellyfin:12.4')).toBeVisible()
  await expect(
    dialog.getByText('sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e'),
  ).toBeVisible()
  assert.deepEqual(reads, [200])
  await button('Check again').click()
  await expect(dialog.getByRole('alert')).toHaveText('Evidence unavailable. Nothing confirmed.')
  await expect(dialog).toHaveAccessibleName('Jellyfin')
  await expect(build).toHaveCount(0)
  await expect(dialog.getByText('Metadata match only')).toHaveCount(0)
  assert.deepEqual(reads, [200, 200])
  assert.deepEqual(calls, [])
  await button('Retry').click()
  await expect(dialog.getByRole('alert')).toHaveText('Administrator access required.')
  await expect(dialog).toHaveAccessibleName('Jellyfin')
  await expect(build).toHaveCount(0)
  await expect(button('Retry')).toHaveCount(0)
  await expect(dialog.getByText('Proposed setup')).toHaveCount(0)
  await page.reload()
  await button('Recipes').click()
  await button('Review releases').click()
  await expect(dialog.getByText(/Installation is blocked/)).toBeVisible()
  await dialog.getByLabel('App ID', { exact: true }).fill('immich')
  await dialog.getByLabel('Exact version').fill('3.4.2')
  await button('Find release').click()
  await button('Approve release').click()
  for (const [label, value] of Object.entries({
    'Archive SHA-256': fields.archiveSha256,
    'Content SHA-256': fields.contentSha256,
    'Signer key ID': fields.signerKeyId,
    'Expires (UTC)': fields.expires,
  })) {
    await dialog.getByLabel(label, { exact: true }).fill(value)
  }
  await dialog.getByRole('checkbox').check()
  await button('Approve release').click()
  await expect(dialog.getByText(/response lost/)).toBeVisible()
  await expect(dialog.getByText('Approval recorded', { exact: true })).toBeVisible()
  await dialog.getByText('Technical details').press('Enter')
  await expect(dialog.locator('details p')).toHaveText('Revision 0')
  await expect(dialog.getByText(fields.expires, { exact: true })).toBeVisible()
  await button('Check archive').click()
  await expect(dialog.getByText('Signature matched offline')).toBeVisible()
  await button('Check archive').click()
  await expect(dialog.getByText('Signature unknown')).toBeVisible()
  await button('Revoke').click()
  await dialog.getByRole('checkbox').check()
  await button('Revoke permanently').click()
  await expect(dialog.getByText(/Permanent\./)).toBeVisible()
  await expect(button('Check archive')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Back', exact: true }).click()
  await dialog.getByRole('button', { name: /expired · 3.4.2/ }).click()
  await expect(dialog.getByText('Approval expired', { exact: true })).toBeVisible()
  await expect(button('Check archive')).toHaveCount(0)
  await page.reload()
  await button('Recipes').click()
  await expect(page.getByText('Explore projects')).toBeVisible()
  await expect(button('Review releases')).toHaveCount(0)
  await memos.member()
  await summary.press('Enter')
  await expect(check).toHaveCount(0)
  await queue
  assert.deepEqual(syncReads, [200, 200, 401])
  assert.ok(resumed && !leaked)
  assert.deepEqual(paperReads, [200, 200, 401])
  assert.deepEqual(reads, [200, 200, 401])
  assert.deepEqual(calls, [
    'GET ' + base,
    'GET ' + exact,
    'POST ' + exact + '/approve',
    'GET ' + exact,
    'GET ' + exact + '/review/0',
    'GET ' + exact,
    'GET ' + exact + '/review/0',
    'GET ' + exact,
    'POST ' + exact + '/revoke',
    'GET ' + exact,
    'GET ' + base,
    'GET ' + base + '/expired/3.4.2',
  ])
} finally {
  await browser.close()
  process.stdin.destroy()
}
