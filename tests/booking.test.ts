import { describe, it, expect, beforeAll } from 'vitest'
import { createDb, type TestDb } from './helpers/db'
import { makeSalon, fails, futureDay, at, type Salon } from './helpers/fixtures'

let t: TestDb; let S: Salon; let day: string
const items = (...ids: (string | { service_id: string; duration_min?: number })[]) =>
  JSON.stringify(ids.map((i) => (typeof i === 'string' ? { service_id: i } : i)))
const book = (cust: number, hhmm: string, svc: string, extra: { override?: unknown; d?: string } = {}) =>
  t.q<{ id: string }>(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb,$6::jsonb) id`,
    [S.id, S.branch, S.customers[cust].id, at(extra.d ?? day, hhmm), items(svc), extra.override ? JSON.stringify(extra.override) : null])
const asOwner = <T,>(fn: () => Promise<T>) => t.asUser(S.owner, fn)

beforeAll(async () => {
  t = await createDb()
  S = await makeSalon(t, 'booking', 5)
  day = await futureDay(t, 5)
}, 120000)

describe('booking & capacity', () => {
  it('10. books 1, 2 and 3 services; rejects 0 and 4', async () => {
    const d = await futureDay(t, 6)
    await asOwner(async () => {
      for (const [n, h] of [[1, '09:00'], [2, '11:00'], [3, '14:00']] as const) {
        const list = [S.svc.s30, S.svc.s30, S.svc.s30].slice(0, n)
        const [{ id }] = await t.q<{ id: string }>(`select public.staff_create_booking($1,$2,$3,'walk_in',$4::timestamptz,$5::jsonb) id`,
          [S.id, S.branch, S.customers[n].id, at(d, h), items(...list)])
        const [r] = await t.q<{ c: number; status: string }>(`select (select count(*) from appointment_items where appointment_id=$1)::int c, status from appointments where id=$1`, [id])
        expect(r.c).toBe(n); expect(r.status).toBe('confirmed')
      }
      await fails(t.q(`select public.staff_create_booking($1,$2,$3,'walk_in',$4::timestamptz,'[]'::jsonb)`, [S.id, S.branch, S.customers[0].id, at(d, '16:00')]), /INVALID_ITEMS/)
      await fails(t.q(`select public.staff_create_booking($1,$2,$3,'walk_in',$4::timestamptz,$5::jsonb)`,
        [S.id, S.branch, S.customers[0].id, at(d, '16:00'), items(S.svc.s30, S.svc.s30, S.svc.s30, S.svc.s30)]), /INVALID_ITEMS/)
    })
  })

  it('4+5. three occupied beds make the slot full; the same bed is never double-booked', async () => {
    const d = await futureDay(t, 7)
    await asOwner(async () => {
      for (let i = 0; i < 3; i++) await book(i, '10:00', S.svc.s60, { d })
      const used = await t.q<{ resource_id: string }>(`select distinct resource_id from resource_bookings where resource_id is not null and lower(during)=$1::timestamptz`, [at(d, '10:00')])
      expect(used).toHaveLength(3)
      const err = await fails(book(3, '10:00', S.svc.s60, { d }), /SLOT_FULL/)
      expect(err.detail).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    })
    // DB-level guarantee: even a raw insert cannot overlap an existing bed allocation
    const [rb] = await t.q<{ resource_id: string; branch_id: string; salon_id: string; appointment_item_id: string }>(
      `select resource_id, branch_id, salon_id, appointment_item_id from resource_bookings where resource_id is not null and lower(during)=$1::timestamptz limit 1`, [at(d, '10:00')])
    await fails(t.q(`insert into resource_bookings (salon_id,branch_id,resource_id,during,appointment_item_id) values ($1,$2,$3,tstzrange($4::timestamptz,$5::timestamptz),$6)`,
      [rb.salon_id, rb.branch_id, rb.resource_id, at(d, '10:30'), at(d, '11:30'), rb.appointment_item_id]), /no_resource_overlap/)
  })

  it('real next-available estimate uses the earliest finishing booking, not a fixed offset', async () => {
    const d = await futureDay(t, 8)
    await asOwner(async () => {
      await book(0, '10:00', S.svc.s60, { d })           // ends 11:00
      await book(1, '10:00', S.svc.s90, { d })           // ends 11:30
      await book(2, '10:00', S.svc.s90, { d })           // ends 11:30
      const err = await fails(book(3, '10:00', S.svc.s30, { d }), /SLOT_FULL/)
      expect(err.detail).toBe(`${d}T11:00`)
    })
    // Public estimate exposed to anonymous customers
    const res = await t.asUser(null, () => t.q<{ r: { available: boolean; next_available_at: string } }>(
      `select public.check_public_slot('booking',$1,$2::timestamptz,$3::uuid[]) r`, [S.branch, at(d, '10:00'), `{${S.svc.s30}}`]))
    expect(res[0].r.available).toBe(false)
    expect(new Date(res[0].r.next_available_at).toISOString()).toBe(new Date(at(d, '11:00')).toISOString())
  })

  it('does not book outside opening hours or Sunday (closed)', async () => {
    await asOwner(async () => {
      await fails(book(0, '07:00', S.svc.s60), /OUTSIDE_HOURS/)
      await fails(book(0, '19:30', S.svc.s60), /OUTSIDE_HOURS/)
      const [{ d }] = await t.q<{ d: string }>(`select to_char(x,'YYYY-MM-DD') d from (select (now() at time zone 'Asia/Makassar')::date + ((7 - extract(dow from now() at time zone 'Asia/Makassar')::int) % 7 + 7) as x) q`)
      await fails(book(0, '10:00', S.svc.s60, { d }), /OUTSIDE_HOURS/)
    })
  })

  it('checks therapist skill, availability and schedule', async () => {
    const d = await futureDay(t, 9)
    await asOwner(async () => {
      const [{ id: svcX }] = await t.q<{ id: string }>(`insert into services (salon_id,name,price,duration_min) values ($1,'Skill X',10000,30) returning id`, [S.id])
      await fails(t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`, [S.id, S.branch, S.customers[0].id, at(d, '10:00'), items(svcX)]), /STAFF_UNAVAILABLE.*NO_STAFF/)
      await t.q(`insert into employee_services (salon_id,employee_id,service_id) values ($1,$2,$3)`, [S.id, S.therapists[0].emp, svcX])
      await fails(t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`,
        [S.id, S.branch, S.customers[0].id, at(d, '10:00'), JSON.stringify([{ service_id: svcX, employee_id: S.therapists[1].emp }])]), /NOT_QUALIFIED/)
      await t.q(`insert into employee_schedule_exceptions (salon_id,employee_id,on_date,is_off,reason) values ($1,$2,$3,true,'cuti')`, [S.id, S.therapists[0].emp, d])
      await fails(t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`, [S.id, S.branch, S.customers[0].id, at(d, '10:00'), items(svcX)]), /STAFF_UNAVAILABLE/)
    })
  })

  it('9. confirmation stores the final duration separately from the estimate (10:00–12:00)', async () => {
    const d = await futureDay(t, 10)
    // customer requests via public RPC
    const cu = S.customers[0]
    const apptId = await t.asUser(cu.user, async () => {
      const [r] = await t.q<{ id: string }>(`select public.submit_public_booking('booking',$1,$2::timestamptz,$3::uuid[],'tolong 2 jam') id`, [S.branch, at(d, '10:00'), `{${S.svc.s60}}`])
      return r.id
    })
    let [a] = await t.q<{ status: string; ends_at: string }>(`select status, ends_at from appointments where id=$1`, [apptId])
    expect(a.status).toBe('pending')
    await asOwner(async () => {
      const [it] = await t.q<{ id: string }>(`select id from appointment_items where appointment_id=$1`, [apptId])
      await t.q(`select public.confirm_appointment($1,$2::jsonb)`, [apptId, JSON.stringify([{ item_id: it.id, duration_min: 120 }])])
    })
    ;[a] = await t.q(`select status, ends_at from appointments where id=$1`, [apptId])
    expect(a.status).toBe('confirmed')
    const [item] = await t.q<{ id: string; estimated_duration_min: number; final_duration_min: number; starts_at: string; ends_at: string; price: string }>(
      `select * from appointment_items where appointment_id=$1`, [apptId])
    expect(item.estimated_duration_min).toBe(60)
    expect(item.final_duration_min).toBe(120)
    expect(new Date(item.ends_at).getTime() - new Date(item.starts_at).getTime()).toBe(120 * 60000)
    const [rb] = await t.q<{ n: number }>(`select count(*)::int n from resource_bookings where appointment_item_id=$1 and resource_id is not null and during = tstzrange($2::timestamptz,$3::timestamptz)`, [item.id, at(d, '10:00'), at(d, '12:00')])
    expect(rb.n).toBe(1)
    // price snapshot survives later price changes
    await t.q(`update services set price = 999999 where id=$1`, [S.svc.s60])
    expect(Number((await t.q<{ price: string }>(`select price from appointment_items where id=$1`, [item.id]))[0].price)).toBe(100000)
  })

  it('customers can only pick available slots; full slots are flagged', async () => {
    const d = await futureDay(t, 11)
    await asOwner(async () => { for (let i = 0; i < 3; i++) await book(i, '13:00', S.svc.s60, { d }) })
    const [{ r }] = await t.asUser(null, () => t.q<{ r: { slots: { start: string; available: boolean; reason: string | null }[] } }>(
      `select public.get_public_slots('booking',$1,$2::date,$3::uuid[]) r`, [S.branch, d, `{${S.svc.s60}}`]))
    const find = (hhmm: string) => r.slots.find((s) => new Date(s.start).getTime() === new Date(at(d, hhmm)).getTime())!
    expect(find('13:00').available).toBe(false)
    expect(find('13:00').reason).toBe('FULL')
    expect(find('14:00').available).toBe(true)
    // submitting a full slot is rejected server-side too
    await fails(t.asUser(S.customers[0].user, () => t.q(`select public.submit_public_booking('booking',$1,$2::timestamptz,$3::uuid[])`, [S.branch, at(d, '13:00'), `{${S.svc.s60}}`])), /SLOT_FULL/)
  })

  it('concurrency guard: a second customer request for the last bed fails cleanly', async () => {
    const d = await futureDay(t, 12)
    await asOwner(async () => { await book(0, '16:00', S.svc.s60, { d }); await book(1, '16:00', S.svc.s60, { d }) })
    await t.asUser(S.customers[0].user, () => t.q(`select public.submit_public_booking('booking',$1,$2::timestamptz,$3::uuid[])`, [S.branch, at(d, '16:00'), `{${S.svc.s60}}`]))
    await fails(t.asUser(S.customers[1].user, () => t.q(`select public.submit_public_booking('booking',$1,$2::timestamptz,$3::uuid[])`, [S.branch, at(d, '16:00'), `{${S.svc.s60}}`])), /SLOT_FULL/)
  })
})

