import { describe, it, expect, beforeAll } from 'vitest'
import { createDb, type TestDb } from './helpers/db'
import { makeSalon, fails, futureDay, at, type Salon } from './helpers/fixtures'

let t: TestDb; let A: Salon; let B: Salon
beforeAll(async () => {
  t = await createDb()
  A = await makeSalon(t, 'alpha', 2)
  B = await makeSalon(t, 'bravo', 2)
  const day = await futureDay(t, 3)
  await t.q(`select set_config('request.jwt.claim.sub',$1,false)`, [B.owner])
  await t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`,
    [B.id, B.branch, B.customers[0].id, at(day, '10:00'), JSON.stringify([{ service_id: B.svc.s60 }])])
  await t.q(`select set_config('request.jwt.claim.sub','',false)`)
}, 120000)

describe('multi-tenant isolation (RLS)', () => {
  it('1. Salon A staff cannot see Salon B data', async () => {
    await t.asUser(A.owner, async () => {
      const salons = await t.q<{ id: string }>(`select id from salons`)
      expect(salons.map((s) => s.id)).toEqual([A.id])
      const custs = await t.q<{ salon_id: string }>(`select salon_id from customers`)
      expect(custs.length).toBe(6)
      expect(custs.every((c) => c.salon_id === A.id)).toBe(true)
      expect((await t.q(`select * from appointments`)).length).toBe(0)
      expect((await t.q(`select * from appointments where salon_id=$1`, [B.id])).length).toBe(0)
      await fails(t.q(`insert into customers (salon_id,full_name,phone) values ($1,'x','0811111111')`, [B.id]), /row-level security/)
      await fails(t.q(`select public.dashboard_summary($1)`, [B.id]), /FORBIDDEN/)
      await fails(t.q(`select public.pos_checkout($1,$2,null,null,'[]'::jsonb)`, [B.id, B.branch]), /FORBIDDEN/)
    })
    await t.asUser(B.owner, async () => {
      expect((await t.q(`select * from appointments`)).length).toBe(1)
    })
  })

  it('1b. cross-tenant references are rejected by composite foreign keys', async () => {
    await fails(t.q(`insert into appointments (salon_id,branch_id,customer_id,source,requested_start) values ($1,$2,$3,'dashboard',now())`,
      [A.id, A.branch, B.customers[0].id]), /foreign key/)
  })

  it('anonymous callers cannot read tables directly', async () => {
    await t.asUser(null, async () => {
      await fails(t.q(`select * from salons`), /permission denied/)
      await fails(t.q(`select * from customers`), /permission denied/)
      const [pub] = await t.q<{ r: { name: string; services: unknown[] } }>(`select public.get_public_salon('alpha') r`)
      expect(pub.r.name).toBe('Salon alpha')
      expect(pub.r.services).toHaveLength(4)
      expect(JSON.stringify(pub.r)).not.toMatch(/081200/) // no customer phones leak
    })
  })

  it('2. a customer can only see their own account data', async () => {
    const mine = A.customers[0]; const other = A.customers[1]
    const day = await futureDay(t, 4)
    await t.q(`select set_config('request.jwt.claim.sub',$1,false)`, [A.owner])
    await t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`, [A.id, A.branch, other.id, at(day, '11:00'), JSON.stringify([{ service_id: A.svc.s60 }])])
    await t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`, [A.id, A.branch, mine.id, at(day, '15:00'), JSON.stringify([{ service_id: A.svc.s60 }])])
    await t.q(`select set_config('request.jwt.claim.sub','',false)`)
    const [{ id: otherApptId }] = await t.q<{ id: string }>(`select id from appointments where customer_id=$1`, [other.id])
    await t.asUser(mine.user, async () => {
      await fails(t.q(`select public.cancel_my_appointment($1)`, [otherApptId]), /NOT_FOUND/)
      const c = await t.q<{ id: string }>(`select id from customers`)
      expect(c.map((x) => x.id)).toEqual([mine.id])
      const a = await t.q<{ customer_id: string }>(`select customer_id from appointments`)
      expect(a).toHaveLength(1)
      expect(a[0].customer_id).toBe(mine.id)
      expect(await t.q(`select * from customer_notes`)).toHaveLength(0)
      expect(await t.q(`select * from expenses`)).toHaveLength(0)
      expect(await t.q(`select * from commission_entries`)).toHaveLength(0)
      await fails(t.q(`update customers set phone_verified_at = now() where id=$1`, [mine.id]), /permission denied/)
      // RLS hides other customers' rows: UPDATE silently affects 0 rows
      await t.q(`update customers set full_name='hacked' where id=$1`, [other.id])
      await fails(t.q(`select public.cancel_my_appointment($1)`, ['00000000-0000-0000-0000-000000000000']), /NOT_FOUND/)
    })
    expect((await t.q<{ full_name: string }>(`select full_name from customers where id=$1`, [other.id]))[0].full_name).not.toBe('hacked')
  })

  it('3. therapists cannot touch finance without permission', async () => {
    const th = A.therapists[1].user
    await t.asUser(th, async () => {
      expect(await t.q(`select * from transactions`)).toHaveLength(0)
      expect(await t.q(`select * from expenses`)).toHaveLength(0)
      await fails(t.q(`insert into expenses (salon_id,description,amount) values ($1,'x',1000)`, [A.id]), /permission denied|row-level security/)
      await fails(t.q(`insert into commission_rules (salon_id,service_id,type,value) values ($1,$2,'percent',90)`, [A.id, A.svc.s60]), /row-level security/)
      await fails(t.q(`select public.pos_checkout($1,$2,null,null,$3::jsonb)`, [A.id, A.branch, JSON.stringify([{ type: 'service', service_id: A.svc.s60 }])]), /FORBIDDEN/)
      await fails(t.q(`select public.finance_report($1)`, [A.id]), /FORBIDDEN/)
      await fails(t.q(`select public.pay_commissions($1,$2)`, [A.id, A.therapists[1].emp]), /FORBIDDEN/)
      await fails(t.q(`select public.pos_refund($1,1000,'abc')`, ['00000000-0000-0000-0000-000000000000']), /NOT_FOUND|FORBIDDEN/)
    })
  })

  it('platform admin cannot read tenant customer data', async () => {
    const [{ id: padmin }] = await t.q<{ id: string }>(`insert into auth.users (email) values ('platform@test.krisna.local') returning id`)
    await t.q(`insert into platform_admins (user_id) values ($1)`, [padmin])
    await t.asUser(padmin, async () => {
      expect((await t.q(`select * from salons`)).length).toBe(2)
      expect(await t.q(`select * from customers`)).toHaveLength(0)
      expect(await t.q(`select * from appointments`)).toHaveLength(0)
      const ov = await t.q<{ customers: number }>(`select * from public.platform_salon_overview()`)
      expect(ov).toHaveLength(2)
    })
    await t.asUser(A.owner, async () => {
      await fails(t.q(`select public.platform_stats()`), /FORBIDDEN/)
      await fails(t.q(`select public.platform_set_salon_active($1,false)`, [B.id]), /FORBIDDEN/)
    })
  })

  it('deactivated salons lose access but keep data', async () => {
    const C = await makeSalon(t, 'charlie', 1)
    const [{ id: padmin }] = await t.q<{ id: string }>(`select user_id id from platform_admins limit 1`)
    await t.asUser(padmin, () => t.q(`select public.platform_set_salon_active($1,false)`, [C.id]))
    await t.asUser(C.owner, async () => { expect(await t.q(`select * from customers`)).toHaveLength(0) })
    expect((await t.q<{ n: number }>(`select count(*)::int n from customers where salon_id=$1`, [C.id]))[0].n).toBe(6)
    await fails(t.asUser(null, () => t.q(`select public.get_public_slots('charlie',$1,current_date,$2::uuid[])`, [C.branch, `{${C.svc.s60}}`])), /SALON_NOT_FOUND/)
  })
})
