import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { crc32 } from 'node:zlib'

import { expect } from '@playwright/test'

// Faults apply only to the bridge's fixed synthetic Export tree. Never extract.
const faults = new Set(['symlink', 'fifo', 'reserved', 'collision'])
function changeMetadata(bytes, headers, mode) {
  const crc = Object.keys(headers).find((key) => key.toLowerCase() === 'x-archive-crc32')
  assert.equal(headers[crc], String(crc32(bytes)))
  const entry = mode === 'collision' ? 'Export/Empty/' : 'Export/zero.txt'
  const local = bytes.indexOf(entry)
  const central = bytes.lastIndexOf(entry)
  assert(local >= 30 && central > local)
  assert.equal(bytes.readUInt32LE(local - 30), 0x04034b50)
  assert.equal(bytes.readUInt32LE(central - 46), 0x02014b50)
  assert.equal(bytes.readUInt32LE(central - 4), local - 30)
  assert.equal(bytes.readUInt32LE(central - 22), 0)
  if (mode === 'fifo' || mode === 'symlink') {
    // Only the central creator OS and Unix type of an empty entry change.
    bytes[central - 46 + 5] = 3
    bytes.writeUInt32LE((mode === 'fifo' ? 0o010000 : 0o120000) * 65536, central - 46 + 38)
  } else {
    const name = mode === 'collision' ? 'Export/north/' : 'Export/COM1.txt'
    assert.equal(name.length, entry.length)
    if (mode === 'collision') assert(bytes.includes('Export/North/'))
    for (const pos of [local, central]) bytes.write(name, pos, 'ascii')
  }
  headers[crc] = String(crc32(bytes))
}

export function folderExport(page) {
  let current
  let downloads = 0
  let requests = 0
  const save = page.getByRole('button', { name: 'Save ZIP', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Download folder', exact: true })
  page.on('download', () => downloads++)

  async function respond(route, status, headers, body) {
    const plan = current
    assert(plan && !plan.received, 'unexpected archive request')
    plan.received = true
    requests++
    const req = route.request()
    assert.equal(req.method(), 'POST')
    assert.equal(new URL(req.url()).search, '')
    assert.deepEqual(req.postDataJSON(), {
      folder: { path: 'ExportCases/' + plan.folder, hidden: plan.hidden },
    })
    assert.equal(status, plan.status)
    const bytes = Buffer.from(body, 'base64')
    plan.meta = {
      folder: plan.folder,
      hidden: plan.hidden,
      headers,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    }
    if (faults.has(plan.mode)) changeMetadata(bytes, headers, plan.mode)
    if (plan.mode === 'corrupt') bytes[0] ^= 1
    if (plan.mode === 'cancel') await plan.gate
    await route.fulfill({ status, headers, body: bytes })
    plan.done = true
  }

  async function run(button, details) {
    await button('ExportCases').click()
    const cases = [
      ['Export', false, 200, 'save'],
      ['Export', true, 200, 'save'],
      ['EmptyOnly', false, 200, 'save'],
      ['Deep', false, 413, 'exceeds the archive limits'],
      ['Linked', false, 422, 'cannot be safely archived'],
      ['Export', false, 200, 'corrupt'],
      ...Array.from(faults, (mode) => ['Export', false, 200, mode]),
      ['Export', false, 200, 'cancel'],
      ['Export', false, 200, 'revoke'],
      ['Export', false, 403, 'Shared read access is unavailable'],
    ]
    for (const [index, [folder, hidden, status, mode]] of cases.entries()) {
      await details(folder)
      await button('Download folder').press('Enter')
      await expect(dialog).toBeVisible()
      if (hidden) await dialog.getByRole('checkbox').press('Space')
      assert.equal(requests, index)
      let release
      current = {
        folder,
        hidden,
        status,
        mode,
        gate: new Promise((resolve) => {
          release = resolve
        }),
      }
      await button('Prepare ZIP').press('Enter')
      await expect.poll(() => current.meta !== undefined).toBe(true)
      assert.equal(downloads, Math.min(index, 3))
      if (mode === 'save') {
        await expect(save).toBeFocused()
        assert.equal(downloads, index)
        const download = page.waitForEvent('download', { timeout: 6000 })
        await save.press('Enter')
        const file = await download
        assert.equal(file.suggestedFilename(), 'folder.zip')
        execFileSync(
          'python3',
          [
            '-IB',
            'scripts/ci/snapshot-bridge/folder_export.py',
            'verify',
            JSON.stringify(current.meta),
          ],
          {
            input: await readFile(await file.path()),
            env: { ...process.env, BRIDGE_BIN: process.env.TMPDIR },
          },
        )
      } else if (mode === 'cancel') {
        await button('Cancel preparation').press('Enter')
        await expect(dialog.getByText('Preparation cancelled.')).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(dialog).toHaveCount(0)
        await page
          .locator('[data-entry-details]')
          .getByRole('button', { name: 'Close', exact: true })
          .press('Enter')
        await button('Export').click()
        await expect(button('North')).toBeVisible()
        release()
        await expect.poll(() => current.done).toBe(true)
        await expect(save).toHaveCount(0)
        await page.reload()
        await button('ExportCases').click()
        continue
      } else if (mode === 'revoke') {
        await expect(save).toBeFocused()
        await page.locator('usecloud-files-v0-7-0').evaluate((el) => {
          el.host = { version: 1, styles: ['/files/style.css'], permissions: [] }
        })
        await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
        await expect(dialog).toHaveCount(0)
        await expect(save).toHaveCount(0)
        await page.reload()
        await button('ExportCases').click()
        continue
      } else {
        if (faults.has(mode)) {
          await expect(button('Cancel preparation')).toHaveCount(0)
          await expect(save, mode).toHaveCount(0)
        }
        await expect(
          dialog.getByText(
            mode === 'corrupt' || faults.has(mode) ? 'ZIP could not be verified' : mode,
          ),
        ).toBeVisible()
      }
      if (mode !== 'save') {
        await expect(save, mode).toHaveCount(0)
        assert.equal(downloads, 3, mode)
        if (faults.has(mode)) console.error('Rejected ZIP metadata:', mode)
      }
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await page
        .locator('[data-entry-details]')
        .getByRole('button', { name: 'Close', exact: true })
        .press('Enter')
    }
    assert.equal(requests, cases.length)
    assert.equal(downloads, 3)
    console.error(
      'Protected folder exports:',
      requests,
      'requests,',
      downloads,
      'verified downloads',
    )
  }
  return { respond, run }
}
