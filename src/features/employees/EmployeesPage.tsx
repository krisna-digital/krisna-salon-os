import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2, UserPlus } from 'lucide-react'
import { run, rpc, callFunction, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDate } from '@/lib/format'
import { publicUrl } from '@/lib/storage'
import { Async, Avatar, Badge, Button, DataTable, Field, ImageUpload, Input, Modal, Notice, PageHeader, Select, Switch, Tabs } from '@/components/ui'
import { useEmployees, useServices, useSkills } from '@/features/shared/queries'
import type { Employee, Role } from '@/types/db'

const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const PERMS: { key: string; label: string; roles: Role[] }[] = [
  { key: 'override', label: 'Boleh override kapasitas (alternatif fasilitas / overbooking)', roles: ['admin', 'cashier'] },
  { key: 'refund', label: 'Boleh memproses refund', roles: ['admin', 'cashier'] },
  { key: 'manage_cash', label: 'Boleh membuka/menutup sesi kasir', roles: ['admin', 'cashier'] },
  { key: 'schedule_next', label: 'Boleh menjadwalkan sesi program berikutnya', roles: ['therapist'] },
]
interface Member { id: string; user_id: string; role: Role; permissions: Record<string, boolean>; is_active: boolean }
interface Sched { id: string; weekday: number; start_time: string; end_time: string }
interface Exc { id: string; on_date: string; is_off: boolean; start_time: string | null; end_time: string | null; reason: string | null }

function InviteModal({ onClose }: { onClose: () => void }) {
  const { salonId, branches } = useSalon(); const { run: act, busy } = useRunner()
  const [f, setF] = useState({ full_name: '', email: '', phone: '', role: 'therapist', position: 'Therapist', branch_id: branches[0]?.id ?? '' })
  const [done, setDone] = useState<string | null>(null)
  const ok = f.full_name.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(f.email)
  return (
    <Modal open onClose={onClose} title="Tambah karyawan" description="Karyawan menerima email undangan untuk membuat kata sandi sendiri. Kata sandi tidak pernah dilihat atau dikirim oleh aplikasi."
      footer={done ? <Button onClick={onClose}>Selesai</Button> : <><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={!ok} onClick={async () => {
        const r = await act(() => callFunction<{ ok: boolean; invited: boolean }>('create-staff', { salon_id: salonId, ...f, branch_id: f.branch_id || null }), { invalidate: ['employees', 'members'] })
        if (r.ok) setDone(r.data.invited ? 'Undangan dikirim ke email karyawan.' : 'Akun sudah ada dan ditautkan ke salon ini.')
      }}>Tambah</Button></>}>
      {done ? <Notice tone="ok">{done}</Notice> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama lengkap" required className="sm:col-span-2"><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          <Field label="Email" required><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Telepon"><Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Peran"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value, position: e.target.value === 'therapist' ? 'Therapist' : e.target.value === 'cashier' ? 'Kasir' : 'Admin' })}><option value="therapist">Therapist / Stylist</option><option value="cashier">Kasir</option><option value="admin">Admin</option></Select></Field>
          <Field label="Jabatan"><Input value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
          <Field label="Cabang"><Select value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}><option value="">Semua cabang</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>)}
    </Modal>
  )
}

