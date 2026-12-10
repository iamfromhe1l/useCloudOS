import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { registerContainersHierarchyTests } from './containers-hierarchy.cases'
import { preparePage } from './helpers'

// Synthetic discovery set shared with the discovery spec so navigation cases can
// assert that conditions narrow the list and that the activated row is focusable.
const containers = [
  {
    id: 'web-01',
    name: 'web-frontend',
    image: 'nginx:1.27',
    state: 'running',
    status: 'Up 3 hours',
    created_at: '2026-10-06T12:00:00Z',
  },
  {
    id: 'api-02',
    name: 'api-backend',
    image: 'node:22-alpine',
    state: 'running',
    status: 'Up 3 hours',
    created_at: '2026-10-06T12:01:00Z',
  },
  {
    id: 'db-03',
    name: 'postgres-db',
    image: 'postgres:17',
    state: 'exited',
    status: 'Exited (0) 2 hours ago',
    created_at: '2026-10-06T12:02:00Z',
  },
  {
    id: 'cache-04',
    name: 'redis-cache',
    image: 'redis:7',
    state: 'paused',
    status: 'Paused 1 hour ago',
    created_at: '2026-10-06T12:03:00Z',
  },
  {
    id: 'worker-05',
    name: 'worker-queue',
    image: 'python:3.13-slim',
    state: 'restarting',
    status: 'Restarting 5 minutes ago',
    created_at: '2026-10-06T12:04:00Z',
  },
]

const listRoute = /\/api\/apps\/containers\/containers$/
const detailRoute = /\/api\/apps\/containers\/containers\/[\w-]+$/
const logsRoute = /\/api\/apps\/containers\/containers\/[\w-]+\/logs/

async function mockNavigationBackend(page: Page) {
  await page.route(listRoute, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ containers }),
    }),
  )
  await page.route(detailRoute, (route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop()
    const container = containers.find((item) => item.id === id)
    if (!container)
      return route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'not found' } }),
      })
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...container,
        started_at: '2026-10-06T12:05:00Z',
        restart_count: 0,
        ports: [],
      }),
    })
  })
  await page.route(logsRoute, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        logs: 'api-backend listening on port 3000\nready to accept connections\n',
        truncated: false,
      }),
    }),
  )
}

const searchBox = (page: Page) =>
  page.getByRole('textbox', { name: 'Search containers by name or image' })

async function openContainers(page: Page) {
  await page.goto('/apps/containers')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'web-frontend' })).toBeVisible()
}

// Query + filter + sort that narrow the list to a single running container so the
// activated row (api-backend) is the only visible result and focus is unambiguous.
async function applyConditions(page: Page) {
  await searchBox(page).fill('backend')
  await page.getByRole('radio', { name: 'Running', exact: true }).click()
  await page.getByRole('radio', { name: 'Name', exact: true }).click()
  await expectConditionsRestored(page)
}

