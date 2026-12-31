import { expect } from '@playwright/test'

export async function reviewPartial(page, fixture, status) {
  const posts = []
  const handler = (route) => {
    const req = route.request()
    if (req.method() === 'GET') return route.fallback()
    posts.push(req.method() + ' ' + req.url())
    return status === 'lost' ? route.abort() : route.fulfill({ status })
  }
  const mask = '**/api/apps/backup/**'
  await page.route(mask, handler)
  try {
    await page.goto(fixture)
    await page.getByRole('button', { name: 'Settings', exact: true }).press('Enter')
    const group = page.getByRole('combobox', { name: 'Pack group' })
    await group.focus()
    await group.press('End')
    await expect(group).toHaveValue('8')
    await page.keyboard.press('Tab')
    const action = page.getByRole('button', { name: 'Check group 8', exact: true })
    await expect(action).toBeFocused()
    expect(posts).toEqual([])
    await action.press('Enter')
    const notice = page.getByRole('status').filter({ hasText: /Group 8 ·/ })
    await expect(notice).toContainText(
      status === 404 || status === 405
        ? 'unavailable'
        : status === 409
          ? 'wait for other'
          : status === 403
            ? 'Administrator access'
            : 'Start not confirmed',
    )
    await expect(notice).toBeInViewport({ ratio: 1 })
    await expect(action).toBeFocused()
    await expect(page.getByText(/Last partial check · Group 3 of 8 · Passed/)).toBeVisible()
    expect(posts).toEqual(['POST ' + fixture + '/api/apps/backup/check-subset?part=8&plan=a'])
  } finally {
    await page.unroute(mask, handler)
  }
}
