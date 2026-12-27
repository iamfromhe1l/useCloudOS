import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from '../../../../core/frontend/tests/helpers'

const example = `services:
  gallery:
    image: example/gallery:1
    depends_on: [worker, database]
  worker:
    image: example/worker:1
    depends_on: [database]
  database:
    image: example/db:1`
for (const theme of ['dark', 'light'] as const) {
  test('reviews only complete local dependency graphs in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    await page.goto('/apps/containers')
    await expect(page.getByText('example-container', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'Compose preview' }).press('Enter')
    const source = page.getByRole('textbox', { name: 'Compose YAML' })
    await expect(source).toBeVisible()
    const requests: string[] = []
    page.on('request', (req) => {
      if (new URL(req.url()).pathname.startsWith('/api/apps/containers/') || req.method() !== 'GET')
        requests.push(req.method())
    })
    const result = page.getByRole('region', { name: 'Compose preview' })
    const graph = result.getByRole('region', { name: 'Service dependencies' })
    const preview = page.getByRole('button', { name: 'Preview', exact: true })
    async function submit(value: string) {
      await source.fill(value)
      await expect(graph).toHaveCount(0)
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: 'Choose file' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(preview).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(result).toBeFocused()
    }
    await submit(example)
    await expect(graph.getByRole('listitem')).toHaveText([
      'database — No declared dependencies',
      'worker — Depends on: database',
      'gallery — Depends on: worker, database',
    ])
    await assertShellGeometry(page)
    await graph.scrollIntoViewIfNeeded()
    await expect(graph).toBeInViewport()
    const evidence = process.env.USECLOUD_COMPOSE_EVIDENCE
    if (evidence)
      await page.screenshot({
        path: evidence + '/dependencies-' + info.project.name + '-' + theme + '.png',
        animations: 'disabled',
      })
    const { violations } = await new AxeBuilder({ page })
      .include('[data-app-window]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations).toEqual([])
    const enlarged = await page.addStyleTag({ content: 'html { font-size: 200% }' })
    expect(await graph.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await enlarged.evaluate((node) => node.remove())
    await submit(example + '\n    depends_on: [gallery]')
    await expect(result.getByText(/Dependency cycle/)).toBeVisible()
    await expect(graph).toHaveCount(0)
    await submit(example.replace('[database]', '{database: {condition: service_healthy}}'))
    await expect(result.getByText(/Conditions and long syntax/)).toBeVisible()
    await expect(graph).toHaveCount(0)
    await page.getByRole('button', { name: 'Clear', exact: true }).press('Enter')
    await expect(result.getByText('No preview yet')).toBeVisible()
    expect(requests).toEqual([])
  })
}
