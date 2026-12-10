import { expect, type Locator } from '@playwright/test'

export async function assertTextFits(locator: Locator) {
  await expect(locator).toBeVisible()
  const metrics = await locator.evaluate((el) => ({
    text: el.textContent,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }))
  expect(
    metrics.scrollWidth <= metrics.clientWidth && metrics.scrollHeight <= metrics.clientHeight,
    JSON.stringify(metrics),
  ).toBe(true)
}

export async function assertOrderedDockControls(toolbar: Locator) {
  const boxes = await toolbar.locator(':scope > a, :scope > button').evaluateAll((controls) =>
    controls.map((control) => {
      const { left, right } = control.getBoundingClientRect()
      return { left, right }
    }),
  )
  expect(boxes.length).toBeGreaterThan(1)
  expect(boxes.every((box, index) => index === 0 || box.left >= boxes[index - 1]!.right - 1)).toBe(
    true,
  )
}

export async function assertContentReachable(locator: Locator) {
  await locator.scrollIntoViewIfNeeded()
  await expect(locator).toBeInViewport()
}