describe('capacity override', () => {
  let d: string
  beforeAll(async () => {
    d = await futureDay(t, 14)
    await asOwner(async () => { for (let i = 0; i < 3; i++) await book(i, '10:00', S.svc.s60, { d }) })
  })

  it('6. owner can approve an alternative facility without taking an occupied bed', async () => {
    await asOwner(async () => {
      const [{ id }] = await book(3, '10:00', S.svc.s60, { d, override: { kind: 'alternative_facility', reason: 'Pelanggan VIP tanpa antre' } })
      const [o] = await t.q<{ kind: string; alt_resource_id: string; approved_by: string; reason: string; duration_min: number }>(`select * from booking_overrides where appointment_id=$1`, [id])
      expect(o.kind).toBe('alternative_facility'); expect(o.alt_resource_id).toBe(S.alt); expect(o.approved_by).toBe(S.owner)
      expect(o.reason).toMatch(/VIP/); expect(o.duration_min).toBe(60)
      const beds = await t.q(`select 1 from resource_bookings where resource_id = any($1::uuid[]) and lower(during)=$2::timestamptz`, [S.beds, at(d, '10:00')])
      expect(beds).toHaveLength(3)   // still exactly 3 beds in use by 3 customers
    })
  })

  it('alternative facility itself cannot be double-booked', async () => {
    await asOwner(async () => {
      await fails(book(4, '10:30', S.svc.s30, { d, override: { kind: 'alternative_facility', reason: 'tambahan lagi' } }), /ALTERNATIVE_UNAVAILABLE/)
    })
  })

  it('7. owner can approve overbooking; therapists are still conflict-checked', async () => {
    await asOwner(async () => {
      const [{ id }] = await book(4, '10:00', S.svc.s60, { d, override: { kind: 'overbooking', reason: 'Pelanggan tambahan disetujui owner' } })
      const [o] = await t.q<{ kind: string; alt_resource_id: string | null }>(`select kind, alt_resource_id from booking_overrides where appointment_id=$1`, [id])
      expect(o.kind).toBe('overbooking'); expect(o.alt_resource_id).toBeNull()
      const [c] = await t.q<{ actual: number }>(`select count(distinct appointment_item_id)::int actual from resource_bookings where employee_id is not null and lower(during)=$1::timestamptz`, [at(d, '10:00')])
      expect(c.actual).toBe(5) // 5 customers, 5 distinct therapists, only 3 normal beds
      await fails(book(5, '10:00', S.svc.s60, { d, override: { kind: 'overbooking', reason: 'ke-6 tidak ada terapis' } }), /STAFF_UNAVAILABLE/)
    })
  })

  it('8. overrides are audit-logged with who/when/why', async () => {
    const logs = await t.q<{ actor_id: string; details: { kind: string; reason: string } }>(`select actor_id, details from audit_logs where salon_id=$1 and action='booking.capacity_override' order by created_at`, [S.id])
    expect(logs.length).toBeGreaterThanOrEqual(2)
    expect(logs.every((l) => l.actor_id === S.owner)).toBe(true)
    expect(logs.map((l) => l.details.kind)).toEqual(expect.arrayContaining(['alternative_facility', 'overbooking']))
    expect(logs.every((l) => l.details.reason.length >= 3)).toBe(true)
  })

  it('override needs a reason and the override permission', async () => {
    const d2 = await futureDay(t, 15)
    await asOwner(async () => { for (let i = 0; i < 3; i++) await book(i, '10:00', S.svc.s60, { d: d2 }) })
    await asOwner(async () => { await fails(book(3, '10:00', S.svc.s60, { d: d2, override: { kind: 'overbooking', reason: '' } }), /OVERRIDE_REASON_REQUIRED/) })
    await t.q(`update salon_members set permissions='{}' where salon_id=$1 and user_id=$2`, [S.id, S.admin])
    await t.asUser(S.admin, async () => {
      await fails(t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb,$6::jsonb)`,
        [S.id, S.branch, S.customers[3].id, at(d2, '10:00'), items(S.svc.s60), JSON.stringify({ kind: 'overbooking', reason: 'tanpa izin' })]), /FORBIDDEN/)
    })
    await asOwner(async () => { await fails(book(3, '10:00', S.svc.s60, { d: d2 }), /SLOT_FULL/) }) // without an override payload the owner is also blocked
  })
})
