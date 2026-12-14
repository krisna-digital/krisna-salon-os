import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, CheckCheck, Plus } from 'lucide-react'
import { motion } from 'motion/react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDate, fmtDateTime, fmtTime, todayKey, addDays } from '@/lib/format'
import { Async, Badge, Button, Check, Empty, Field, Input, Modal, PageHeader, Select, StatusBadge, Tabs, Textarea, ConfirmModal } from '@/components/ui'
import { CustomerPicker, WhatsAppButton } from '@/features/shared/parts'
import { useEmployees, useResources, useServices } from '@/features/shared/queries'
import { CompleteSessionModal, ScheduleSessionModal, SignedImg } from './SessionModals'
import type { Plan, Session } from '@/types/db'

export const Progress = ({ done, total }: { done: number; total: number }) => (
  <div className="h-2 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={done} aria-valuemax={total}><motion.div className="h-full rounded-full bg-brand" initial={{ width: 0 }} animate={{ width: `${total ? (done / total) * 100 : 0}%` }} transition={{ duration: 0.5 }} /></div>
)

function NewPlanModal({ onClose, preset }: { onClose: () => void; preset?: string }) {
  const { salonId, tz, branches, defaultBranchId } = useSalon(); const { run: act, busy } = useRunner(); const svcs = useServices(true)
  const [cust, setCust] = useState<string | null>(preset ?? null); const [branch, setBranch] = useState(defaultBranchId); const [name, setName] = useState(''); const [total, setTotal] = useState('4')
  const [start, setStart] = useState(todayKey(tz)); const [target, setTarget] = useState(addDays(todayKey(tz), 60)); const [ids, setIds] = useState<string[]>([]); const [notes, setNotes] = useState('')
  return (
    <Modal open onClose={onClose} wide title="Program treatment baru" description="Setelah dibuat, jadwalkan setiap sesi langsung dari halaman program."
      footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={!cust || name.trim().length < 2 || !ids.length || Number(total) < 1} onClick={async () => {
        const r = await act(() => rpc('create_treatment_plan', { p_salon: salonId, p_branch: branch, p_customer: cust, p_name: name.trim(), p_total_sessions: Number(total), p_started_on: start, p_target_end_on: target || null, p_service_ids: ids, p_notes: notes || null }), { ok: 'Program dibuat', invalidate: ['programs', 'dashboard'] })
        if (r.ok) onClose()
      }}>Buat program</Button></>}>
      <div className="space-y-4">
        <CustomerPicker value={cust} onChange={(id) => setCust(id)} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama program" required className="sm:col-span-2"><Input value={name} placeholder="Program Facial Treatment" onChange={(e) => setName(e.target.value)} /></Field>
          {branches.length > 1 && <Field label="Cabang"><Select value={branch} onChange={(e) => setBranch(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}
          <Field label="Total sesi" required><Input type="number" min={1} max={60} value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
          <Field label="Tanggal mulai"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field><Field label="Target selesai"><Input type="date" value={target} min={start} onChange={(e) => setTarget(e.target.value)} /></Field>
        </div>
        <div><div className="mb-1.5 text-[13px] font-medium">Layanan dalam program <span className="text-danger">*</span></div><div className="grid gap-1.5 sm:grid-cols-2">{(svcs.data ?? []).map((s) => <Check key={s.id} checked={ids.includes(s.id)} onChange={(e) => setIds(e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id))} label={s.name} />)}</div></div>
        <Field label="Catatan"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

function PlanDetail({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const { tz, salon, isFrontdesk, can, isTherapist } = useSalon(); const { run: act, busy } = useRunner(); const emps = useEmployees(); const res = useResources()
  const sessions = useQuery({ queryKey: ['programs', 'sessions', plan.id], queryFn: () => run<Session[]>(supabase.from('treatment_sessions').select('*').eq('plan_id', plan.id).order('session_no').order('created_at')) })
  const notes = useQuery({ queryKey: ['programs', 'notes', plan.id], queryFn: () => run<{ id: string; session_id: string; kind: string; note: string; created_at: string }[]>(supabase.from('treatment_session_notes').select('*').in('session_id', (sessions.data ?? []).map((s) => s.id)).order('created_at')), enabled: Boolean(sessions.data?.length) })
  const [complete, setComplete] = useState<Session | null>(null); const [sched, setSched] = useState<{ session?: Session; title?: string } | null>(null); const [cancel, setCancel] = useState<{ s: Session; status: 'cancelled' | 'no_show' } | null>(null); const [open, setOpen] = useState<string | null>(null)
  const canSchedule = isFrontdesk || (isTherapist && can('schedule_next'))
  const live = (sessions.data ?? []).filter((s) => !['cancelled', 'no_show'].includes(s.status)); const pending = live.some((s) => ['scheduled', 'confirmed', 'arrived', 'in_progress'].includes(s.status))
  const needsNext = plan.status === 'active' && live.length < plan.total_sessions && !pending
  const setStatus = (s: Session, st: string) => act(() => rpc('update_session_status', { p_session: s.id, p_status: st, p_note: null }), { ok: 'Status diperbarui', invalidate: ['programs', 'calendar', 'dashboard'] })
  return (
    <Modal open onClose={onClose} wide title={plan.name} description={`${plan.customers?.full_name ?? ''} · mulai ${fmtDate(plan.started_on, 'UTC')}${plan.target_end_on ? ` · target ${fmtDate(plan.target_end_on, 'UTC')}` : ''}`}
      footer={canSchedule && plan.status === 'active' ? <Button onClick={() => setSched({})}><CalendarPlus className="size-4" />Jadwalkan sesi berikutnya</Button> : undefined}>
      <div className="space-y-4">
        <div><div className="mb-1.5 flex justify-between text-sm"><b>{plan.completed_sessions} dari {plan.total_sessions} sesi selesai</b><Badge tone={plan.status === 'active' ? 'ok' : 'neutral'}>{plan.status}</Badge></div><Progress done={plan.completed_sessions} total={plan.total_sessions} /></div>
        {needsNext && canSchedule && <div className="rounded-lg border border-brand/30 bg-brandsoft px-3 py-2.5 text-[13px]"><b>Belum ada sesi berikutnya terjadwal.</b> Jadwalkan sekarang agar muncul otomatis di akun pelanggan.</div>}
        {plan.notes && <p className="text-[13px] text-muted">{plan.notes}</p>}
        <Async q={sessions} empty={(r) => !r.length}>{(rows) => (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">{rows.map((s) => {
            const active = !['cancelled', 'no_show', 'completed'].includes(s.status); const mine = isFrontdesk || (s.employee_id && emps.data?.find((e) => e.id === s.employee_id)?.user_id !== null)
            return (
              <li key={s.id} className={`px-3 py-3 ${['cancelled', 'no_show'].includes(s.status) ? 'opacity-60' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0"><div className="font-medium">Sesi {s.session_no} <span className="font-normal text-muted">· {s.service_name}</span></div>
                    <div className="text-[13px] text-muted">{fmtDateTime(s.starts_at, tz)}{s.ends_at ? `–${fmtTime(s.ends_at, tz)}` : ''} · {emps.data?.find((e) => e.id === s.employee_id)?.full_name ?? '—'} · {s.resource_id ? res.data?.find((r) => r.id === s.resource_id)?.name : 'Tanpa bed'}</div>
                    <div className="mt-1 flex flex-wrap gap-1.5"><Badge tone="info">{s.scheduling_source === 'staff_scheduled' ? 'Dijadwalkan salon' : 'Booking pelanggan'}</Badge>{active && <Badge tone={s.customer_confirmation_status === 'confirmed' ? 'ok' : s.customer_confirmation_status === 'declined' ? 'danger' : 'warn'}>Pelanggan: {{ pending: 'belum konfirmasi', confirmed: 'konfirmasi', declined: 'menolak', not_required: '—' }[s.customer_confirmation_status]}</Badge>}{s.rescheduled_from_id && <Badge>Dijadwal ulang</Badge>}</div></div>
                  <StatusBadge status={s.status} />
                </div>
                {s.result_notes && <p className="mt-2 rounded-md bg-surface2 px-2.5 py-1.5 text-[13px]"><b>Hasil:</b> {s.result_notes}</p>}
                {(s.before_photo_path || s.after_photo_path) && <div className="mt-2 flex gap-2">{s.before_photo_path && <SignedImg path={s.before_photo_path} className="h-24 w-24 rounded-md object-cover" />}{s.after_photo_path && <SignedImg path={s.after_photo_path} className="h-24 w-24 rounded-md object-cover" />}</div>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {active && mine && s.status === 'scheduled' && <Button size="sm" variant="outline" loading={busy} onClick={() => void setStatus(s, 'confirmed')}>Konfirmasi</Button>}
                  {active && mine && ['scheduled', 'confirmed'].includes(s.status) && <Button size="sm" variant="outline" loading={busy} onClick={() => void setStatus(s, 'arrived')}>Tiba</Button>}
                  {active && mine && ['scheduled', 'confirmed', 'arrived'].includes(s.status) && <Button size="sm" variant="outline" loading={busy} onClick={() => void setStatus(s, 'in_progress')}>Mulai</Button>}
                  {active && mine && <Button size="sm" onClick={() => setComplete(s)}><CheckCheck className="size-4" />Selesaikan Sesi</Button>}
                  {active && canSchedule && ['scheduled', 'confirmed'].includes(s.status) && <Button size="sm" variant="outline" onClick={() => setSched({ session: s })}>Jadwal ulang</Button>}
                  {active && isFrontdesk && <><Button size="sm" variant="ghost" onClick={() => setCancel({ s, status: 'no_show' })}>Tidak hadir</Button><Button size="sm" variant="ghost" className="text-danger" onClick={() => setCancel({ s, status: 'cancelled' })}>Batalkan</Button></>}
                  {active && isFrontdesk && <WhatsAppButton phone={plan.customers?.phone} code={s.rescheduled_from_id ? 'schedule_changed' : 'next_session'} label="WA" vars={{ nama: plan.customers?.full_name, salon: salon.name, program: plan.name, sesi: s.session_no, layanan: s.service_name, tanggal: fmtDate(s.starts_at, tz), jam: fmtTime(s.starts_at, tz) }} />}
                  <Button size="sm" variant="ghost" onClick={() => setOpen(open === s.id ? null : s.id)}>Riwayat</Button>
                </div>
                {open === s.id && <ul className="mt-2 space-y-1 border-l-2 border-line pl-3 text-[12px] text-muted">{(notes.data ?? []).filter((n) => n.session_id === s.id).map((n) => <li key={n.id}><span className="text-faint">{fmtDateTime(n.created_at, tz)}</span> — {n.note}</li>)}{!(notes.data ?? []).some((n) => n.session_id === s.id) && <li>Belum ada riwayat.</li>}</ul>}
              </li>)
          })}</ul>)}</Async>
      </div>
      {complete && <CompleteSessionModal session={{ ...complete, customers: plan.customers, treatment_plans: { name: plan.name, total_sessions: plan.total_sessions, completed_sessions: plan.completed_sessions } }} onClose={() => setComplete(null)} onDone={(r) => { if (r.needs_next && canSchedule) setSched({ title: `Sesi ${r.completed} selesai — jadwalkan sesi berikutnya` }) }} />}
      {sched && <ScheduleSessionModal plan={plan} session={sched.session} title={sched.title} onClose={() => setSched(null)} />}
      <ConfirmModal open={Boolean(cancel)} onClose={() => setCancel(null)} danger busy={busy} title={cancel?.status === 'no_show' ? 'Tandai tidak hadir?' : 'Batalkan sesi?'} text="Bed dan therapist akan dibebaskan. Sesi dapat dijadwalkan ulang setelahnya." onConfirm={async () => { if (!cancel) return; const r = await setStatus(cancel.s, cancel.status); if (r.ok) setCancel(null) }} />
    </Modal>
  )
}

export default function ProgramsPage() {
  const { salonId, branchId, isFrontdesk, tz } = useSalon(); const [sp, setSp] = useSearchParams()
  const [status, setStatusTab] = useState<'active' | 'completed' | 'all'>('active'); const [sel, setSel] = useState<string | null>(null); const [add, setAdd] = useState(false)
  useEffect(() => { if (sp.get('customer')) setAdd(true) }, [sp])
  const q = useQuery({
    queryKey: ['programs', salonId, branchId, status],
    queryFn: () => { let b = supabase.from('treatment_plans').select('*, customers(full_name, phone)').eq('salon_id', salonId).order('created_at', { ascending: false }).limit(200); if (status !== 'all') b = b.eq('status', status); if (branchId !== 'all') b = b.eq('branch_id', branchId); return run<Plan[]>(b) },
  })
  const cur = q.data?.find((p) => p.id === sel)
  return (
    <div>
      <PageHeader title="Program Treatment" desc="Program multi-sesi dengan jadwal sesi lanjutan yang diatur oleh salon" actions={isFrontdesk ? <Button onClick={() => setAdd(true)}><Plus className="size-4" />Program baru</Button> : undefined} />
      <Tabs value={status} onChange={setStatusTab} items={[{ id: 'active', label: 'Berjalan' }, { id: 'completed', label: 'Selesai' }, { id: 'all', label: 'Semua' }]} />
      <Async q={q} empty={(r) => !r.length}>{(rows) => <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map((p) => (
        <motion.button key={p.id} whileHover={{ y: -2 }} onClick={() => setSel(p.id)} className="rounded-card border border-line bg-surface p-4 text-left shadow-card">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate font-semibold">{p.name}</div><div className="truncate text-[13px] text-muted">{p.customers?.full_name}</div></div><Badge tone={p.status === 'active' ? 'ok' : 'neutral'}>{p.status}</Badge></div>
          <div className="mt-3"><Progress done={p.completed_sessions} total={p.total_sessions} /><div className="mt-1.5 text-xs text-muted">{p.completed_sessions} dari {p.total_sessions} sesi selesai{p.target_end_on ? ` · target ${fmtDate(p.target_end_on, tz === 'UTC' ? 'UTC' : 'UTC')}` : ''}</div></div>
        </motion.button>))}</div>}</Async>
      {q.data?.length === 0 && <Empty title="Belum ada program" hint={isFrontdesk ? 'Buat program treatment pertama untuk pelanggan.' : undefined} />}
      {cur && <PlanDetail plan={cur} onClose={() => setSel(null)} />}
      {add && isFrontdesk && <NewPlanModal preset={sp.get('customer') ?? undefined} onClose={() => { setAdd(false); setSp({}) }} />}
    </div>
  )
}
