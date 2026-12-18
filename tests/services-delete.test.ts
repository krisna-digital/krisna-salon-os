import { describe, it, expect, beforeAll } from 'vitest'
import { createDb, type TestDb } from './helpers/db'
import { makeSalon, fails, futureDay, at, type Salon } from './helpers/fixtures'

let t: TestDb; let S: Salon; let day: string

const mkCategory = async (name: string) =>
  (await t.q<{ id: string }>(`insert into service_categories (salon_id, name) values ($1,$2) returning id`, [S.id, name]))[0].id
const mkService = async (name: string, categoryId: string | null) =>
  (await t.q<{ id: string }>(`insert into services (salon_id, name, price, duration_min, category_id) values ($1,$2,75000,45,$3) returning id`, [S.id, name, categoryId]))[0].id
const owners = <T,>(fn: () => Promise<T>) => t.asUser(S.owner, fn)

beforeAll(async () => {
  t = await createDb()
  S = await makeSalon(t, 'svcdelete', 2)
  day = await futureDay(t, 4)
}, 120000)

describe('service & category deletion', () => {
  it('deleting a category cascades to its services and their dependent rows', async () => {
    const catId = await mkCategory('Kategori Hapus')
    const a = await mkService('Layanan A', catId)
    const b = await mkService('Layanan B', catId)
    // unrelated category/service must stay untouched
    const otherCat = await mkCategory('Kategori Lain')
    const otherSvc = await mkService('Layanan Lain', otherCat)

    for (const svcId of [a, b]) {
      await t.q(`insert into employee_services (salon_id, employee_id, service_id) values ($1,$2,$3)`, [S.id, S.therapists[0].emp, svcId])
      await t.q(`insert into commission_rules (salon_id, service_id, type, value) values ($1,$2,'fixed',5000)`, [S.id, svcId])
    }

    await owners(async () => {
      const deleted = await t.q<{ id: string }>(`delete from service_categories where id=$1 returning id`, [catId])
      expect(deleted).toHaveLength(1)
    })

    expect(await t.q(`select id from services where id = any($1::uuid[])`, [[a, b]])).toHaveLength(0)
    expect(await t.q(`select service_id from employee_services where service_id = any($1::uuid[])`, [[a, b]])).toHaveLength(0)
    expect(await t.q(`select service_id from commission_rules where service_id = any($1::uuid[])`, [[a, b]])).toHaveLength(0)
    expect(await t.q(`select id from service_categories where id=$1`, [catId])).toHaveLength(0)
    expect(await t.q(`select id from services where id=$1`, [otherSvc])).toHaveLength(1)
  })

  it('deleting a category fails and rolls back when a service is referenced by a booking', async () => {
    const catId = await mkCategory('Kategori Terpakai')
    const used = await mkService('Layanan Terpakai', catId)
    const unused = await mkService('Layanan Belum Terpakai', catId)
    await t.q(`insert into employee_services (salon_id, employee_id, service_id) values ($1,$2,$3)`, [S.id, S.therapists[0].emp, used])

    await owners(async () => {
      await t.q(`select public.staff_create_booking($1,$2,$3,'dashboard',$4::timestamptz,$5::jsonb)`,
        [S.id, S.branch, S.customers[0].id, at(day, '10:00'), JSON.stringify([{ service_id: used }])])
      await fails(t.q(`delete from service_categories where id=$1`, [catId]), /foreign key|violates/i)
    })

    // atomic rollback: category and every service in it still exist
    expect(await t.q(`select id from service_categories where id=$1`, [catId])).toHaveLength(1)
    expect(await t.q(`select id from services where id = any($1::uuid[])`, [[used, unused]])).toHaveLength(2)

    // direct delete of the referenced service is also rejected
    await owners(async () => {
      await fails(t.q(`delete from services where id=$1`, [used]), /foreign key|violates/i)
    })
    expect(await t.q(`select id from services where id=$1`, [used])).toHaveLength(1)
  })

  it('deleting an unused service succeeds and removes its dependent rows', async () => {
    const svcId = await mkService('Layanan Bebas', null)
    await t.q(`insert into employee_services (salon_id, employee_id, service_id) values ($1,$2,$3)`, [S.id, S.therapists[0].emp, svcId])
    await t.q(`insert into commission_rules (salon_id, service_id, type, value) values ($1,$2,'fixed',5000)`, [S.id, svcId])

    await owners(async () => {
      const deleted = await t.q<{ id: string }>(`delete from services where id=$1 returning id`, [svcId])
      expect(deleted).toHaveLength(1)
    })

    expect(await t.q(`select id from services where id=$1`, [svcId])).toHaveLength(0)
    expect(await t.q(`select service_id from employee_services where service_id=$1`, [svcId])).toHaveLength(0)
    expect(await t.q(`select service_id from commission_rules where service_id=$1`, [svcId])).toHaveLength(0)
  })

  it('non-managers cannot delete services or categories (RLS)', async () => {
    const catId = await mkCategory('Kategori Kasir')
    const svcId = await mkService('Layanan Kasir', catId)

    await t.asUser(S.cashier, async () => {
      const dSvc = await t.q<{ id: string }>(`delete from services where id=$1 returning id`, [svcId])
      expect(dSvc).toHaveLength(0)
      const dCat = await t.q<{ id: string }>(`delete from service_categories where id=$1 returning id`, [catId])
      expect(dCat).toHaveLength(0)
    })

    expect(await t.q(`select id from services where id=$1`, [svcId])).toHaveLength(1)
    expect(await t.q(`select id from service_categories where id=$1`, [catId])).toHaveLength(1)
  })
})
