import { expect } from '@playwright/test'

async function readableWords(label, expected) {
  await expect(label).toBeVisible()
  await expect(label).toHaveText(expected)
  const broken = await label.evaluate((el) => {
    const text = el.firstChild
    const range = el.ownerDocument.createRange()
    const box = el.parentElement.getBoundingClientRect()
    return Array.from(text.textContent.matchAll(/\S+/g)).some((match) => {
      const start = match.index
      range.setStart(text, start)
      range.setEnd(text, start + match[0].length)
      const rect = range.getBoundingClientRect()
      return (
        range.getClientRects().length !== 1 ||
        rect.left < box.left - 1 ||
        rect.right > box.right + 1
      )
    })
  })
  expect(broken, expected).toBe(false)
}

async function readableSelection(select, expected) {
  expect(await select.evaluate((el) => el.selectedOptions[0].text)).toBe(expected)
  await readableWords(
    select.locator('..').locator('span[aria-hidden=true]').getByText(expected, { exact: true }),
    expected,
  )
}

export async function reviewHistory({ activity, page, list, capture, setUnavailable, setLegacy }) {
  const rows = list.getByRole('listitem')
  const latest = activity.getByRole('group', { name: 'Latest reported operation' })
  const combo = (name) => activity.getByRole('combobox', { name, exact: true })
  const kind = combo('Operation')
  const outcome = combo('Outcome')
  const order = combo('Order')
  const reset = activity.getByRole('button', { name: 'Reset filters' })
  await expect(rows).toHaveCount(10)
  await expect(latest.getByText('In progress')).toBeVisible()
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  await expect(cancel).toBeVisible()
  await activity.getByRole('button', { name: 'Next page' }).press('Enter')
  await expect(activity.getByText('24 of 24 records · Page 2 of 3')).toBeFocused()
  await expect(rows.first().locator('time')).toHaveAttribute('datetime', '2026-12-04T08:00:00Z')
  await kind.press('ArrowDown')
  await kind.press('ArrowDown')
  await expect(kind).toHaveValue('scheduled')
  await page.keyboard.press('Tab')
  await expect(outcome).toBeFocused()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await expect(outcome).toHaveValue('failed')
  await expect(rows).toHaveCount(4)
  await expect(list.getByText('Fixture operation did not complete.')).toHaveCount(4)
  await expect(latest.getByText('In progress')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(order).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(rows.first().locator('time')).toHaveAttribute('datetime', '2026-12-03T22:00:00Z')
  await kind.scrollIntoViewIfNeeded()
  await expect(list.getByText('The operation did not complete successfully.')).toHaveCount(0)
  await readableSelection(kind, 'Scheduled backup')
  await capture('filtered')
  if (page.viewportSize().width === 390) {
    await page.evaluate(() => {
      globalThis.document.documentElement.style.fontSize = '200%'
    })
    await readableSelection(kind, 'Scheduled backup')
    await readableWords(
      rows.first().getByText('Scheduled backup', { exact: true }),
      'Scheduled backup',
    )
    await kind.scrollIntoViewIfNeeded()
    await capture('filters-zoom')
    await rows.first().scrollIntoViewIfNeeded()
    expect(await activity.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await capture('zoom')
    await page.evaluate(() => {
      globalThis.document.documentElement.style.fontSize = ''
    })
  }
  setUnavailable(true)
  await expect(activity.getByText(/Last known history: 4 of 24/)).toBeVisible()
  await expect(order).toBeFocused()
  await expect(latest.getByText('Status unknown')).toBeVisible()
  await expect(latest.getByText('Last known: Backup')).toBeVisible()
  await expect(latest.getByText('In progress')).toHaveCount(0)
  setUnavailable(false)
  await expect(latest.getByText('In progress')).toBeVisible()
  await expect(rows).toHaveCount(4)
  await outcome.selectOption('cancelled')
  await expect(activity.getByText(/No matching records/)).toBeVisible()
  await expect(list).toHaveCount(0)
  await reset.press('Enter')
  await expect(kind).toBeFocused()
  await expect(order).toHaveValue('newest')
  await expect(rows).toHaveCount(10)
  await expect(activity.getByText('24 of 24 records · Page 1 of 3')).toBeVisible()
  setLegacy()
  await expect(latest).toHaveCount(0)
  await expect(cancel).toHaveCount(0)
  await expect(page.getByText('Writing encrypted backup…')).toHaveCount(0)
  await expect(activity.getByText(/has not confirmed a current operation/)).toBeVisible()
  await outcome.selectOption('unknown')
  await expect(list.getByText('Last reported: running')).toHaveCount(4)
  await expect(list.getByText('running', { exact: true })).toHaveCount(0)
  await readableSelection(outcome, 'Unknown or unconfirmed')
  await outcome.scrollIntoViewIfNeeded()
  await capture('legacy')
  if (page.viewportSize().width === 390) {
    await page.evaluate(() => {
      globalThis.document.documentElement.style.fontSize = '200%'
    })
    await outcome.scrollIntoViewIfNeeded()
    await readableSelection(outcome, 'Unknown or unconfirmed')
    await capture('unknown-zoom')
    await page.evaluate(() => {
      globalThis.document.documentElement.style.fontSize = ''
    })
  }
}
