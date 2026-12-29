import { expect } from '@playwright/test'

import { registerProtectedPower } from './power-contract'

registerProtectedPower(async (page, check) => {
  await page.getByRole('tab', { name: 'Device info', exact: true }).press('Enter')
  const panel = page.getByRole('region', { name: 'Backup power' })
  const button = panel.getByRole('button', { name: 'Check UPS', exact: true })
  const time = panel.locator('time')
  const meter = panel.getByRole('progressbar')
  const state = panel.getByRole('status')
  const has = async (...labels: string[]) => {
    for (const label of labels) await expect(state.getByText(label, { exact: true })).toBeVisible()
  }
  const next = async (...labels: string[]) => {
    await check(button)
    await expect(button).toBeFocused()
    await has(...labels)
    await expect(panel).not.toContainText('private-marker')
  }
  const empty = async (label: string) => {
    await next(label)
    await expect(state).toHaveText(label)
    await expect(time).toHaveCount(0)
    await expect(meter).toHaveCount(0)
  }
  const warnings = async (...labels: string[]) => {
    await next('Input unknown', ...labels)
    await expect(time).toHaveAttribute('datetime', /Z$/)
    await expect(state).not.toContainText(/Mains input|On battery|Battery charge|Estimated runtime/)
    await expect(meter).toHaveCount(0)
  }

  await has('Check the UPS once. No live monitoring.')
  await empty('UPS data unavailable.')
  await next('Mains input', 'Charging', '82.5%', '744 h 0 min')
  await expect(time).toHaveAttribute('datetime', /Z$/)
  await next('On battery', 'Discharging')
  await expect(state.getByText('Unknown', { exact: true })).toHaveCount(2)
  await expect(meter).toHaveCount(0)
  await next('On battery', 'Low battery', '0%', '0 s')
  await expect(meter).toHaveAttribute('aria-valuenow', '0')
  await next('Mains input', 'Replace battery')
  await next('Mains input', 'Output off', 'Bypass active', 'Discharging')
  await warnings('Forced shutdown signal', 'UPS alarm', 'Overload')
  await empty('UPS state unknown.')
  await empty('UPS state unknown.')
  await warnings('Replace battery')
  for (const label of [
    'UPS state unknown.', // runtime exceeds 31 days
    'UPS state unknown.', // malformed
    'UPS state unknown.', // partial
    'Reading out of date.',
    'UPS check timed out.',
    'UPS reporting unsupported.',
    'Could not read UPS data.',
    'UPS data unavailable.', // foreign generation
    'UPS data unavailable.', // changed binding
  ])
    await empty(label)
  await next('Mains input')
  await expect(time).toHaveCount(1)
  await empty('UPS access denied.')
})
