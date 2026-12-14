import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ImagePlus } from 'lucide-react'
import { rpc } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { AppError } from '@/lib/errors'
import { dateKey, fmtTime, hhmm, minutesOfDay, zonedToIso } from '@/lib/format'
import { fullSlotMessage } from '@/lib/slots'
import { signedUrl, uploadPrivate } from '@/lib/storage'
import { Button, Field, Input, Modal, Notice, Select, Textarea } from '@/components/ui'
import { OverridePanel, initialOverride, overridePayload, type OverrideState } from '@/features/shared/parts'
import { useEmployees, useResources, useServices, useSkills } from '@/features/shared/queries'
import type { Plan, Session, SlotInfo } from '@/types/db'

const INV = ['programs', 'calendar', 'dashboard', 'customer']

/** "Jadwalkan Sesi Berikutnya" (new) or reschedule an existing session. Always re-validated server-side. */
export function ScheduleSessionModal({ plan, session, onClose, title }: { plan: Plan; session?: Session; onClose: () => void; title?: string }) {
  const { salon, tz } = useSalon(); const { run, busy } = useRunner()
  const svcs = useServices(); const emps = useEmployees(true); const skills = useSkills(); const res = useResources()
  const planSvc = useQuery({ queryKey: ['plan-items', plan.id], queryFn: async () => (await import('@/lib/supabase')).run<{ service_id: string }[]>((await import('@/lib/supabase')).supabase.from('treatment_plan_items').select('service_id').eq('plan_id', plan.id).order('sort_order')) })
  const [svc, setSvc] = useState(session?.service_id ?? ''); const [dur, setDur] = useState(String(session?.duration_min ?? ''))
  const [date, setDate] = useState(session?.starts_at ? dateKey(session.starts_at, tz) : ''); const [time, setTime] = useState(session?.starts_at ? hhmm(minutesOfDay(session.starts_at, tz)) : '')
  const [emp, setEmp] = useState(session?.employee_id ?? ''); const [bed, setBed] = useState(session?.resource_id ?? ''); const [reason, setReason] = useState('')
  const [ov, setOv] = useState<OverrideState>(initialOverride); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (!svc && planSvc.data?.[0]) setSvc(planSvc.data[0].service_id) }, [planSvc.data, svc])
  const chosen = svcs.data?.find((s) => s.id === svc)
  const eligible = (emps.data ?? []).filter((e) => (skills.data?.bySvc[svc] ?? []).includes(e.id) && (!e.branch_id || e.branch_id === plan.branch_id))
  const beds = (res.data ?? []).filter((r) => r.kind === 'bed' && r.is_active && r.branch_id === plan.branch_id)
  const slots = useQuery({
    queryKey: ['slots-session', salon.slug, plan.branch_id, date, svc], enabled: Boolean(svc && date),
    queryFn: () => rpc<{ open: boolean; slots: SlotInfo[] }>('get_public_slots', { p_slug: salon.slug, p_branch: plan.branch_id, p_date: date, p_service_ids: [svc] }),
  })
  useEffect(() => { setMsg(null) }, [date, time, svc])

  async function submit() {
    setErr(null); const start = zonedToIso(date, time, tz)
    const r = await run(() => session
      ? rpc('reschedule_treatment_session', { p_session: session.id, p_new_start: start, p_duration_min: dur ? Number(dur) : null, p_employee: emp || null, p_resource: bed || null, p_override: overridePayload(ov), p_reason: reason || null })
      : rpc('schedule_treatment_session', { p_plan: plan.id, p_start: start, p_duration_min: dur ? Number(dur) : null, p_service_id: svc || null, p_employee: emp || null, p_resource: bed || null, p_override: overridePayload(ov) }),
      { silent: true, ok: session ? 'Jadwal sesi diperbarui' : 'Sesi dijadwalkan — muncul otomatis di akun pelanggan', invalidate: INV })
    if (r.ok) return onClose()
    const e = r.error as AppError
    if (e.code === 'SLOT_FULL') setMsg(fullSlotMessage(e.detail, tz, date)); else setErr(e.message)
  }
  return (
    <Modal open onClose={onClose} wide title={title ?? (session ? `Jadwalkan ulang sesi ${session.session_no}` : 'Jadwalkan sesi berikutnya')} description={`${plan.name} — ${plan.customers?.full_name ?? ''}. Dijadwalkan langsung oleh salon, pelanggan tidak perlu booking ulang.`}
      footer={<><Button variant="outline" onClick={onClose}>Nanti saja</Button><Button loading={busy} disabled={!svc || !date || !time || (msg !== null && ov.enabled && ov.reason.trim().length < 3)} onClick={() => void submit()}>Simpan jadwal</Button></>}>
      <div className="space-y-4">
        {err && <Notice tone="danger">{err}</Notice>}
        <div className="grid gap-3 sm:grid-cols-2">
          {!session && <Field label="Layanan"><Select value={svc} onChange={(e) => { setSvc(e.target.value); setEmp('') }}>{(svcs.data ?? []).filter((s) => !planSvc.data?.length || planSvc.data.some((p) => p.service_id === s.id) || s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
          <Field label="Durasi (menit)" hint={chosen ? `Standar ${chosen.duration_min} menit` : undefined}><Input type="number" min={5} step={5} value={dur} placeholder={chosen ? String(chosen.duration_min) : ''} onChange={(e) => setDur(e.target.value)} /></Field>
          <Field label="Tanggal"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Jam"><Input type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label="Therapist"><Select value={emp} onChange={(e) => setEmp(e.target.value)}><option value="">Otomatis (sesuai keahlian)</option>{eligible.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select></Field>
          <Field label="Bed / resource"><Select value={bed} onChange={(e) => setBed(e.target.value)}><option value="">Otomatis (bed kosong)</option>{beds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>
        {slots.data?.open && <div><div className="mb-1.5 text-xs text-muted">Ketersediaan pada tanggal ini (durasi standar) — ketuk untuk memilih jam</div><div className="flex flex-wrap gap-1.5">{slots.data.slots.map((s) => { const t = fmtTime(s.start, tz).replace('.', ':'); return <button key={s.start} onClick={() => setTime(t)} className={`h-8 rounded-md border px-2 text-xs tabular-nums ${time === t ? 'border-brand bg-brand text-brandfg' : s.available ? 'border-line2 hover:bg-brandsoft' : 'border-dashed border-line text-faint line-through'}`}>{t}</button> })}</div></div>}
        {session && <Field label="Alasan perubahan (opsional)"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        {msg && <OverridePanel value={ov} onChange={setOv} message={msg} />}
      </div>
    </Modal>
  )
}

export function SignedImg({ path, className }: { path: string; className?: string }) {
  const q = useQuery({ queryKey: ['signed', path], queryFn: () => signedUrl(path), staleTime: 5 * 60_000 })
  return q.data ? <img src={q.data} alt="Foto treatment" loading="lazy" className={className} /> : <div className={`${className} animate-pulse bg-surface2`} />
}

function PhotoPick({ label, file, onFile }: { label: string; file: File | null; onFile: (f: File | null) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div><input ref={ref} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      <Button variant="outline" size="sm" onClick={() => ref.current?.click()}><ImagePlus className="size-4" />{file ? `${label}: ${file.name.slice(0, 18)}` : label}</Button></div>
  )
}

/** Step 1 of "Selesaikan Sesi": treatment result notes (+ optional before/after photos). Returns whether a next session still needs scheduling. */
export function CompleteSessionModal({ session, onClose, onDone }: { session: Session; onClose: () => void; onDone: (r: { needs_next: boolean; plan_completed: boolean; completed: number; total: number }) => void }) {
  const { salonId } = useSalon(); const { run, busy } = useRunner()
  const [notes, setNotes] = useState(''); const [before, setBefore] = useState<File | null>(null); const [after, setAfter] = useState<File | null>(null)
  return (
    <Modal open onClose={onClose} title={`Selesaikan sesi ${session.session_no}`} description={`${session.treatment_plans?.name ?? ''} — ${session.customers?.full_name ?? ''}`}
      footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={!notes.trim()} onClick={async () => {
        const r = await run(async () => {
          const b = before ? await uploadPrivate(salonId, session.customer_id, before) : null; const a = after ? await uploadPrivate(salonId, session.customer_id, after) : null
          return rpc<{ needs_next: boolean; plan_completed: boolean; completed: number; total: number }>('complete_treatment_session', { p_session: session.id, p_result_notes: notes.trim(), p_before_photo: b, p_after_photo: a })
        }, { ok: 'Sesi diselesaikan', invalidate: INV.concat(['inventory']) })
        if (r.ok) { onClose(); onDone(r.data) }
      }}>Selesaikan Sesi</Button></>}>
      <div className="space-y-3">
        <Field label="Catatan hasil treatment" required hint="Wajib diisi sebelum sesi dapat diselesaikan"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} autoFocus /></Field>
        <div className="flex flex-wrap gap-2"><PhotoPick label="Foto sebelum" file={before} onFile={setBefore} /><PhotoPick label="Foto sesudah" file={after} onFile={setAfter} /></div>
        <p className="text-xs text-muted">Bahan treatment akan dikurangi dari stok saat sesi diselesaikan. Foto disimpan privat dan hanya dapat dilihat salon dan pelanggan terkait.</p>
      </div>
    </Modal>
  )
}
