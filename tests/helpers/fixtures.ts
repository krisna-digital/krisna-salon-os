import type { TestDb } from './db'

export interface Salon {
  id: string; slug: string; branch: string
  owner: string; admin: string; cashier: string
  therapists: { user: string; emp: string }[]
  customers: { id: string; user: string | null }[]
  svc: { s60: string; s30: string; s90: string; hair: string }
  beds: string[]; alt: string
}

let counter = 0
const email = (p: string) => `${p}.${++counter}@test.krisna.local`

async function mkUser(t: TestDb, name: string): Promise<string> {
  const [r] = await t.q<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`,
    [email(name.toLowerCase().replace(/\W+/g, '')), JSON.stringify({ full_name: name })])
  return r.id
}

/** A fully-provisioned salon with 3 beds, 1 alternative seat, 5 therapists, 4 services, 6 customers. */
export async function makeSalon(t: TestDb, slug: string, therapistCount = 5): Promise<Salon> {
  const owner = await mkUser(t, `Owner ${slug}`)
  const admin = await mkUser(t, `Admin ${slug}`)
  const cashier = await mkUser(t, `Cashier ${slug}`)
  const [{ id }] = await t.q<{ id: string }>(`select public._provision_salon($1,$2,$3,'professional','#0f766e',false) as id`, [`Salon ${slug}`, slug, owner])
  const [{ id: branch }] = await t.q<{ id: string }>(`select id from branches where salon_id=$1`, [id])
  const beds = (await t.q<{ id: string }>(`select id from salon_resources where salon_id=$1 and kind='bed' order by name`, [id])).map((r) => r.id)
  const [{ id: alt }] = await t.q<{ id: string }>(`select id from salon_resources where salon_id=$1 and kind='alternative'`, [id])
  await t.q(`select public.provision_staff($1,$2,'admin','Admin','081',null,'Admin',$3,'{"override":true,"schedule_next":true,"refund":true,"manage_cash":true}'::jsonb)`, [id, admin, branch])
  await t.q(`select public.provision_staff($1,$2,'cashier','Kasir','082',null,'Kasir',$3,'{}'::jsonb)`, [id, cashier, branch])
  const mk = async (name: string, dur: number, price: number) => (await t.q<{ id: string }>(
    `insert into services (salon_id,name,price,duration_min) values ($1,$2,$3,$4) returning id`, [id, name, price, dur]))[0].id
  const svc = { s60: await mk('Facial 60', 60, 100000), s30: await mk('Scrub 30', 30, 50000), s90: await mk('Massage 90', 90, 200000), hair: await mk('Hair 45', 45, 80000) }
  const therapists: Salon['therapists'] = []
  for (let i = 0; i < therapistCount; i++) {
    const user = await mkUser(t, `Therapist ${i + 1} ${slug}`)
    const [{ provision_staff: emp }] = await t.q<{ provision_staff: string }>(
      `select public.provision_staff($1,$2,'therapist',$3,'083',null,'Therapist',$4, $5::jsonb)`, [id, user, `Therapist ${i + 1}`, branch, i === 0 ? '{"schedule_next":true}' : '{}'])
    for (let d = 1; d <= 6; d++) await t.q(`insert into employee_schedules (salon_id,employee_id,weekday,start_time,end_time) values ($1,$2,$3,'09:00','20:00')`, [id, emp, d])
    for (const s of Object.values(svc)) await t.q(`insert into employee_services (salon_id,employee_id,service_id) values ($1,$2,$3)`, [id, emp, s])
    therapists.push({ user, emp })
  }
  const customers: Salon['customers'] = []
  for (let i = 0; i < 6; i++) {
    const user = i < 2 ? await mkUser(t, `Customer ${i + 1} ${slug}`) : null
    const [{ id: cid }] = await t.q<{ id: string }>(
      `insert into customers (salon_id,user_id,full_name,phone,created_by) values ($1,$2,$3,$4,$5) returning id`, [id, user, `Cust ${i + 1} ${slug}`, `0812000${slug.length}${i}${counter}`, owner])
    if (user) await t.q(`insert into salon_members (salon_id,user_id,role) values ($1,$2,'customer')`, [id, user])
    customers.push({ id: cid, user })
  }
  return { id, slug, branch, owner, admin, cashier, therapists, customers, svc, beds, alt }
}

/** A bookable local date (Mon–Sat) N days ahead in Asia/Makassar, as YYYY-MM-DD. */
export async function futureDay(t: TestDb, daysAhead: number): Promise<string> {
  const [r] = await t.q<{ d: string; dow: number }>(
    `select to_char(d,'YYYY-MM-DD') d, extract(dow from d)::int dow from (select ((now() at time zone 'Asia/Makassar')::date + $1::int) d) x`, [daysAhead])
  if (r.dow === 0) return futureDay(t, daysAhead + 1)
  return r.d
}
export const at = (day: string, hhmm: string) => `${day}T${hhmm}:00+08:00`

export async function fails(p: Promise<unknown>, re: RegExp) {
  let err: unknown
  try { await p } catch (e) { err = e }
  if (!err) throw new Error(`expected failure matching ${re} but call succeeded`)
  const msg = `${(err as Error).message} ${(err as { detail?: string }).detail ?? ''}`
  if (!re.test(msg)) throw new Error(`expected error ${re} but got: ${msg}`)
  return err as Error & { detail?: string }
}
