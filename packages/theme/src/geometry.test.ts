import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { shape } from './index'

describe('shared semantic geometry', () => {
  it('keeps the nominal concentric radius scale and public legacy values', () => {
    expect(shape.window).toBe(28)
    expect(shape.windowInner).toBe(shape.window - shape.windowGap)
    expect(shape.panelInner).toBe(shape.panel - shape.panelGap)
    expect(shape.overlayInner).toBe(shape.overlay - shape.panelGap)
    expect(shape.shellInner).toBe(shape.shell - shape.panelGap)
    expect(shape.control).toBe(shape.medium)
    expect(shape.row).toBe(shape.small)
    expect(shape.full).toBe(999)
  })

  it('derives adjacent CSS radii from actual spacing rather than duplicating constants', () => {
    const css = readFileSync(resolve(process.cwd(), 'styles/tokens.css'), 'utf8')
    expect(css).toContain(
      '--shape-window-inner: max(0px, calc(var(--shape-window) - var(--shape-window-gap)))',
    )
    expect(css).toContain(
      '--shape-panel-inner: max(0px, calc(var(--shape-panel) - var(--shape-panel-gap)))',
    )
    expect(css).toContain('--radius-shape-control: var(--shape-control, var(--shape-medium))')
  })
})
