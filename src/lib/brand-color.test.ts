import { describe, expect, it } from 'vitest'
import {
  BRAND_COLOR_PRESETS,
  brandThemeCss,
  contrastOnWhite,
  DEFAULT_BRAND_COLOR,
  normalizeBrandColor,
} from './brand-color'

function token(css: string, name: string): string {
  const m = new RegExp(`${name}:(#[0-9a-f]{6});`).exec(css)
  if (!m) throw new Error(`${name} missing`)
  return m[1]
}

function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('normalizeBrandColor', () => {
  it('accepts 6- and 3-digit hex, with or without #, any case', () => {
    expect(normalizeBrandColor('#4F46E5')).toBe('#4f46e5')
    expect(normalizeBrandColor(' 4f46e5 ')).toBe('#4f46e5')
    expect(normalizeBrandColor('#abc')).toBe('#aabbcc')
    expect(normalizeBrandColor('ABC')).toBe('#aabbcc')
  })

  it('refuses everything else', () => {
    for (const bad of ['', '#12345', '#1234567', 'red', 'rgb(0,0,0)', '#ggg000', null, 7, '#fff;}body{']) {
      expect(normalizeBrandColor(bad)).toBeNull()
    }
  })
})

describe('brandThemeCss', () => {
  it('scopes one rule to the user panel and sets every accent token', () => {
    const css = brandThemeCss('#16a34a')
    expect(css.startsWith('html:root[data-surface="app"]{')).toBe(true)
    expect(css.endsWith('}')).toBe(true)
    for (const name of [
      '--primary',
      '--primary-foreground',
      '--primary-hover',
      '--primary-soft',
      '--primary-soft-2',
      '--primary-soft-foreground',
      '--ring',
      '--chart-1',
      '--chart-5',
      '--sidebar-primary',
      '--sidebar-primary-foreground',
      '--sidebar-ring',
    ]) {
      expect(token(css, name)).toMatch(/^#[0-9a-f]{6}$/)
    }
    expect(token(css, '--primary')).toBe('#16a34a')
  })

  it('puts white text on dark colours and dark text on light ones', () => {
    expect(token(brandThemeCss(DEFAULT_BRAND_COLOR), '--primary-foreground')).toBe('#ffffff')
    expect(token(brandThemeCss('#facc15'), '--primary-foreground')).toBe('#18181b')
  })

  it('keeps soft-badge text readable (≥ 4.5:1) for every preset and edge colours', () => {
    for (const hex of [...BRAND_COLOR_PRESETS, '#ffffff', '#000000', '#ffff00', '#00ffff']) {
      const css = brandThemeCss(hex)
      expect(contrast(token(css, '--primary-soft-foreground'), token(css, '--primary-soft'))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('is self-contained, so the boot script can embed its source', () => {
    // Same as the boot script does: run the function's own source text.
    const fn = new Function(`return (${brandThemeCss.toString()})`)() as (h: string) => string
    expect(fn('#dc2626')).toBe(brandThemeCss('#dc2626'))
  })
})

describe('contrastOnWhite', () => {
  it('is high for the default and low for pale colours', () => {
    expect(contrastOnWhite(DEFAULT_BRAND_COLOR)).toBeGreaterThan(4.5)
    expect(contrastOnWhite('#fde68a')).toBeLessThan(3)
  })
})