function EmployeeModal({ emp, onClose }: { emp: Employee; onClose: () => void }) {
  const { salonId, isOwner, branches, tz } = useSalon(); const { run: act, busy } = useRunner(); const svcs = useServices(); const skills = useSkills()
  const [tab, setTab] = useState<'profile' | 'schedule' | 'access'>('profile')
  const [f, setF] = useState({ full_name: emp.full_name, phone: emp.phone ?? '', position: emp.position, branch_id: emp.branch_id ?? '', is_bookable: emp.is_bookable, is_active: emp.is_active, photo: emp.photo_path })
  const [mine, setMine] = useState<string[] | null>(null); const cur = mine ?? skills.data?.byEmp[emp.id] ?? []
  const sched = useQuery({ queryKey: ['schedules', emp.id], queryFn: () => run<Sched[]>(supabase.from('employee_schedules').select('*').eq('employee_id', emp.id).order('weekday').order('start_time')) })
  const exc = useQuery({ queryKey: ['exceptions', emp.id], queryFn: () => run<Exc[]>(supabase.from('employee_schedule_exceptions').select('*').eq('employee_id', emp.id).gte('on_date', new Date().toISOString().slice(0, 10)).order('on_date')) })
  const mem = useQuery({ queryKey: ['members', salonId, emp.user_id], enabled: Boolean(emp.user_id) && isOwner, queryFn: () => run<Member[]>(supabase.from('salon_members').select('id, user_id, role, permissions, is_active').eq('salon_id', salonId).eq('user_id', emp.user_id!)) })
  const [ns, setNs] = useState({ weekday: '1', start: '09:00', end: '17:00' }); const [ne, setNe] = useState({ date: '', off: true, start: '09:00', end: '13:00', reason: '' })
  const member = mem.data?.[0]
  const save = () => act(async () => {
    await run(supabase.from('employees').update({ full_name: f.full_name.trim(), phone: f.phone || null, position: f.position, branch_id: f.branch_id || null, is_bookable: f.is_bookable, is_active: f.is_active, photo_path: f.photo }).eq('id', emp.id))
    await run(supabase.from('employee_services').delete().eq('employee_id', emp.id))
    if (cur.length) await run(supabase.from('employee_services').insert(cur.map((s) => ({ salon_id: salonId, employee_id: emp.id, service_id: s }))))
  }, { ok: 'Data karyawan disimpan', invalidate: ['employees', 'skills'] })
  return (
    <Modal open onClose={onClose} wide title={emp.full_name} description={emp.email ?? undefined} footer={tab === 'profile' ? <><Button variant="outline" onClick={onClose}>Tutup</Button><Button loading={busy} disabled={f.full_name.trim().length < 2} onClick={() => void save()}>Simpan</Button></> : <Button variant="outline" onClick={onClose}>Tutup</Button>}>
      <Tabs value={tab} onChange={setTab} items={[{ id: 'profile', label: 'Profil & keahlian' }, { id: 'schedule', label: 'Jadwal kerja' }, ...(isOwner && emp.user_id ? [{ id: 'access' as const, label: 'Akses' }] : [])]} />
      {tab === 'profile' && <div className="space-y-4">
        <ImageUpload salonId={salonId} folder="employees" value={f.photo} onChange={(p) => setF({ ...f, photo: p })} label="Foto" round />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama" required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field><Field label="Telepon"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Jabatan"><Input value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
          <Field label="Cabang"><Select value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}><option value="">Semua cabang</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>
        <div className="flex flex-wrap gap-5"><Switch checked={f.is_bookable} onChange={(v) => setF({ ...f, is_bookable: v })} label="Dapat dibooking" /><Switch checked={f.is_active} onChange={(v) => setF({ ...f, is_active: v })} label="Aktif" /></div>
        <div><div className="mb-1.5 text-[13px] font-medium">Layanan yang dikuasai</div><div className="flex flex-wrap gap-1.5">{svcs.data?.map((s) => { const on = cur.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => setMine(on ? cur.filter((x) => x !== s.id) : [...cur, s.id])} className={`rounded-full border px-3 py-1 text-xs ${on ? 'border-brand bg-brandsoft text-brand' : 'border-line2 text-muted'}`}>{s.name}</button> })}</div></div>
      </div>}
      {tab === 'schedule' && <div className="space-y-5">
        <div><div className="mb-2 text-[13px] font-medium">Jam kerja mingguan</div>
          <Async q={sched}>{(rows) => <ul className="mb-2 divide-y divide-line rounded-lg border border-line">{rows.length === 0 && <li className="px-3 py-2 text-sm text-muted">Belum ada jadwal. Tanpa jadwal, therapist dianggap mengikuti jam buka cabang.</li>}{rows.map((r) => <li key={r.id} className="flex items-center justify-between px-3 py-2 text-sm"><span>{DAYS[r.weekday]} · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}</span><Button size="sm" variant="ghost" aria-label="Hapus" onClick={() => void act(() => run(supabase.from('employee_schedules').delete().eq('id', r.id)), { invalidate: ['schedules'] })}><Trash2 className="size-4 text-danger" /></Button></li>)}</ul>}</Async>
          <div className="flex flex-wrap items-end gap-2"><Select className="w-32" value={ns.weekday} onChange={(e) => setNs({ ...ns, weekday: e.target.value })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select><Input className="w-28" type="time" value={ns.start} onChange={(e) => setNs({ ...ns, start: e.target.value })} /><Input className="w-28" type="time" value={ns.end} onChange={(e) => setNs({ ...ns, end: e.target.value })} /><Button size="sm" variant="outline" disabled={ns.end <= ns.start} loading={busy} onClick={() => void act(() => run(supabase.from('employee_schedules').insert({ salon_id: salonId, employee_id: emp.id, weekday: Number(ns.weekday), start_time: ns.start, end_time: ns.end })), { invalidate: ['schedules'] })}><Plus className="size-4" />Tambah</Button></div></div>
        <div><div className="mb-2 text-[13px] font-medium">Libur / perubahan jam (pengecualian)</div>
          <Async q={exc}>{(rows) => <ul className="mb-2 divide-y divide-line rounded-lg border border-line">{rows.length === 0 && <li className="px-3 py-2 text-sm text-muted">Tidak ada pengecualian mendatang.</li>}{rows.map((r) => <li key={r.id} className="flex items-center justify-between px-3 py-2 text-sm"><span>{fmtDate(r.on_date + 'T00:00:00Z', 'UTC')} · {r.is_off ? 'Libur' : `${r.start_time?.slice(0, 5)}–${r.end_time?.slice(0, 5)}`}{r.reason ? ` · ${r.reason}` : ''}</span><Button size="sm" variant="ghost" aria-label="Hapus" onClick={() => void act(() => run(supabase.from('employee_schedule_exceptions').delete().eq('id', r.id)), { invalidate: ['exceptions'] })}><Trash2 className="size-4 text-danger" /></Button></li>)}</ul>}</Async>
          <div className="flex flex-wrap items-end gap-2"><Input className="w-40" type="date" value={ne.date} onChange={(e) => setNe({ ...ne, date: e.target.value })} /><Select className="w-28" value={ne.off ? 'off' : 'hours'} onChange={(e) => setNe({ ...ne, off: e.target.value === 'off' })}><option value="off">Libur</option><option value="hours">Jam khusus</option></Select>{!ne.off && <><Input className="w-28" type="time" value={ne.start} onChange={(e) => setNe({ ...ne, start: e.target.value })} /><Input className="w-28" type="time" value={ne.end} onChange={(e) => setNe({ ...ne, end: e.target.value })} /></>}<Input className="w-40" placeholder="Alasan" value={ne.reason} onChange={(e) => setNe({ ...ne, reason: e.target.value })} /><Button size="sm" variant="outline" disabled={!ne.date || (!ne.off && ne.end <= ne.start)} loading={busy} onClick={() => void act(() => run(supabase.from('employee_schedule_exceptions').upsert({ salon_id: salonId, employee_id: emp.id, on_date: ne.date, is_off: ne.off, start_time: ne.off ? null : ne.start, end_time: ne.off ? null : ne.end, reason: ne.reason || null }, { onConflict: 'employee_id,on_date' })), { invalidate: ['exceptions'] })}><Plus className="size-4" />Tambah</Button></div>
          <p className="mt-1 text-xs text-muted">Zona waktu salon: {tz}</p></div>
      </div>}
      {tab === 'access' && <Async q={mem}>{() => !member ? <Notice>Karyawan ini belum memiliki akun login.</Notice> : (
        <div className="space-y-3"><div className="flex items-center justify-between"><span className="text-sm">Peran: <Badge tone="brand">{member.role}</Badge></span><Switch checked={member.is_active} onChange={(v) => void act(() => rpc('set_member_active', { p_member: member.id, p_active: v }), { ok: 'Akses diperbarui', invalidate: ['members', 'employees'] })} label="Akses aktif" /></div>
          <div className="space-y-2">{PERMS.filter((p) => p.roles.includes(member.role)).map((p) => <Switch key={p.key} checked={Boolean(member.permissions[p.key])} label={p.label} onChange={(v) => void act(() => rpc('set_member_permissions', { p_member: member.id, p_permissions: { ...member.permissions, [p.key]: v } }), { ok: 'Izin diperbarui', invalidate: ['members'] })} />)}</div>
          <p className="text-xs text-muted">Izin diterapkan di database (RLS dan fungsi RPC), bukan hanya di tampilan.</p></div>)}</Async>}
    </Modal>
  )
}

