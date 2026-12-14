import { expect, type Page } from '@playwright/test'

export async function observeCompactStoreOrder(page: Page) {
  if ((page.viewportSize()?.width ?? 0) >= 600) return
  const access = page
    .getByRole('heading', { name: 'Requested access', exact: true })
    .locator('xpath=ancestor::section[1]')
  const open = page.getByRole('link', { name: 'Open', exact: true })
  await expect(access).toBeVisible()
  await expect(open).toBeVisible()
  const accessElement = await access.elementHandle()
  expect(
    await open.evaluate(
      (element, before) =>
        Boolean(before.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
      accessElement,
    ),
  ).toBe(true)
  const [accessBounds, openBounds] = await Promise.all([access.boundingBox(), open.boundingBox()])
  expect(accessBounds).not.toBeNull()
  expect(openBounds).not.toBeNull()
  expect(accessBounds!.y + accessBounds!.height).toBeLessThanOrEqual(openBounds!.y)
}
