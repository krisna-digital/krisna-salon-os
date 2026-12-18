import { describe, it, expect, beforeAll } from 'vitest'
import { createDb, type TestDb } from './helpers/db'
import { makeSalon, fails, type Salon } from './helpers/fixtures'
import { DEFAULT_PUBLIC_SETTINGS, DEFAULT_STEPS, MAX_GALLERY_IMAGES, mailtoHref, normalizePublicSettings, safeHttpUrl } from '../src/lib/publicPage'

describe('public settings normalizer', () => {
  it('fills defaults for empty or malformed stored settings', () => {
    expect(normalizePublicSettings(null)).toEqual(DEFAULT_PUBLIC_SETTINGS)
    expect(normalizePublicSettings([])).toEqual(DEFAULT_PUBLIC_SETTINGS)
    expect(normalizePublicSettings('broken')).toEqual(DEFAULT_PUBLIC_SETTINGS)
  })

  it('keeps valid values, bounds lists, and falls back on wrong types', () => {
    const s = normalizePublicSettings({
      hero_title: '  Glow Session  ',
      show_hours: 'no',
      hero_show_whatsapp: false,
      steps: [{ title: 'Pilih', desc: 'Satu' }],
      gallery_paths: ['a', 'a', '', 5, 'b', 'c', 'd', 'e', 'f', 'g'],
      hero_image_path: '  ',
    })
    expect(s.hero_title).toBe('Glow Session')
    expect(s.show_hours).toBe(true)
    expect(s.hero_show_whatsapp).toBe(false)
    expect(s.hero_image_path).toBeNull()
    expect(s.steps[0]).toEqual({ title: 'Pilih', desc: 'Satu' })
    expect(s.steps[1]).toEqual(DEFAULT_STEPS[1])
    expect(s.steps).toHaveLength(3)
    expect(s.gallery_paths).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(s.gallery_paths).toHaveLength(MAX_GALLERY_IMAGES)
  })

  it('only builds safe http(s) and mailto links', () => {
    expect(safeHttpUrl('instagram.com/namasalon')).toBe('https://instagram.com/namasalon')
    expect(safeHttpUrl('https://maps.google.com/?q=salon')).toBe('https://maps.google.com/?q=salon')
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull()
    expect(safeHttpUrl('data:text/html,hi')).toBeNull()
    expect(safeHttpUrl('')).toBeNull()
    expect(mailtoHref('halo@salon.com')).toBe('mailto:halo@salon.com')
    expect(mailtoHref('bukan-email')).toBeNull()
  })
})

describe('public page customization (DB)', () => {
  let t: TestDb; let S: Salon

  beforeAll(async () => {
    t = await createDb()
    S = await makeSalon(t, 'publik', 1)
  }, 120000)

  const publicSalon = () => t.asUser(null, async () => {
    const [row] = await t.q<{ r: Record<string, unknown> }>(`select public.get_public_salon('publik') r`)
    return row.r
  })

  it('returns empty default settings for anonymous visitors', async () => {
    const pub = await publicSalon()
    expect(pub.public_settings).toEqual({})
  })

  it('lets the owner save public customization and exposes it through the public RPC', async () => {
    const settings = { hero_title: 'Glow Session', announcement: 'Promo akhir pekan', gallery_paths: ['x/1.webp'], show_gallery: true }
    const rows = await t.asUser(S.owner, () => t.q<{ id: string }>(
      `update salons set public_settings = $1::jsonb, timezone = 'Asia/Jakarta' where id = $2 returning id`,
      [JSON.stringify(settings), S.id]))
    expect(rows).toHaveLength(1)
    const pub = await publicSalon()
    expect(pub.public_settings).toMatchObject(settings)
    expect(pub.timezone).toBe('Asia/Jakarta')
  })

  it('does not let non-owner staff change public_settings or timezone', async () => {
    const rows = await t.asUser(S.admin, () => t.q<{ id: string }>(
      `update salons set public_settings = '{"hero_title":"Hacked"}'::jsonb, timezone = 'Asia/Jayapura' where id = $1 returning id`,
      [S.id]))
    expect(rows).toHaveLength(0)
    const [stored] = await t.q<{ public_settings: Record<string, unknown>; timezone: string }>(
      `select public_settings, timezone from salons where id = $1`, [S.id])
    expect(stored.public_settings.hero_title).toBe('Glow Session')
    expect(stored.timezone).toBe('Asia/Jakarta')
  })

  it('rejects a non-object public_settings value', async () => {
    await fails(t.q(`update salons set public_settings = '[]'::jsonb where id = $1`, [S.id]), /check constraint/)
  })
})
