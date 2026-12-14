import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'
import { registerImmichPreflight } from './immich-preflight.cases'

const example = `services:
  web:
    image: example/web:1
    ports:
      - "8080:80"
    volumes:
      - cache:/data
volumes:
  cache:
`
const warningExample = `services:
  worker:
    image: example/worker:2
    restart: always
    environment:
      SAMPLE_LABEL: local-example
`

async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('[data-app-window]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual(
    [],
  )
  await assertShellGeometry(page)
}

for (const theme of ['light', 'dark'] as const) {
  test('local Compose preview in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    test.setTimeout(90_000)
    await preparePage(page, theme)
    const screenshot = async (name: string) => {
      if (!process.env.USECLOUD_COMPOSE_EVIDENCE) return
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: resolve(
          process.env.USECLOUD_COMPOSE_EVIDENCE,
          name + '-' + info.project.name + '-' + theme + '.png',
        ),
        animations: 'disabled',
      })
    }
    await page.goto('/apps/containers')
    await expect(page.getByText('example-container', { exact: true })).toBeVisible()
    const entry = page.getByRole('link', { name: 'Compose preview' })
    await expect(entry).toBeVisible()
    await screenshot('entry')
    await entry.focus()
    await entry.press('Enter')
    const source = page.getByRole('textbox', { name: 'Compose YAML' })
    const result = page.getByRole('region', { name: 'Compose preview' })
    const preview = page.getByRole('button', { name: 'Preview', exact: true })
    await expect(source).toBeVisible()
    await expect(preview).toBeDisabled()
    await expect(result.getByText('No preview yet')).toBeVisible()
    await accessible(page)
    await screenshot('empty')

    // Only observe browser requests. No actual app backend is connected.
    const appRequests: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/apps/containers/'))
        appRequests.push(request.method())
    })
    await source.fill(example)
    await source.focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Choose file' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(preview).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(result.getByRole('heading', { name: 'web', exact: true })).toBeVisible()
    await expect(result.getByText('example/web:1', { exact: true })).toBeVisible()
    await expect(result.getByText('8080:80', { exact: true })).toBeVisible()
    await expect(result.getByText('cache:/data', { exact: true })).toBeVisible()
    await expect(result.getByText('cache', { exact: true })).toBeVisible()
    await expect(result).toBeFocused()
    await accessible(page)
    const plan = result.getByRole('region', { name: 'Static import plan' })
    await expect(plan.getByText('Subset checks passed')).toBeVisible()
    await expect(plan.getByText('Port: 8080 → 80 (tcp)')).toBeVisible()
    await expect(plan.getByText('Volume: cache → /data (read/write)')).toBeVisible()
    await plan.scrollIntoViewIfNeeded()
    await screenshot('static-plan-ready')
    await screenshot('ready')

    const multi = `services:
  web:
    image: example/web:1
    ports:
      - target: 80
        published: "8080"
        protocol: tcp
    volumes:
      - source: cache
        target: /data
        read_only: true
  worker:
    image: example/${'long-name-'.repeat(20)}:1
volumes:
  cache:
`
    await source.fill(multi)
    await preview.click()
    await expect(result.getByText('2 services', { exact: true })).toBeVisible()
    await expect(result.getByText('target: 80 · published: 8080 · protocol: tcp')).toBeVisible()
    await expect(result.getByText('source: cache · target: /data · read_only: true')).toBeVisible()
    await expect(result.getByRole('heading', { name: 'worker', exact: true })).toBeVisible()
    await accessible(page)
    await screenshot('multiple-services')

    await source.fill(warningExample)
    await expect(result.getByText('No preview yet')).toBeVisible()
    await preview.click()
    await expect(result.getByRole('heading', { name: 'worker', exact: true })).toBeVisible()
    await expect(result.getByText(/ignored fields — restart, environment/)).toBeVisible()
    await expect(result).not.toContainText('local-example')
    await accessible(page)
    await expect(plan.getByText('Incomplete plan')).toBeVisible()
    await expect(plan.getByText('services.worker.environment', { exact: true })).toBeVisible()
    await expect(plan).not.toContainText('local-example')
    await source.fill(`services:
  web:
    image: example/web:1
    ports: ["8080:80"]
    volumes: ["missing:/data"]
  other:
    image: example/other:1
    ports: ["8080:81"]`)
    await preview.focus()
    await preview.press('Enter')
    await expect(result).toBeFocused()
    await expect(plan.getByText('Incomplete plan')).toBeVisible()
    await expect(plan.getByText(/Published port 8080\/tcp is declared more than once/)).toHaveCount(
      2,
    )
    await expect(plan.getByText(/Named volume reference is missing/)).toBeVisible()
    await expect(plan.getByText(/^Port: 8080/)).toHaveCount(0)
    await accessible(page)
    await plan.scrollIntoViewIfNeeded()
    await screenshot('static-plan-conflict')
    await source.fill(warningExample)
    await preview.click()
    await screenshot('warning')

    const omitted =
      'services:\n  worker:\n    image: []\n    ports:\n' +
      Array.from({ length: 33 }, (_, i) => '      - "' + (8000 + i) + ':80"').join('\n') +
      '\n    volumes:\n      - cache:/data\n      - [other]\nvolumes: []'
    await source.fill(omitted)
    await preview.click()
    const service = result
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'worker', exact: true }) })
    await expect(service.getByText('Not previewed', { exact: true })).toHaveCount(2)
    await expect(service.getByText('Some details not previewed', { exact: true })).toBeVisible()
    await expect(service.getByText('cache:/data', { exact: true })).toBeVisible()
    const named = result
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Declared named volumes' }) })
    await expect(named.getByText('Not previewed', { exact: true })).toBeVisible()
    await expect(result.getByText(/ports exceeds the preview limit/)).toBeVisible()
    await accessible(page)
    await named.scrollIntoViewIfNeeded()
    await screenshot('omitted')

    await source.fill('services: [')
    await preview.click()
    await expect(result.getByRole('alert')).toContainText('The YAML could not be read')
    await accessible(page)
    await screenshot('error')

    await page.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(source).toHaveValue('')
    await expect(result.getByText('No preview yet')).toBeVisible()
    await expect(plan).toHaveCount(0)
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Choose file', exact: true }).click()
    await (
      await chooser
    ).setFiles({ name: 'compose.yaml', mimeType: 'text/yaml', buffer: Buffer.from(example) })
    await expect(source).toHaveValue(example)
    await expect(page.getByText('Local file loaded: compose.yaml')).toBeVisible()
    await expect(preview).toBeEnabled()
    await screenshot('file-loaded')
    await preview.click()
    await expect(result.getByText('example/web:1', { exact: true })).toBeVisible()
    await expect(plan.getByText('Subset checks passed')).toBeVisible()
    await expect(plan.getByText('Port: 8080 → 80 (tcp)')).toBeVisible()
    const oversized = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Choose file', exact: true }).click()
    await (
      await oversized
    ).setFiles({
      name: 'large.yaml',
      mimeType: 'text/yaml',
      buffer: Buffer.alloc(64 * 1024 + 1, 'x'),
    })
    await expect(result.getByRole('alert')).toContainText(
      'Compose files must be 64 KiB or smaller.',
    )
    await expect(source).toHaveValue('')
    await expect(preview).toBeDisabled()
    await accessible(page)
    await screenshot('oversize')
    await source.fill(example)
    await preview.focus()
    await preview.press('Enter')
    await expect(result.getByText('example/web:1', { exact: true })).toBeVisible()
    await expect(source).toHaveValue(example)
    await expect(plan.getByText('Subset checks passed')).toBeVisible()
    await expect(result).toBeFocused()
    expect(appRequests).toEqual([])
    const back = page.getByRole('link', { name: 'Back to containers' })
    await back.focus()
    await back.press('Enter')
    await expect(entry).toBeVisible()
    await entry.focus()
    await entry.press('Enter')
    await expect(source).toHaveValue('')
    await expect(result.getByText('No preview yet')).toBeVisible()
  })

  test(
    'Compose preview remains available without container list data in ' + theme,
    async ({ page }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      await preparePage(page, theme)
      await page.route('**/api/apps/containers/containers', (route) =>
        route.fulfill({
          status: 503,
          json: { error: { code: 'DOCKER_UNAVAILABLE', message: 'Synthetic unavailable' } },
        }),
      )
      await page.goto('/apps/containers')
      await expect(page.getByText('Docker is unavailable.', { exact: true })).toBeVisible()
      await page.getByRole('link', { name: 'Compose preview' }).click()
      await page.getByRole('textbox', { name: 'Compose YAML' }).fill(example)
      await page.getByRole('button', { name: 'Preview', exact: true }).click()
      await expect(
        page
          .getByRole('region', { name: 'Compose preview' })
          .getByText('example/web:1', { exact: true }),
      ).toBeVisible()
      await accessible(page)
    },
  )
}

registerImmichPreflight(accessible)