export default function EmployeesPage() {
  const { isOwner, branches } = useSalon(); const q = useEmployees(); const [sel, setSel] = useState<string | null>(null); const [inv, setInv] = useState(false)
  const cur = q.data?.find((e) => e.id === sel)
  return (
    <div>
      <PageHeader title="Karyawan" desc="Therapist, kasir dan admin salon" actions={isOwner ? <Button onClick={() => setInv(true)}><UserPlus className="size-4" />Tambah karyawan</Button> : undefined} />
      <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} onRow={(r) => setSel(r.id)} cols={[
        { key: 'n', header: 'Nama', primary: true, cell: (r) => <div className="flex items-center gap-2.5"><Avatar name={r.full_name} src={publicUrl(r.photo_path)} /><div className="min-w-0"><div className="truncate font-medium">{r.full_name}</div><div className="truncate text-xs text-muted">{r.position}</div></div></div> },
        { key: 'b', header: 'Cabang', cell: (r) => branches.find((b) => b.id === r.branch_id)?.name ?? 'Semua' }, { key: 'k', header: 'Kontak', hideMobile: true, cell: (r) => r.phone ?? r.email ?? '-' },
        { key: 'l', header: 'Login', cell: (r) => r.user_id ? <Badge tone="ok">Ada akun</Badge> : <Badge>Tanpa akun</Badge> }, { key: 's', header: 'Status', cell: (r) => r.is_active ? <Badge tone="ok">Aktif</Badge> : <Badge tone="danger">Nonaktif</Badge> },
      ]} />}</Async>
      {inv && <InviteModal onClose={() => setInv(false)} />}
      {cur && <EmployeeModal emp={cur} onClose={() => setSel(null)} />}
    </div>
  )
}