async function expectConditionsRestored(page: Page) {
  // A matching result count alone does not prove the selected filter or sort
  // was written to the shell history entry: the query is already restrictive.
  await expect(page).toHaveURL(
    (url) =>
      /^\/apps\/containers\/?$/.test(url.pathname) &&
      url.searchParams.get('query') === 'backend' &&
      url.searchParams.get('filter') === 'running' &&
      url.searchParams.get('sort') === 'name',
  )
  await expect(searchBox(page)).toHaveValue('backend')
  await expect(page.getByRole('radio', { name: 'Running', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(page.getByRole('radio', { name: 'Name', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(page.getByRole('heading', { name: 'api-backend' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'web-frontend' })).toHaveCount(0)
  await expect(page.getByText('Showing 1 of 5 containers')).toBeVisible()
}

test.beforeEach(async ({ page }, info) => {
  await preparePage(page, info.title)
  await mockNavigationBackend(page)
})

test('containers navigation restores conditions and focus through the details link', async ({
  page,
}) => {
  await openContainers(page)
  await applyConditions(page)

  await page.getByRole('link', { name: 'View details for api-backend' }).click()
  await expect(page.getByRole('link', { name: 'Back to containers' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'api-backend' }).first()).toBeVisible()

  await page.getByRole('link', { name: 'Back to containers' }).click()
  await expectConditionsRestored(page)
  // Focus returns to the activated container row, not the search field.
  await expect(page.locator('[data-container-id="api-02"]')).toBeFocused()
})

test('containers navigation carries conditions through the card menu and Back', async ({
  page,
}) => {
  await openContainers(page)
  await applyConditions(page)

  // Enter details through the card's More actions menu so the menu navigation
  // must carry the discovery conditions and focus too.
  await page.getByRole('button', { name: 'More actions for api-backend' }).click()
  await page.getByRole('menuitem', { name: 'Open details' }).click()
  await expect(page.getByRole('link', { name: 'Back to containers' })).toBeVisible()

  await page.getByRole('link', { name: 'Back to containers' }).click()
  await expectConditionsRestored(page)
  await expect(page.locator('[data-container-id="api-02"]')).toBeFocused()
})

test('containers navigation restores conditions on browser Back and Forward', async ({ page }) => {
  await openContainers(page)
  await applyConditions(page)

  await page.getByRole('link', { name: 'View details for api-backend' }).click()
  await expect(page.getByRole('link', { name: 'Back to containers' })).toBeVisible()
  // The shell pushes the details route asynchronously; wait for the URL to settle
  // so the history entry Back returns to exists before going Back. Under parallel
  // load the push can lag behind the internal router rendering the details view.
  await page.waitForURL(/\/apps\/containers\/api-02/)

  // Browser Back instead of the explicit Back button. Conditions live in the list
  // route's search, so the shell URL and the router restore them on Back.
  await page.goBack()
  await expectConditionsRestored(page)

  await page.goForward()
  await expect(page).toHaveURL(/\/apps\/containers\/api-02/)
  await expect(page.getByRole('link', { name: 'Back to containers' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'api-backend' }).first()).toBeVisible()
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual(
    [],
  )
})

test('containers navigation keeps conditions after Back, Forward and explicit Back', async ({
  page,
}) => {
  await openContainers(page)
  await applyConditions(page)

  await page.getByRole('link', { name: 'View details for api-backend' }).click()
  await expect(page.getByRole('link', { name: 'Back to containers' })).toBeVisible()
  await page.waitForURL(/\/apps\/containers\/api-02/)

  // Regression: browser Back then Forward replays the details entry without
  // history state, so the explicit Back control must rebuild the list conditions
  // from the details URL instead of the dropped state.
  await page.goBack()
  await expectConditionsRestored(page)
  await page.goForward()
  await expect(page.getByRole('link', { name: 'Back to containers' })).toBeVisible()

  await page.getByRole('link', { name: 'Back to containers' }).click()
  await expectConditionsRestored(page)
})

test('containers navigation restores conditions and focus from the Logs view', async ({ page }) => {
  await openContainers(page)
  await applyConditions(page)

  // Open the Logs tab straight from the card menu, then return with Back.
  await page.getByRole('button', { name: 'More actions for api-backend' }).click()
  await page.getByRole('menuitem', { name: 'Logs' }).click()
  await expect(page.getByRole('tab', { name: 'Logs' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('api-backend listening on port 3000')).toBeVisible()

  await page.getByRole('link', { name: 'Back to containers' }).click()
  await expectConditionsRestored(page)
  await expect(page.locator('[data-container-id="api-02"]')).toBeFocused()
})

test('containers discovery conditions survive Compose preview and explicit Back', async ({
  page,
}) => {
  await openContainers(page)
  await applyConditions(page)
  const compose = page.getByRole('link', { name: 'Compose preview' })
  await expect(compose).toBeVisible()
  await compose.click()
  await expect(page.getByRole('textbox', { name: 'Compose YAML' })).toBeVisible()
  await page.goBack()
  await expectConditionsRestored(page)
  await page.goForward()
  await expect(page.getByRole('textbox', { name: 'Compose YAML' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to containers' }).click()
  await expectConditionsRestored(page)
})

registerContainersHierarchyTests()
