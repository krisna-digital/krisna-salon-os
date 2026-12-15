import { describe, it, expect, beforeAll } from 'vitest'
import { createDb, type TestDb } from './helpers/db'
import { makeSalon, type Salon } from './helpers/fixtures'

let t: TestDb; let active: Salon; let inactive: Salon

beforeAll(async () => {
  t = await createDb()
  active = await makeSalon(t, 'direktori-aktif', 1)
  inactive = await makeSalon(t, 'direktori-nonaktif', 1)
  await t.q(`update salons set tagline = 'Perawatan wajah', address = 'Jl. Mawar 1' where id = $1`, [active.id])
  await t.q(`update salons set is_active = false where id = $1`, [inactive.id])
}, 120000)

const listPublic = () => t.asUser(null, async () => {
  const [row] = await t.q<{ d: unknown }>(`select public.list_public_salons() as d`)
  return row.d as Record<string, unknown>[]
})

describe('public salon directory', () => {
  it('lets anonymous visitors list salons without knowing the slug', async () => {
    const rows = await listPublic()
    expect(rows.map((r) => r.slug)).toEqual(['direktori-aktif'])
  })

  it('hides inactive salons', async () => {
    const rows = await listPublic()
    expect(rows.some((r) => r.slug === 'direktori-nonaktif')).toBe(false)
  })

  it('exposes only the public card fields', async () => {
    const [row] = await listPublic()
    expect(Object.keys(row).sort()).toEqual(['address', 'brand_color', 'cover_path', 'logo_path', 'name', 'slug', 'tagline'])
    expect(row.tagline).toBe('Perawatan wajah')
    expect(row.address).toBe('Jl. Mawar 1')
  })
})
