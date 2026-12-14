import { describe, it, expect, beforeAll } from 'vitest'
import { createDb, type TestDb } from './helpers/db'
import { makeSalon, fails, futureDay, at, type Salon } from './helpers/fixtures'

let t: TestDb; let S: Salon; let plan: string; const sessions: string[] = []
const num = (v: unknown) => Number(v)
const asOwner = <T,>(fn: () => Promise<T>) => t.asUser(S.owner, fn)

beforeAll(async () => {
  t = await createDb()
  S = await makeSalon(t, 'prog', 3)
}, 120000)

describe('treatment programs', () => {
  it('11. a program has several sessions with progress', async () => {
    await asOwner(async () => {
      const [{ id }] = await t.q<{ id: string }>(`select public.create_treatment_plan($1,$2,$3,'Program Facial Treatment',4,current_date,current_date+60,$4::uuid[]) id`,
        [S.id, S.branch, S.customers[0].id, `{${S.svc.s60}}`])
      plan = id
      const d1 = await futureDay(t, 2); const d2 = await futureDay(t, 9)
      for (const [d, h] of [[d1, '10:00'], [d2, '10:00']] as const) {
        const [{ id: sid }] = await t.q<{ id: string }>(`select public.schedule_treatment_session($1,$2::timestamptz,60,$3,$4) id`, [plan, at(d, h), S.svc.s60, S.therapists[0].emp])
        sessions.push(sid)
      }
      const rows = await t.q<{ session_no: number; scheduling_source: string }>(`select session_no, scheduling_source from treatment_sessions where plan_id=$1 order by session_no`, [plan])
      expect(rows.map((r) => r.session_no)).toEqual([1, 2])
      expect(rows.every((r) => r.scheduling_source === 'staff_scheduled')).toBe(true)
    })
  })

  it('12+13. staff schedules the next session and it appears in the customer account without re-booking', async () => {
    const cu = S.customers[0]
    // complete session 1 then schedule next (flow: notes -> complete -> "needs_next" -> schedule)
    await asOwner(async () => {
      const [{ r }] = await t.q<{ r: { completed: number; total: number; needs_next: boolean } }>(`select public.complete_treatment_session($1,'Kulit membaik, tidak ada iritasi') r`, [sessions[0]])
      expect(r.completed).toBe(1); expect(r.total).toBe(4); expect(r.needs_next).toBe(false) // session 2 already pending
      await fails(t.q(`select public.complete_treatment_session($1,'')`, [sessions[1]]), /RESULT_REQUIRED/)
      const d3 = await futureDay(t, 16)
      const [{ id: sid }] = await t.q<{ id: string }>(`select public.schedule_treatment_session($1,$2::timestamptz,90,null,$3) id`, [plan, at(d3, '10:00'), S.therapists[1].emp])
      sessions.push(sid)
    })
    await t.asUser(cu.user, async () => {
      const rows = await t.q<{ session_no: number; status: string; scheduling_source: string; customer_confirmation_status: string; customer_notified_at: string | null }>(
        `select session_no, status, scheduling_source, customer_confirmation_status, customer_notified_at from treatment_sessions where plan_id=$1 order by session_no`, [plan])
      expect(rows.map((r) => r.session_no)).toEqual([1, 2, 3])
      expect(rows[2].status).toBe('scheduled'); expect(rows[2].scheduling_source).toBe('staff_scheduled')
      expect(rows[2].customer_notified_at).not.toBeNull()
      const [p] = await t.q<{ completed_sessions: number; total_sessions: number }>(`select completed_sessions,total_sessions from treatment_plans where id=$1`, [plan])
      expect([p.completed_sessions, p.total_sessions]).toEqual([1, 4])
      const n = await t.q<{ title: string }>(`select title from notifications`)
      expect(n.some((x) => /dijadwalkan/i.test(x.title))).toBe(true)
      await t.q(`select public.customer_respond_session($1,true)`, [sessions[2]])
      expect((await t.q<{ s: string }>(`select customer_confirmation_status s from treatment_sessions where id=$1`, [sessions[2]]))[0].s).toBe('confirmed')
    })
    // another customer cannot see the plan
    await t.asUser(S.customers[1].user, async () => { expect(await t.q(`select * from treatment_plans`)).toHaveLength(0); expect(await t.q(`select * from treatment_sessions`)).toHaveLength(0) })
  })

  it('therapist with schedule_next permission may schedule for their own plans only; session scheduling re-checks capacity and skills', async () => {
    const d = await futureDay(t, 20)
    await t.asUser(S.therapists[0].user, async () => {
      const [{ id }] = await t.q<{ id: string }>(`select public.schedule_treatment_session($1,$2::timestamptz,60,null,$3) id`, [plan, at(d, '14:00'), S.therapists[0].emp])
      sessions.push(id)
    })
    await t.asUser(S.therapists[1].user, async () => {
      await fails(t.q(`select public.schedule_treatment_session($1,$2::timestamptz,60,null,$3)`, [plan, at(d, '15:00'), S.therapists[1].emp]), /FORBIDDEN|PLAN_FULL/)
    })
    await asOwner(async () => {
      await fails(t.q(`select public.schedule_treatment_session($1,$2::timestamptz,60,null,$3)`, [plan, at(d, '15:00'), S.therapists[0].emp]), /PLAN_FULL/)
    })
  })

  it('14. rescheduling keeps history (old session cancelled, linked, noted) and frees resources', async () => {
    const newDay = await futureDay(t, 23)
    let newId = ''
    await asOwner(async () => {
      const [{ id }] = await t.q<{ id: string }>(`select public.reschedule_treatment_session($1,$2::timestamptz,60,null,null,null,'Permintaan pelanggan') id`, [sessions[2], at(newDay, '11:00')])
      newId = id
    })
    const [old] = await t.q<{ status: string }>(`select status from treatment_sessions where id=$1`, [sessions[2]])
    const [nw] = await t.q<{ rescheduled_from_id: string; session_no: number; status: string }>(`select rescheduled_from_id, session_no, status from treatment_sessions where id=$1`, [newId])
    expect(old.status).toBe('cancelled'); expect(nw.rescheduled_from_id).toBe(sessions[2]); expect(nw.session_no).toBe(3); expect(nw.status).toBe('scheduled')
    expect(num((await t.q<{ n: number }>(`select count(*)::int n from resource_bookings where treatment_session_id=$1`, [sessions[2]]))[0].n)).toBe(0)
    const notes = await t.q<{ kind: string; note: string }>(`select kind, note from treatment_session_notes where session_id=$1 and kind='schedule_change'`, [sessions[2]])
    expect(notes.length).toBeGreaterThan(0)
    expect(await t.q(`select 1 from audit_logs where action='program.session_rescheduled' and entity_id=$1`, [newId])).toHaveLength(1)
    sessions[2] = newId
  })

  it('a session cannot take a bed that is full (program scheduling respects capacity)', async () => {
    const d = await futureDay(t, 25)
    await asOwner(async () => {
      for (let i = 0; i < 3; i++) await t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`, [S.id, S.branch, S.customers[i + 2 > 5 ? 5 : i + 2].id, at(d, '16:00'), JSON.stringify([{ service_id: S.svc.s30 }])])
      const [{ id: p2 }] = await t.q<{ id: string }>(`select public.create_treatment_plan($1,$2,$3,'Program Lain',2,current_date,null,$4::uuid[]) id`, [S.id, S.branch, S.customers[5].id, `{${S.svc.s30}}`])
      await fails(t.q(`select public.schedule_treatment_session($1,$2::timestamptz,30)`, [p2, at(d, '16:00')]), /SLOT_FULL|STAFF_UNAVAILABLE/)
    })
  })
})

describe('inventory, POS, commissions', () => {
  let prodRetail: string; let mat: string; let tx: string
  beforeAll(async () => {
    await asOwner(async () => {
      ;[{ id: prodRetail }] = await t.q<{ id: string }>(`insert into products (salon_id,kind,name,sku,cost_price,sell_price,min_stock,unit) values ($1,'retail','Serum','R1',50000,120000,2,'pcs') returning id`, [S.id])
      ;[{ id: mat }] = await t.q<{ id: string }>(`insert into products (salon_id,kind,name,sku,cost_price,sell_price,min_stock,unit) values ($1,'treatment_material','Masker','M1',10000,0,5,'sachet') returning id`, [S.id])
      await t.q(`select public.stock_receive($1,$2,$3,10,50000)`, [S.id, S.branch, prodRetail])
      await t.q(`select public.stock_receive($1,$2,$3,20,10000)`, [S.id, S.branch, mat])
      await t.q(`insert into service_materials (salon_id,service_id,product_id,quantity) values ($1,$2,$3,2)`, [S.id, S.svc.s60, mat])
      await t.q(`insert into commission_rules (salon_id,service_id,type,value) values ($1,$2,'percent',10),($1,$3,'fixed',15000)`, [S.id, S.svc.s60, S.svc.hair])
    })
  })
  const bal = async (p: string) => num((await t.q<{ quantity: string }>(`select quantity from inventory_balances where product_id=$1`, [p]))[0].quantity)

  it('16. treatment materials are deducted when the session is completed, not when booked', async () => {
    expect(await bal(mat)).toBe(20)
    const d = await futureDay(t, 30)
    await asOwner(async () => {
      const [{ id: plan2 }] = await t.q<{ id: string }>(`select public.create_treatment_plan($1,$2,$3,'Program Bahan',2,current_date,null,$4::uuid[]) id`, [S.id, S.branch, S.customers[2].id, `{${S.svc.s60}}`])
      const [{ id }] = await t.q<{ id: string }>(`select public.schedule_treatment_session($1,$2::timestamptz,60,$3,$4) id`, [plan2, at(d, '12:00'), S.svc.s60, S.therapists[2].emp])
      expect(await bal(mat)).toBe(20)  // scheduling does not deduct
      await t.q(`select public.complete_treatment_session($1,'Selesai')`, [id])
      expect(await bal(mat)).toBe(18)
      await t.q(`select public.update_session_status($1,'cancelled')`, [sessions[2]]) // cancelling a later session does not touch stock
      expect(await bal(mat)).toBe(18)
    })
    const mv = await t.q<{ movement_type: string; quantity: string }>(`select movement_type, quantity from inventory_movements where product_id=$1 order by created_at`, [mat])
    expect(mv.map((m) => m.movement_type)).toEqual(['purchase_in', 'treatment_use'])
    expect(num(mv[1].quantity)).toBe(-2)
  })

  it('16b. booking completion also deducts once (idempotent)', async () => {
    const d = await futureDay(t, 31)
    await asOwner(async () => {
      const [{ id }] = await t.q<{ id: string }>(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb) id`, [S.id, S.branch, S.customers[3].id, at(d, '09:00'), JSON.stringify([{ service_id: S.svc.s60 }])])
      await t.q(`select public.set_appointment_status($1,'completed')`, [id])
      expect(await bal(mat)).toBe(16)
      await fails(t.q(`select public.set_appointment_status($1,'completed')`, [id]), /INVALID_STATUS/)
      expect(await bal(mat)).toBe(16)
    })
  })

  it('17. checkout stores transaction, items (price snapshot), payments and decrements retail stock', async () => {
    await asOwner(async () => {
      const [{ id }] = await t.q<{ id: string }>(`select public.pos_checkout($1,$2,$3,null,$4::jsonb,5000,false,$5::jsonb,'tes') id`,
        [S.id, S.branch, S.customers[4].id,
         JSON.stringify([{ type: 'service', service_id: S.svc.s60, employee_id: S.therapists[0].emp }, { type: 'service', service_id: S.svc.hair, employee_id: S.therapists[1].emp }, { type: 'product', product_id: prodRetail, quantity: 2 }]),
         JSON.stringify([{ method: 'cash', amount: 100000 }, { method: 'qris', amount: 100000 }])])
      tx = id
    })
    const [r] = await t.q<{ number: string; subtotal: string; discount: string; total: string; paid_amount: string; payment_status: string }>(`select * from transactions where id=$1`, [tx])
    expect(r.number).toMatch(/^TRX-\d{6}-0001$/)
    expect([num(r.subtotal), num(r.discount), num(r.total), num(r.paid_amount)]).toEqual([420000, 5000, 415000, 200000])
    expect(r.payment_status).toBe('partial')
    expect((await t.q(`select 1 from transaction_items where transaction_id=$1`, [tx]))).toHaveLength(3)
    expect((await t.q(`select 1 from payments where transaction_id=$1`, [tx]))).toHaveLength(2)
    expect(await bal(prodRetail)).toBe(8)
    await t.q(`update services set price=1 where id=$1`, [S.svc.s60])
    expect(num((await t.q<{ unit_price: string }>(`select unit_price from transaction_items where transaction_id=$1 and item_type='service' order by unit_price desc limit 1`, [tx]))[0].unit_price)).toBe(100000)
    await t.q(`update services set price=100000 where id=$1`, [S.svc.s60])
  })

  it('settles a partial payment (pelunasan) and refuses overpayment', async () => {
    await asOwner(async () => {
      await fails(t.q(`select public.pos_add_payment($1,$2::jsonb)`, [tx, JSON.stringify([{ method: 'cash', amount: 999999 }])]), /OVERPAYMENT/)
      await t.q(`select public.pos_add_payment($1,$2::jsonb)`, [tx, JSON.stringify([{ method: 'bank_transfer', amount: 215000 }])])
    })
    const [r] = await t.q<{ payment_status: string; paid_amount: string }>(`select payment_status, paid_amount from transactions where id=$1`, [tx])
    expect(r.payment_status).toBe('paid'); expect(num(r.paid_amount)).toBe(415000)
  })

  it('15. commissions follow percent / fixed rules and are snapshotted', async () => {
    const e = await t.q<{ employee_id: string; rule_type: string; rule_value: string; amount: string }>(`select employee_id, rule_type, rule_value, amount from commission_entries where transaction_id=$1 order by amount`, [tx])
    expect(e).toHaveLength(2)
    expect(e.find((x) => x.employee_id === S.therapists[0].emp)).toMatchObject({ rule_type: 'percent' })
    expect(num(e.find((x) => x.employee_id === S.therapists[0].emp)!.amount)).toBe(10000)   // 10% of 100.000
    expect(num(e.find((x) => x.employee_id === S.therapists[1].emp)!.amount)).toBe(15000)   // fixed
    await t.q(`update commission_rules set value=50 where service_id=$1`, [S.svc.s60]) // later rule change
    expect(num((await t.q<{ amount: string }>(`select amount from commission_entries where employee_id=$1 and transaction_id=$2`, [S.therapists[0].emp, tx]))[0].amount)).toBe(10000)
    await t.q(`update commission_rules set value=10 where service_id=$1`, [S.svc.s60])
  })

  it('refund reverses commission pro-rata and tracks cash; payouts become expenses', async () => {
    await asOwner(async () => {
      await fails(t.q(`select public.pos_refund($1,999999,'terlalu besar')`, [tx]), /REFUND_EXCEEDS_PAID/)
      await t.q(`select public.pos_refund($1,207500,'Pelanggan komplain')`, [tx]) // half of total
      const [c] = await t.q<{ amount: string }>(`select amount from commission_entries where employee_id=$1 and transaction_id=$2`, [S.therapists[0].emp, tx])
      expect(num(c.amount)).toBe(5000)
      const payout = await t.q<{ pay_commissions: string }>(`select public.pay_commissions($1,$2)`, [S.id, S.therapists[0].emp])
      expect(payout).toHaveLength(1)
      const [exp] = await t.q<{ amount: string; source_type: string }>(`select amount, source_type from expenses where salon_id=$1 and source_type='commission_payout'`, [S.id])
      expect(num(exp.amount)).toBe(5000)
      await fails(t.q(`select public.pay_commissions($1,$2)`, [S.id, S.therapists[0].emp]), /NOTHING_TO_PAY/)
      const rep = (await t.q<{ r: { cash_received: number; sales_value: number; expenses: number; receivables: number; estimated_profit: number } }>(`select public.finance_report($1) r`, [S.id]))[0].r
      expect(rep.cash_received).toBe(415000 - 207500)
      expect(rep.sales_value).toBe(415000)
      expect(rep.estimated_profit).toBe(rep.cash_received - rep.expenses)
    })
  })

  it('cashier sessions: open, reconcile expected cash, one open session at a time', async () => {
    await t.q(`update salon_members set permissions='{"manage_cash":true}' where salon_id=$1 and user_id=$2`, [S.id, S.cashier])
    await t.asUser(S.cashier, async () => {
      const [{ id }] = await t.q<{ id: string }>(`select public.open_cash_session($1,$2,100000) id`, [S.id, S.branch])
      await fails(t.q(`select public.open_cash_session($1,$2,0)`, [S.id, S.branch]), /SESSION_ALREADY_OPEN/)
      await t.q(`select public.pos_checkout($1,$2,null,null,$3::jsonb,0,false,$4::jsonb)`, [S.id, S.branch, JSON.stringify([{ type: 'service', service_id: S.svc.s30 }]), JSON.stringify([{ method: 'cash', amount: 50000 }])])
      const [{ r }] = await t.q<{ r: { expected: number; difference: number } }>(`select public.close_cash_session($1,150000,'ok') r`, [id])
      expect(r.expected).toBe(150000); expect(r.difference).toBe(0)
    })
  })

  it('POS never trusts client prices and blocks non-retail products', async () => {
    await asOwner(async () => {
      await fails(t.q(`select public.pos_checkout($1,$2,null,null,$3::jsonb)`, [S.id, S.branch, JSON.stringify([{ type: 'product', product_id: mat, quantity: 1 }])]), /NOT_RETAIL/)
      await fails(t.q(`select public.pos_checkout($1,$2,null,null,$3::jsonb,0,false,'[]'::jsonb)`, [S.id, S.branch, JSON.stringify([{ type: 'product', product_id: prodRetail, quantity: 999 }])]), /INSUFFICIENT_STOCK/)
      await fails(t.q(`select public.pos_checkout($1,$2,null,null,$3::jsonb,999999999)`, [S.id, S.branch, JSON.stringify([{ type: 'service', service_id: S.svc.s30 }])]), /INVALID_DISCOUNT/)
    })
  })
})

describe('plans & limits', () => {
  it('enforces plan limits and keeps data when a plan expires', async () => {
    const X = await makeSalon(t, 'limited', 1)
    await t.q(`update plans set max_employees = 2 where code='starter'`)
    const [{ id: starter }] = await t.q<{ id: string }>(`select id from plans where code='starter'`)
    await t.q(`update subscriptions set plan_id=$1 where salon_id=$2`, [starter, X.id])
    await fails(t.q(`insert into employees (salon_id,full_name) values ($1,'E3'),($1,'E4')`, [X.id]), /PLAN_LIMIT_REACHED/)
    await t.asUser(X.owner, async () => { await fails(t.q(`select public.finance_report($1)`, [X.id]), /FEATURE_NOT_IN_PLAN/) })
    await t.q(`update subscriptions set status='expired', starts_on=current_date-30, ends_on=current_date-1 where salon_id=$1`, [X.id])
    await fails(t.q(`insert into customers (salon_id,full_name,phone) values ($1,'Baru','089999999')`, [X.id]), /SUBSCRIPTION_EXPIRED/)
    expect((await t.q<{ n: number }>(`select count(*)::int n from customers where salon_id=$1`, [X.id]))[0].n).toBe(6)
  })
})
