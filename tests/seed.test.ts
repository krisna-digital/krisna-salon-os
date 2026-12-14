import { it, expect } from 'vitest'
import { createDb } from './helpers/db'
it('seed loads', async () => {
  const t = await createDb({ seed: true })
  const [r] = await t.q<{ a: number; s: number; t: number; rb: number; ov: number; m: number }>(
    `select (select count(*) from appointments)::int a, (select count(*) from treatment_sessions)::int s, (select count(*) from transactions)::int t,
            (select count(*) from resource_bookings)::int rb, (select count(*) from booking_overrides)::int ov, (select count(*) from inventory_movements)::int m`)
  expect(r).toEqual({ a: 4, s: 3, t: 2, rb: expect.any(Number), ov: 0, m: expect.any(Number) })
  console.log('SEED COUNTS', JSON.stringify(r))
}, 60000)
