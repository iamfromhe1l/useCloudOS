import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

type Evidence = (page: Page, project: string, theme: string, state: string) => Promise<void>

export function registerDeveloperVisibilityTests(evidence: Evidence) {
  for (const theme of ['light', 'dark']) {
    test(`Developer mode presentation preference ${theme}`, async ({ page }, info) => {
      await preparePage(page, theme)
      await page.goto('/')
      await page
        .getByRole('toolbar', { name: 'Application launcher' })
        .getByRole('link', { name: 'Settings', exact: true })
        .click()
      const nav = page.getByRole('tablist', { name: 'Settings sections' })
      await nav.getByRole('tab', { name: 'Device info', exact: true }).click()
      const pane = page.getByRole('tabpanel')
      const mode = pane.getByRole('switch', { name: 'Developer mode' })
      const kernel = pane.getByText('Kernel', { exact: true })
      await expect(mode).not.toBeChecked()
      await expect(kernel).toHaveCount(0)
      await expect(pane.getByText('usecloud-dev', { exact: true })).toBeVisible()
      await expect(pane.getByText('Debian GNU/Linux 13', { exact: true })).toBeVisible()
      await evidence(page, info.project.name, theme, 'developer-off')
      await pane.getByRole('button', { name: 'Refresh', exact: true }).focus()
      await page.keyboard.press('Tab')
      await expect(mode).toBeFocused()
      await page.keyboard.press('Space')
      await expect(mode).toBeChecked()
      await expect(mode).toBeFocused()
      await expect(kernel).toBeVisible()
      await expect(pane.getByText('Architecture', { exact: true })).toBeVisible()
      await evidence(page, info.project.name, theme, 'developer-on')
      await nav.getByRole('tab', { name: 'About', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'About useCloudOS' })).toBeVisible()
      await nav.getByRole('tab', { name: 'Device info', exact: true }).click()
      await expect(mode).toBeChecked()
      await expect(kernel).toBeVisible()
      await page.reload()
      await expect(mode).toBeChecked()
      await expect(kernel).toBeVisible()
      await mode.focus()
      await page.keyboard.press('Space')
      await expect(mode).not.toBeChecked()
      await expect(mode).toBeFocused()
      await expect(kernel).toHaveCount(0)
      await page.reload()
      await expect(mode).not.toBeChecked()
      await expect(kernel).toHaveCount(0)
    })
  }
}
