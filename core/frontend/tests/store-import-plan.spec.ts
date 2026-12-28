import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'

for (const theme of ['light', 'dark'] as const)
  test('Compare a Compose image and local recipe in ' + theme, async ({ page, baseURL }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    const image = 'fixture.invalid/app@sha256:' + 'a'.repeat(64)
    const files = parse(
      await readFile(
        new URL('../../../apps/files/manifest/manifest.yaml', import.meta.url),
        'utf8',
      ),
    )
    const pkg = {
      manifest: {
        ...files,
        metadata: { ...files.metadata, id: 'reader', name: 'Reader' },
        runtime: { type: 'container', image, internalPort: 80 },
        backend: undefined,
        frontend: undefined,
        permissions: ['storage.app-data'],
      },
      trust: 'unsigned',
      digest: 'example',
    }
    await page.route('**/api/v1/catalog', (route) =>
      route.fulfill({
        json: {
          applications: [pkg, { manifest: files, trust: 'unsigned', digest: 'files' }],
          source: 'local',
        },
      }),
    )
    await page.goto('/apps/containers')
    await page.getByRole('link', { name: 'Compose preview' }).press('Enter')
    await page
      .getByRole('textbox', { name: 'Compose YAML' })
      .fill('services:\n  reader:\n    image: ' + image + '\n    restart: always')
    await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
    const plan = page.getByRole('region', { name: 'Static import plan' })
    await expect(plan).toContainText('Incomplete plan')
    const reference = await plan.getByText(/^Image reference:/).innerText()
    const unexpected: string[] = []
    page.on('request', (req) => {
      if (
        req.method() !== 'GET' ||
        new URL(req.url()).origin !== baseURL ||
        req.url().includes('fixture.invalid')
      )
        unexpected.push(req.url())
    })
    await page.goto('/store')
    const options = page.getByRole('button', { name: 'Store options' })
    await options.press('Enter')
    await page.getByRole('menuitem', { name: /or Compose/ }).press('Enter')
    const region = page.getByRole('region', { name: 'Local catalog comparison' })
    const input = region.getByRole('textbox')
    await input.fill('reader')
    await input.press('Enter')
    await expect(region).toContainText('Use one literal')
    await input.fill('reader:v1')
    await input.press('Enter')
    await expect(region).toContainText('No exact image')
    await input.fill(reference.slice('Image reference: '.length))
    await input.press('Enter')
    await expect(region).toContainText('Catalog match · Reader')
    await expect(region).toContainText('No verified signature')
    await expect(region).toContainText('Requested access')
    async function check(state: string) {
      await region.getByText(/A match does not/).scrollIntoViewIfNeeded()
      expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      expect(
        (
          await new AxeBuilder({ page })
            .include('[aria-label="Local catalog comparison"]')
            .analyze()
        ).violations,
      ).toEqual([])
      if (process.env.IMPORT_EVIDENCE)
        await page.screenshot({
          path: resolve(
            process.env.IMPORT_EVIDENCE,
            state + '-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
    }
    await check('image')
    const details = region.getByText('Package details · Reader')
    const metadata = region.getByRole('region', { name: 'Package and resources' })
    await expect(metadata).toBeHidden()
    await details.press('Enter')
    await expect(metadata).toBeVisible()
    await expect(metadata).toContainText(image)
    await expect(details).toBeFocused()
    await details.press('Space')
    await expect(metadata).toBeHidden()
    await expect(region.getByText(/No verified signature/)).toBeVisible()
    await input.fill('')
    await expect(region).not.toContainText('Reader')
    await region.getByRole('button', { name: 'Shared files and recovery' }).press('Enter')
    await expect(region).toContainText('Catalog match · Files')
    await expect(region).toContainText('Application ID missing')
    await check('recipe')
    await region.getByRole('button', { name: 'Reset comparison' }).press('Enter')
    await expect(input).toBeFocused()
    await expect(region).not.toContainText('Catalog match')
    await page.getByRole('button', { name: 'All applications' }).press('Enter')
    await expect(options).toBeFocused()
    expect(unexpected).toEqual([])
  })
