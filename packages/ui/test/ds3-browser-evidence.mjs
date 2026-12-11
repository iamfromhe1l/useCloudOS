// Actual compiled Storybook and existing Core route, strictly local synthetic fixtures.
// Run with npm run build:shared, npm run storybook:build -w @usecloud/core-frontend,
// an HTTP server for storybook-static and Core Vite dev server. No backend is used.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mockBackend } from '../../../core/frontend/tests/helpers.ts'

const output = path.resolve(process.argv[2] ?? 'docs/design/evidence/ds3-foundation')
await mkdir(output, { recursive: true })
const storyBase = process.env.DS3_STORYBOOK_URL ?? 'http://127.0.0.1:8767'
const coreBase = process.env.DS3_CORE_URL ?? 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  executablePath: process.env.DS3_CHROMIUM ?? '/usr/bin/chromium',
})
const results = []
const focusOnly = process.env.DS3_FOCUS_ONLY === '1'
const modes = ['dark', 'light']
const seeds = { moss: '#a7c957', lavender: '#ab93e8' }
const sizes = { desktop: { width: 1440, height: 900 }, compact: { width: 390, height: 844 } }
const story = (name, mode) =>
  `${storyBase}/iframe.html?id=foundations-design-system-3-0--${name}&viewMode=story&globals=theme:${mode}`

async function open(viewport, mode, seed, url, fixture = false, media = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    colorScheme: mode,
    reducedMotion: 'reduce',
    ...media,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(
    ({ mode, seed }) => {
      globalThis.localStorage.setItem('usecloudos-theme-mode', mode)
      globalThis.localStorage.setItem('usecloudos-theme-seed', seed)
    },
    { mode, seed },
  )
  // Prevent any unfaked API access. The existing fixture handles only its registered routes.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
  )
  if (fixture) await mockBackend(page)
  await page.goto(url)
  await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
  await expect(page.locator('html')).toHaveAttribute('data-theme-seed', seed)
  await page.evaluate(() => globalThis.document.fonts.ready)
  return { page, errors }
}
async function checkAndCapture(page, errors, name, opts = {}) {
  const measurement = await page.evaluate(() => ({
    width: globalThis.innerWidth,
    scroll: globalThis.document.documentElement.scrollWidth,
    font: [...globalThis.document.fonts].some(
      (font) => font.family.includes('Roboto Flex Variable') && font.status === 'loaded',
    ),
  }))
  expect(measurement.scroll, name).toBeLessThanOrEqual(measurement.width + 1)
  expect(errors, name).toEqual([])
  expect(measurement.font, name).toBe(true)
  await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled', ...opts })
  results.push({ name, measurement })
}
// Real keyboard movement: the selected marker remains when focus leaves,
// while a focused selected control has both distinct geometrical indicators.
async function forcedColorsReview() {
  async function tabTo(page, target) {
    for (let i = 0; i < 20; i++) {
      if (await target.evaluate((el) => el.matches(':focus-visible'))) return
      await page.keyboard.press('Tab')
    }
    await expect(target).toBeFocused()
  }
  async function state(control, name, selected, focused) {
    const inspect = () =>
      control.evaluate((el) => {
        const s = globalThis.getComputedStyle(el)
        return {
          borderStyle: s.borderTopStyle,
          borderWidth: s.borderTopWidth,
          outlineStyle: s.outlineStyle,
          outlineWidth: s.outlineWidth,
          outlineOffset: s.outlineOffset,
          focusVisible: el.matches(':focus-visible'),
        }
      })
    // Chromium can briefly expose its native focus ring during the keyboard
    // event before the painted application rule settles. Assert the actual
    // stable indicator instead of sampling that intermediate frame.
    await expect
      .poll(
        async () => {
          const style = await inspect()
          return {
            border: style.borderStyle,
            visible: style.focusVisible,
            outline: style.outlineStyle,
            offset: focused ? style.outlineOffset : null,
          }
        },
        { message: name },
      )
      .toEqual({
        border: selected ? 'double' : 'solid',
        visible: focused,
        outline: focused ? 'solid' : 'none',
        offset: focused ? '3px' : null,
      })
    const style = await inspect()
    expect(style.borderStyle, name).toBe(selected ? 'double' : 'solid')
    expect(style.borderWidth, name).toBe('3px')
    expect(style.focusVisible, name).toBe(focused)
    if (focused) {
      expect(style.outlineStyle, name).toBe('solid')
      expect(Number.parseFloat(style.outlineWidth), name).toBeGreaterThanOrEqual(2)
      expect(Number.parseFloat(style.outlineOffset), name).toBeGreaterThan(0)
    } else {
      expect(style.outlineStyle, name).toBe('none')
    }
    results.push({ name, selected, focused, style })
  }
  const ordinary = await open(sizes.desktop, 'dark', seeds.moss, story('overview', 'dark'), false, {
    forcedColors: 'active',
  })
  const page = ordinary.page
  const system = page.getByRole('radio', { name: 'System' }),
    dark = page.getByRole('radio', { name: 'Dark' }),
    toggle = page.getByRole('switch', { name: 'Reduce transparency' })
  await expect(system).toHaveAttribute('aria-checked', 'true')
  await state(system, 'ordinary-selected-unfocused', true, false)
  await checkAndCapture(page, ordinary.errors, 'ordinary-selected-unfocused')
  await tabTo(page, system)
  await state(system, 'ordinary-selected-focused', true, true)
  await checkAndCapture(page, ordinary.errors, 'ordinary-selected-focused')
  await page.keyboard.press('ArrowLeft')
  await expect(dark).toBeFocused()
  await state(system, 'ordinary-retains-selection-after-arrow', true, false)
  await state(dark, 'ordinary-focused-unselected', false, true)
  await page.keyboard.press('Space')
  await expect(dark).toHaveAttribute('aria-checked', 'true')
  await state(dark, 'ordinary-selected-with-space', true, true)
  await page.keyboard.press('Tab')
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await state(toggle, 'switch-unchecked-focused', false, true)
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await state(toggle, 'switch-checked-focused', true, true)
  await checkAndCapture(page, ordinary.errors, 'switch-checked-focused')
  await page.keyboard.press('Tab')
  await expect(toggle).not.toBeFocused()
  await state(toggle, 'switch-checked-unfocused', true, false)
  await checkAndCapture(page, ordinary.errors, 'switch-checked-unfocused')
  await ordinary.page.context().close()
  const visual = await open(
    sizes.compact,
    'dark',
    seeds.moss,
    story('visual-selection', 'dark'),
    false,
    { forcedColors: 'active' },
  )
  const p = visual.page,
    split = p.getByRole('radio', { name: 'Split' }),
    outline = p.getByRole('radio', { name: 'Outline' })
  await expect(split).toHaveAttribute('aria-checked', 'true')
  await state(split, 'visual-selected-unfocused', true, false)
  await checkAndCapture(p, visual.errors, 'visual-selected-unfocused')
  await tabTo(p, split)
  await state(split, 'visual-selected-focused', true, true)
  await checkAndCapture(p, visual.errors, 'visual-selected-focused')
  await p.keyboard.press('ArrowLeft')
  await expect(outline).toBeFocused()
  await state(split, 'visual-retains-selection-after-arrow', true, false)
  await state(outline, 'visual-focused-unselected', false, true)
  await p.keyboard.press('Space')
  await expect(outline).toHaveAttribute('aria-checked', 'true')
  await state(outline, 'visual-selected-with-space', true, true)
  await expect(outline.locator('[aria-hidden=true]').last()).toHaveCSS('visibility', 'visible')
  await visual.page.context().close()
}

