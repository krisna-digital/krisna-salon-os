export interface PublicStep { title: string; desc: string }

/** Owner-editable content for the public salon page. Stored in `salons.public_settings` (jsonb). */
export interface PublicSettings {
  brand_label: string
  announcement: string
  announcement_url: string
  show_theme_toggle: boolean
  show_login: boolean
  show_header_cta: boolean
  hero_eyebrow: string
  hero_title: string
  hero_subtitle: string
  hero_image_path: string | null
  hero_image_caption: string
  hero_cta_label: string
  hero_show_whatsapp: boolean
  show_steps: boolean
  steps: PublicStep[]
  show_services: boolean
  services_eyebrow: string
  services_title: string
  team_eyebrow: string
  team_title: string
  show_gallery: boolean
  gallery_eyebrow: string
  gallery_title: string
  gallery_paths: string[]
  show_hours: boolean
  hours_eyebrow: string
  hours_title: string
  hours_note: string
  maps_url: string
  show_cta: boolean
  cta_eyebrow: string
  cta_title: string
  cta_text: string
  cta_button_label: string
  show_sticky_cta: boolean
  footer_text: string
  email: string
  instagram: string
  tiktok: string
  facebook: string
  booking_title: string
  booking_desc: string
}

export const DEFAULT_STEPS: PublicStep[] = [
  { title: 'Pilih layanan', desc: 'Pilih hingga 3 layanan sekaligus.' },
  { title: 'Pilih jadwal', desc: 'Slot tersedia diperiksa langsung.' },
  { title: 'Konfirmasi', desc: 'Salon menghubungi Anda untuk konfirmasi.' },
]

export const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  brand_label: '',
  announcement: '',
  announcement_url: '',
  show_theme_toggle: true,
  show_login: true,
  show_header_cta: true,
  hero_eyebrow: '',
  hero_title: '',
  hero_subtitle: '',
  hero_image_path: null,
  hero_image_caption: '',
  hero_cta_label: '',
  hero_show_whatsapp: true,
  show_steps: true,
  steps: DEFAULT_STEPS,
  show_services: true,
  services_eyebrow: '',
  services_title: '',
  team_eyebrow: '',
  team_title: '',
  show_gallery: true,
  gallery_eyebrow: '',
  gallery_title: '',
  gallery_paths: [],
  show_hours: true,
  hours_eyebrow: '',
  hours_title: '',
  hours_note: '',
  maps_url: '',
  show_cta: true,
  cta_eyebrow: '',
  cta_title: '',
  cta_text: '',
  cta_button_label: '',
  show_sticky_cta: true,
  footer_text: '',
  email: '',
  instagram: '',
  tiktok: '',
  facebook: '',
  booking_title: '',
  booking_desc: '',
}

export const MAX_GALLERY_IMAGES = 6

const S = (v: unknown, fallback = '', max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : fallback)
const B = (v: unknown, fallback = true) => (typeof v === 'boolean' ? v : fallback)
const P = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 300) : null)

