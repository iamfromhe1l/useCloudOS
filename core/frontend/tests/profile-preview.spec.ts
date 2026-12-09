import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  for (const profile of ['family', 'home-server']) {
    test('Setup profile preview ' + profile + ' in ' + theme, async ({ page }, info) => {
      test.skip(
        !process.env.USECLOUD_PROFILE_STORYBOOK ||
          !['desktop', 'compact'].includes(info.project.name),
      )
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.origin === 'http://127.0.0.1:6006' && !url.pathname.startsWith('/api/'))
          return route.continue()
        unexpected.push(url.origin + url.pathname)
        return route.abort()
      })
      // The test owns the axe run; prevent the Storybook addon from running concurrently.
      await page.goto(
        '/iframe.html?id=catalog-setup-profile-preview--' +
          profile +
          '&globals=theme:' +
          theme +
          ';a11y.manual:true&viewMode=story',
      )
      const region = page.getByRole('region', { name: 'Setup profile preview' })
      await expect(region).toBeVisible()
      await expect(
        region.getByText(
          'Read-only preview of suggested applications. Nothing is installed, applied or removed.',
        ),
      ).toBeVisible()
      await expect(region.getByRole('button')).toHaveCount(0)
      const caveat = region.getByText(
        /Synthetic preview data. Availability is not a live registry result/,
      )
      await expect(caveat).toBeInViewport({ ratio: 1 })
      const firstCard = region.getByRole('group', {
        name: profile === 'family' ? 'Files' : 'Containers',
        exact: true,
      })
      expect((await caveat.boundingBox())!.y + (await caveat.boundingBox())!.height).toBeLessThan(
        (await firstCard.boundingBox())!.y,
      )
      for (const name of ['Backup', 'Containers']) {
        const card = region.getByRole('group', { name, exact: true })
        await expect(card.getByText('Selection unavailable', { exact: true })).toBeVisible()
        await expect(card.getByRole('switch')).toBeDisabled()
        await expect(card.getByRole('switch')).not.toBeChecked()
      }
      if (profile === 'family') {
        await expect(region.getByRole('radio', { name: 'Family' })).toBeChecked()
        await expect(region.getByRole('switch', { name: 'Include Files' })).toBeChecked()
        await expect(region.getByRole('switch', { name: 'Include Backup' })).toBeDisabled()
        await expect(region.getByRole('switch', { name: 'Include Containers' })).toBeDisabled()
        await expect(region.getByText('1 of 3 suggested applications selected')).toBeVisible()
      } else {
        await expect(region.getByRole('radio', { name: 'Home Server' })).toBeChecked()
        await expect(region.getByRole('switch', { name: 'Include Files' })).not.toBeChecked()
        await expect(region.getByText('0 of 3 suggested applications selected')).toBeVisible()
      }
      await expect(region.getByText('Available', { exact: true })).toBeVisible()
      await expect(region.getByText('Unavailable', { exact: true })).toBeVisible()
      await expect(region.getByText('Unknown', { exact: true })).toBeVisible()
      const { violations } = await new AxeBuilder({ page })
        .include('section[aria-label="Setup profile preview"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
      ).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      if (process.env.USECLOUD_PROFILE_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_PROFILE_EVIDENCE,
            profile + '-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
          fullPage: true,
        })
      }

      const initialFamily = profile === 'family'
      const initial = region.getByRole('radio', { name: initialFamily ? 'Family' : 'Home Server' })
      const other = region.getByRole('radio', { name: initialFamily ? 'Home Server' : 'Family' })
      const files = region.getByRole('switch', { name: 'Include Files' })
      const backup = region.getByRole('switch', { name: 'Include Backup' })
      const containers = region.getByRole('switch', { name: 'Include Containers' })
      const count = region.getByRole('status')
      const assertSelection = async (filesSelected: boolean) => {
        await expect(files).toBeChecked({ checked: filesSelected })
        await expect(count).toHaveText(
          `${filesSelected ? 1 : 0} of 3 suggested applications selected`,
        )
        await expect(backup).toBeDisabled()
        await expect(containers).toBeDisabled()
        await expect(backup).not.toBeChecked()
        await expect(containers).not.toBeChecked()
      }

      // Start at the selected profile's roving-tabindex radio. Tab bypasses
      // the unavailable switches; Space toggles only the available Files.
      await initial.focus()
      await expect(initial).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(files).toBeFocused()
      await page.keyboard.press('Space')
      await assertSelection(!initialFamily)
      await page.keyboard.press('Tab')
      await expect(backup).not.toBeFocused()
      await expect(containers).not.toBeFocused()

      // Arrow navigation moves focus to the adjacent profile. Space selects
      // it, reset to the target's defaults, and a round trip restores the
      // original defaults rather than retaining the previous opt-in choice.
      await initial.focus()
      await page.keyboard.press(initialFamily ? 'ArrowRight' : 'ArrowLeft')
      await expect(other).toBeFocused()
      await page.keyboard.press('Space')
      await expect(other).toBeChecked()
      await expect(other).toBeFocused()
      await assertSelection(!initialFamily)
      await page.keyboard.press('Tab')
      await expect(files).toBeFocused()
      await page.keyboard.press('Space')
      await assertSelection(initialFamily)
      await other.focus()
      await page.keyboard.press(initialFamily ? 'ArrowLeft' : 'ArrowRight')
      await expect(initial).toBeFocused()
      await page.keyboard.press('Space')
      await expect(initial).toBeChecked()
      await expect(initial).toBeFocused()
      await assertSelection(initialFamily)
      expect(unexpected).toEqual([])
    })
  }
}