try {
  for (const mode of modes)
    for (const [seedName, seed] of Object.entries(seeds))
      for (const [size, viewport] of Object.entries(sizes)) {
        const slug = `${size}-${mode}-${seedName}`
        const { page, errors } = await open(viewport, mode, seed, story('overview', mode))
        await expect(page.getByRole('heading', { name: 'Shared controls' })).toBeVisible()
        await checkAndCapture(page, errors, `story-${slug}`)
        const { violations } = await new AxeBuilder({ page })
          .include('#storybook-root')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        results.push({
          name: `axe-${slug}`,
          violations: violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map((node) => node.target),
          })),
        })
        await page.context().close()
        if (!focusOnly) {
          const consumer = await open(viewport, mode, seed, `${coreBase}/settings`, true)
          await expect(consumer.page.getByRole('button', { name: 'Choose image' })).toBeEnabled()
          await checkAndCapture(consumer.page, consumer.errors, `settings-${slug}`)
          await consumer.page.context().close()
        }
      }
  await writeFile(
    path.join(output, 'browser-results.json'),
    JSON.stringify({ chromium: browser.version(), results }, null, 2) + '\n',
  )
  if (focusOnly) {
    await forcedColorsReview()
  } else {
    const visual = await open(sizes.desktop, 'dark', seeds.moss, story('visual-selection', 'dark'))
    const choice = visual.page.getByRole('radio', { name: 'Split' })
    await expect(choice).toHaveAttribute('aria-checked', 'true')
    await choice.focus()
    await visual.page.keyboard.press('ArrowLeft')
    await expect(visual.page.getByRole('radio', { name: 'Outline' })).toBeFocused()
    await visual.page.keyboard.press('Space')
    await expect(visual.page.getByRole('radio', { name: 'Outline' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await checkAndCapture(visual.page, visual.errors, 'story-visual-selection-focus')
    await visual.page.context().close()
    const menus = await open(sizes.compact, 'dark', seeds.moss, story('object-menus', 'dark'))
    const trigger = menus.page.getByRole('button', { name: 'Object actions' })
    await trigger.focus()
    await menus.page.keyboard.press('Enter')
    await expect(menus.page.getByRole('menu')).toBeVisible()
    await checkAndCapture(menus.page, menus.errors, 'story-object-menu-compact')
    await menus.page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await menus.page.context().close()
    const popup = await open(sizes.compact, 'light', seeds.moss, story('popups', 'light'))
    const remove = popup.page.getByRole('button', { name: 'Confirm removal' })
    await remove.click()
    await expect(popup.page.getByRole('alertdialog')).toBeVisible()
    await expect(popup.page.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await checkAndCapture(popup.page, popup.errors, 'story-destructive-dialog-compact')
    await popup.page.keyboard.press('Escape')
    await expect(remove).toBeFocused()
    await popup.page.context().close()
    const reflow = await open(
      { width: 320, height: 844 },
      'dark',
      seeds.moss,
      story('overview', 'dark'),
    )
    await reflow.page.evaluate(() => (globalThis.document.documentElement.style.fontSize = '200%'))
    await checkAndCapture(reflow.page, reflow.errors, 'story-320-200-percent')
    await reflow.page.context().close()
    const high = await open(
      sizes.compact,
      'dark',
      seeds.moss,
      story('visual-selection', 'dark'),
      false,
      { forcedColors: 'active' },
    )
    await high.page.getByRole('radio', { name: 'Split' }).focus()
    await checkAndCapture(high.page, high.errors, 'story-forced-colors')
    await high.page.context().close()
    const contrast = await open(
      sizes.desktop,
      'dark',
      seeds.moss,
      story('overview', 'dark'),
      false,
      {
        forcedColors: 'active',
      },
    )
    await contrast.page.getByRole('switch', { name: 'Reduce transparency' }).click()
    await expect(
      contrast.page.getByRole('switch', { name: 'Reduce transparency' }),
    ).toHaveAttribute('aria-checked', 'true')
    await checkAndCapture(contrast.page, contrast.errors, 'story-forced-colors-controls')
    await contrast.page.context().close()
    // Optional: old independent app bundle built from the pinned main archive, hosted
    // by the current Core with synthetic app API responses. Never install into a host.
    const legacy = process.env.DS3_LEGACY_CONTAINER_DIST
    if (legacy) {
      const context = await browser.newContext({
        viewport: sizes.desktop,
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route(
        (url) => url.pathname.startsWith('/api/'),
        (route) => route.fulfill({ status: 404, body: '{}' }),
      )
      await mockBackend(page)
      await page.route('**/app-assets/containers/0.2.0/**', async (route) => {
        const relative = new URL(route.request().url()).pathname.split('/frontend/')[1]
        if (!relative || relative.includes('..')) return route.abort()
        const body = await readFile(path.join(legacy, relative))
        return route.fulfill({
          body,
          contentType: relative.endsWith('.css') ? 'text/css' : 'text/javascript',
        })
      })
      await page.addInitScript(() => {
        globalThis.localStorage.setItem('usecloudos-theme-mode', 'dark')
        globalThis.localStorage.setItem('usecloudos-theme-seed', '#a7c957')
      })
      await page.goto(coreBase + '/apps/containers')
      await expect(page.getByText('example-container', { exact: true })).toBeVisible()
      const inherited = await page.locator('usecloud-containers-v0-2-0').evaluate((element) => ({
        shell: globalThis
          .getComputedStyle(globalThis.document.documentElement)
          .getPropertyValue('--uc-primary'),
        app: globalThis.getComputedStyle(element).getPropertyValue('--uc-primary'),
      }))
      expect(inherited.app).toBe(inherited.shell)
      await page.evaluate(() => globalThis.document.fonts.ready)
      await checkAndCapture(page, errors, 'legacy-containers-on-current-core')
      await context.close()
    }
  }
  await writeFile(
    path.join(output, 'browser-results.json'),
    JSON.stringify({ chromium: browser.version(), results }, null, 2) + '\n',
  )
  console.log(
    focusOnly
      ? 'Eight Storybook axe checks and targeted forced-colors keyboard review complete.'
      : 'Captured browser matrix, real consumer, keyboard menu/dialog and visual selection, text reflow and forced colours.',
  )
  const failures = results.filter((result) => result.violations?.length)
  if (failures.length) throw new Error(JSON.stringify(failures))
} finally {
  await browser.close()
}
