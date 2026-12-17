/**
 * Workspace theme colour (accounts.brand_color, migration 0028).
 *
 * A workspace admin picks one colour in Settings → Logo & theme; a
 * platform admin approves it together with the logo (/admin/logos). It
 * replaces the product's indigo everywhere in the user panel for every
 * member of that workspace: buttons, links, focus rings, the active
 * sidebar item, soft badges and charts. Surfaces stay white and the
 * greys stay as they are; only the accent tokens change.
 *
 * brandThemeCss() turns the colour into those tokens. It is written to
 * be self-contained (no imports, no outside helpers, ES5 syntax) because
 * the boot script in src/app/layout.tsx embeds its source, so a saved
 * colour is on screen before the first paint instead of flashing indigo.
 */

/** The product default (globals.css, :root[data-surface="app"] --primary). */
export const DEFAULT_BRAND_COLOR = '#4f46e5'

/** localStorage key the boot script reads (the last colour this browser saw). */
export const BRAND_COLOR_STORAGE_KEY = 'wacrm.brand'

/** id of the <style> the boot script inserts; removed once the account has loaded. */
export const BRAND_BOOT_STYLE_ID = 'brand-theme-boot'

/** The stored form: `#rrggbb`, lower case. */
export const BRAND_COLOR_RE = /^#[0-9a-f]{6}$/

/** Ready-made choices shown next to the picker. */
export const BRAND_COLOR_PRESETS = [
  '#4f46e5', // indigo (default)
  '#7c3aed', // violet
  '#2563eb', // blue
  '#0891b2', // cyan
  '#0d9488', // teal
  '#16a34a', // green
  '#ca8a04', // amber
  '#ea580c', // orange
  '#dc2626', // red
  '#db2777', // pink
  '#475569', // slate
  '#18181b', // black
] as const

/**
 * `#ABC`, `abc`, ` #AABBCC ` → `#aabbcc`; anything else → null.
 */
export function normalizeBrandColor(input: unknown): string | null {
  if (typeof input !== 'string') return null
  let v = input.trim().toLowerCase()
  if (!v) return null
  if (v[0] !== '#') v = `#${v}`
  if (/^#[0-9a-f]{3}$/.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`
  return BRAND_COLOR_RE.test(v) ? v : null
}

/** WCAG contrast ratio of a `#rrggbb` colour against white (1–21). */
export function contrastOnWhite(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const lin = c.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
  const l = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  return 1.05 / (l + 0.05)
}

/**
 * The accent tokens for a `#rrggbb` colour, as one CSS rule for the
 * user panel. `html:root[data-surface="app"]` (0,2,1) outranks the
 * default `:root[data-surface="app"]` block in globals.css wherever the
 * <style> lands in the document.
 *
 *   --primary                  the colour itself
 *   --primary-foreground       white or near-black, whichever reads better on it
 *   --primary-hover            a little darker (lighter for near-black)
 *   --primary-soft / -soft-2   pale tints for badges and selected rows
 *   --primary-soft-foreground  a dark shade with ≥ 4.5:1 on the soft tint
 *   --chart-1…5                the colour fading towards white
 *
 * The caller validates the colour (BRAND_COLOR_RE) first.
 */
export function brandThemeCss(hex: string): string {
  function rgb(h: string): number[] {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  }
  function toHex(c: number[]): string {
    let s = '#'
    for (let i = 0; i < 3; i++) {
      const v = Math.max(0, Math.min(255, Math.round(c[i]))).toString(16)
      s += v.length < 2 ? '0' + v : v
    }
    return s
  }
  function mix(c: number[], w: number[], t: number): number[] {
    return [c[0] + (w[0] - c[0]) * t, c[1] + (w[1] - c[1]) * t, c[2] + (w[2] - c[2]) * t]
  }
  function lum(c: number[]): number {
    const a: number[] = []
    for (let i = 0; i < 3; i++) {
      const v = c[i] / 255
      a[i] = v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
  }
  function contrast(x: number[], y: number[]): number {
    const l1 = lum(x)
    const l2 = lum(y)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }

  const c = rgb(hex)
  const white = [255, 255, 255]
  const black = [0, 0, 0]
  const ink = [24, 24, 27]
  const fg = contrast(c, white) >= contrast(c, ink) ? '#ffffff' : '#18181b'
  const hover = lum(c) < 0.03 ? mix(c, white, 0.18) : mix(c, black, 0.14)
  const soft = mix(c, white, 0.9)
  const soft2 = mix(c, white, 0.8)
  let softFg = mix(c, black, 0.35)
  for (let n = 0; n < 12 && contrast(softFg, soft) < 4.5; n++) softFg = mix(softFg, black, 0.2)

  const vars: [string, string][] = [
    ['--primary', hex],
    ['--primary-foreground', fg],
    ['--primary-hover', toHex(hover)],
    ['--primary-soft', toHex(soft)],
    ['--primary-soft-2', toHex(soft2)],
    ['--primary-soft-foreground', toHex(softFg)],
    ['--ring', hex],
    ['--chart-1', hex],
    ['--chart-2', toHex(mix(c, white, 0.3))],
    ['--chart-3', toHex(mix(c, white, 0.5))],
    ['--chart-4', toHex(mix(c, white, 0.68))],
    ['--chart-5', toHex(mix(c, white, 0.82))],
    ['--sidebar-primary', hex],
    ['--sidebar-primary-foreground', fg],
    ['--sidebar-ring', hex],
  ]
  let css = 'html:root[data-surface="app"]{'
  for (let k = 0; k < vars.length; k++) css += vars[k][0] + ':' + vars[k][1] + ';'
  return css + '}'
}

/**
 * Paths where the workspace colour is applied on first paint. Sign-in,
 * invite and public form pages aren't a workspace's own screens, so they
 * keep the product colour even when this browser has a saved one.
 */
export const BRAND_EXCLUDED_PREFIXES = ['/login', '/signup', '/forgot-password', '/reset-password', '/join', '/f'] as const
