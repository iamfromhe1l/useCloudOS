import { expect, type Locator, type Page } from '@playwright/test'

async function checkDisclosure(page: Page, summary: Locator, explanation: Locator) {
  await expect(summary).toBeVisible()
  await expect(explanation).toHaveCount(1)
  await expect(explanation).toBeHidden()
  await summary.focus()
  await expect(summary).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(explanation).toBeVisible()
  await page.keyboard.press('Space')
  await expect(explanation).toBeHidden()
  await expect(summary).toBeFocused()
}

// Observe the existing UI only. Never activate trial, download or recovery links.
export async function observeRestore(
  page: Page,
  capture: (name: string) => Promise<void>,
  time: string,
  source: string,
) {
  await page
    .getByRole('navigation', { name: 'Backup sections' })
    .getByRole('button', { name: 'Restore', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: 'Restore points' })).toBeVisible()
  const date = page.getByLabel('Backup date')
  await expect(date).toHaveValue('')
  await expect(
    date.getByRole('option', { name: new Date(time).toLocaleString('en-US', { timeZone: 'UTC' }) }),
  ).toHaveCount(1)
  await capture('06-restore-choose')
  await date.selectOption({ label: new Date(time).toLocaleString('en-US', { timeZone: 'UTC' }) })
  await expect(date).toHaveValue('fixture-snapshot')
  await expect(page.getByText(/The source stays in place\./)).toContainText(source)
  await expect(page.getByText('This version has not been tested.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Run trial restore' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download restored file' })).toBeVisible()
  const trial = page.getByRole('region', { name: 'Trial restore', exact: true })
  await checkDisclosure(
    page,
    trial.getByText('Optional check · How it works', { exact: true }),
    trial.getByText(
      'A trial restore is an optional check. Downloading a copy does not require one.',
    ),
  )
  await capture('07-restore-selected')
  const kit = page.getByRole('region', { name: 'Recovery kit' })
  await expect(kit.getByText('External recovery not verified')).toBeVisible()
  await expect(kit.getByText('Instructions only, no files or password.')).toBeVisible()
  await expect(kit.getByRole('link', { name: 'Download recovery instructions' })).toBeVisible()
  await checkDisclosure(
    page,
    kit.getByText('What the guide cannot verify', { exact: true }),
    kit.getByText('It does not export the repository.'),
  )
  await expect(date).toHaveValue('fixture-snapshot')
  await kit.scrollIntoViewIfNeeded()
  await capture('08-restore-recovery-kit')
}