/** Safely coerce whatever is stored in `salons.public_settings` into a complete, bounded settings object. */
export function normalizePublicSettings(raw: unknown): PublicSettings {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const rawSteps = Array.isArray(o.steps) ? o.steps : []
  const steps = DEFAULT_STEPS.map((base, i) => {
    const r = rawSteps[i] && typeof rawSteps[i] === 'object' ? (rawSteps[i] as Record<string, unknown>) : {}
    return {
      title: S(r.title, base.title, 80) || base.title,
      desc: S(r.desc, base.desc, 240) || base.desc,
    }
  })
  const gallery = Array.isArray(o.gallery_paths)
    ? [...new Set(o.gallery_paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).map((p) => p.trim()))]
      .slice(0, MAX_GALLERY_IMAGES)
    : []
  return {
    brand_label: S(o.brand_label, '', 60),
    announcement: S(o.announcement, '', 160),
    announcement_url: S(o.announcement_url, '', 300),
    show_theme_toggle: B(o.show_theme_toggle, true),
    show_login: B(o.show_login, true),
    show_header_cta: B(o.show_header_cta, true),
    hero_eyebrow: S(o.hero_eyebrow, '', 80),
    hero_title: S(o.hero_title, '', 120),
    hero_subtitle: S(o.hero_subtitle, '', 500),
    hero_image_path: P(o.hero_image_path),
    hero_image_caption: S(o.hero_image_caption, '', 120),
    hero_cta_label: S(o.hero_cta_label, '', 60),
    hero_show_whatsapp: B(o.hero_show_whatsapp, true),
    show_steps: B(o.show_steps, true),
    steps,
    show_services: B(o.show_services, true),
    services_eyebrow: S(o.services_eyebrow, '', 80),
    services_title: S(o.services_title, '', 120),
    team_eyebrow: S(o.team_eyebrow, '', 80),
    team_title: S(o.team_title, '', 120),
    show_gallery: B(o.show_gallery, true),
    gallery_eyebrow: S(o.gallery_eyebrow, '', 80),
    gallery_title: S(o.gallery_title, '', 120),
    gallery_paths: gallery,
    show_hours: B(o.show_hours, true),
    hours_eyebrow: S(o.hours_eyebrow, '', 80),
    hours_title: S(o.hours_title, '', 120),
    hours_note: S(o.hours_note, '', 500),
    maps_url: S(o.maps_url, '', 300),
    show_cta: B(o.show_cta, true),
    cta_eyebrow: S(o.cta_eyebrow, '', 80),
    cta_title: S(o.cta_title, '', 120),
    cta_text: S(o.cta_text, '', 500),
    cta_button_label: S(o.cta_button_label, '', 60),
    show_sticky_cta: B(o.show_sticky_cta, true),
    footer_text: S(o.footer_text, '', 500),
    email: S(o.email, '', 160),
    instagram: S(o.instagram, '', 300),
    tiktok: S(o.tiktok, '', 300),
    facebook: S(o.facebook, '', 300),
    booking_title: S(o.booking_title, '', 120),
    booking_desc: S(o.booking_desc, '', 500),
  }
}

/** Only http(s) links are rendered. Bare domains like "instagram.com/salon" are upgraded to https. */
export function safeHttpUrl(value?: string | null): string | null {
  const raw = value?.trim()
  if (!raw) return null
  try {
    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`
    const url = new URL(candidate)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

export function mailtoHref(value?: string | null): string | null {
  const email = value?.trim()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return `mailto:${email}`
}

/** True for Google Maps links (full URLs and share links like maps.app.goo.gl). */
export function isGoogleMapsUrl(value?: string | null): boolean {
  const safe = safeHttpUrl(value)
  if (!safe) return false
  try {
    const u = new URL(safe)
    const host = u.hostname.toLowerCase()
    if (host === 'maps.app.goo.gl') return true
    if (host === 'goo.gl') return u.pathname.startsWith('/maps')
    if (host.startsWith('maps.google.')) return true
    return /(^|\.)google\.[a-z.]+$/.test(host) && u.pathname.startsWith('/maps')
  } catch { return false }
}

function mapsQueryFromUrl(url: URL): string | null {
  const at = url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  if (at) return `${at[1]},${at[2]}`
  for (const key of ['q', 'query', 'destination', 'center']) {
    const v = url.searchParams.get(key)?.trim()
    if (v) return v
  }
  const place = url.pathname.match(/\/maps\/place\/([^/]+)/)
  if (place) {
    try { return decodeURIComponent(place[1].replace(/\+/g, ' ')) } catch { return place[1].replace(/\+/g, ' ') }
  }
  return null
}

/** Keyless Google Maps embed URL derived from the owner's maps link, address, or salon name. */
export function mapsEmbedUrl(mapsUrl?: string | null, address?: string | null, name?: string | null): string | null {
  let query: string | null = null
  const direct = safeHttpUrl(mapsUrl)
  if (direct && isGoogleMapsUrl(direct)) {
    try { query = mapsQueryFromUrl(new URL(direct)) } catch { /* ignore */ }
  }
  const plainAddress = address?.trim()
  if (!query && plainAddress && !/^https?:\/\//i.test(plainAddress)) query = plainAddress
  if (!query && name?.trim()) query = name.trim()
  return query ? `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed` : null
}

/** Directions link: uses the explicit maps URL when present, otherwise searches by place/address. */
export function directionsUrl(mapsUrl?: string | null, fallbackQuery?: string | null): string | null {
  const direct = safeHttpUrl(mapsUrl)
  if (direct) return direct
  const q = fallbackQuery?.trim()
  return q ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}` : null
}
