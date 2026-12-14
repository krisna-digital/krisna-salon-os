import type { CSSProperties } from 'react'
function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
export function brandVars(color?: string | null): CSSProperties {
  const c = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#0f766e'
  const fg = lum(c) > 0.45 ? '#111418' : '#ffffff'
  return { '--brand': c, '--brand-fg': fg, '--brand-soft': `color-mix(in srgb, ${c} 12%, var(--surface))` } as CSSProperties
}
