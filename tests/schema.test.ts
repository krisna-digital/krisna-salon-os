import { describe, it, expect } from 'vitest'
import { createDb } from './helpers/db'

describe('schema', () => {
  it('applies all migrations on a clean database', async () => {
    const t = await createDb()
    const rows = await t.q<{ n: string }>(`select count(*)::text n from information_schema.tables where table_schema='public'`)
    expect(Number(rows[0].n)).toBeGreaterThan(50)
  }, 60000)
})
