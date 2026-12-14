import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { rpc } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { AppError } from '@/lib/errors'
import { dateKey, durationLabel, fmtTime, minutesOfDay, hhmm, todayKey, zonedToIso, rupiah } from '@/lib/format'
import { fullSlotMessage } from '@/lib/slots'
import { Button, Field, Input, Modal, Notice, Select, Textarea } from '@/components/ui'
import { cn } from '@/lib/cn'
import { CustomerPicker, OverridePanel, initialOverride, overridePayload, type OverrideState } from '@/features/shared/parts'
import { useEmployees, useResources, useServices, useSkills } from '@/features/shared/queries'
import type { Appointment, BookingSource, SlotInfo } from '@/types/db'

const INVALIDATE = ['bookings', 'calendar', 'dashboard', 'customers']

interface Row { id: string; service_id: string; name: string; duration: number; employee: string }

/** Confirm a pending request (set final duration / therapist / bed) or reschedule an existing booking. Server re-validates everything. */
export function ConfirmBookingModal({ appt, mode, onClose }: { appt: Appointment; mode: 'confirm' | 'reschedule'; onClose: () => void }) {
  const { salonId, tz } = useSalon(); const { run, busy } = useRunner()
  const emps = useEmployees(true); const skills = useSkills(); const res = useResources()
  const items = useMemo(() => [...(appt.appointment_items ?? [])].sort((a, b) => a.sort_order - b.sort_order), [appt])
  const base = appt.starts_at ?? appt.requested_start
  const [date, setDate] = useState(dateKey(base, tz)); const [time, setTime] = useState(hhmm(minutesOfDay(base, tz)))
  const [rows, setRows] = useState<Row[]>(() => items.map((i) => ({ id: i.id, service_id: i.service_id, name: i.service_name, duration: i.final_duration_min ?? i.estimated_duration_min, employee: i.employee_id ?? '' })))
  const [bed, setBed] = useState(items[0]?.resource_id ?? ''); const [ov, setOv] = useState<OverrideState>(initialOverride); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null)
  const total = rows.reduce((a, r) => a + (Number(r.duration) || 0), 0)
  const startMin = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)); const endLabel = hhmm((startMin + total) % 1440)
  const beds = (res.data ?? []).filter((r) => r.kind === 'bed' && r.is_active && r.branch_id === appt.branch_id)

  async function submit() {
    setErr(null)
    const start = zonedToIso(date, time, tz)
    const specs = rows.map((r) => ({ item_id: r.id, duration_min: Number(r.duration), employee_id: r.employee || null }))
    const fn = mode === 'confirm'
      ? () => rpc('confirm_appointment', { p_appointment: appt.id, p_specs: specs, p_override: overridePayload(ov), p_start: start, p_resource: bed || null })
      : () => rpc('reschedule_appointment', { p_appointment: appt.id, p_new_start: start, p_specs: specs, p_override: overridePayload(ov), p_resource: bed || null })
    const r = await run(fn, { silent: true, ok: mode === 'confirm' ? 'Booking dikonfirmasi' : 'Jadwal diperbarui', invalidate: INVALIDATE })
    if (r.ok) return onClose()
    const e = r.error as AppError
    if (e.code === 'SLOT_FULL') setMsg(fullSlotMessage(e.detail, tz, date)); else setErr(e.message)
  }
  return (
    <Modal open onClose={onClose} wide title={mode === 'confirm' ? 'Konfirmasi booking' : 'Ubah jadwal booking'} description={`${appt.customers?.full_name ?? ''} — tentukan durasi final, therapist, dan bed`}
      footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} onClick={() => void submit()} disabled={total < 5 || (msg !== null && ov.enabled && ov.reason.trim().length < 3)}>{mode === 'confirm' ? 'Konfirmasi & alokasikan' : 'Simpan jadwal'}</Button></>}>
      <div className="space-y-4">
        {err && <Notice tone="danger">{err}</Notice>}
        <div className="grid grid-cols-2 gap-3"><Field label="Tanggal"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Jam mulai"><Input type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} /></Field></div>
        <div className="space-y-2">
          {rows.map((r, i) => {
            const orig = items[i]; const eligible = (emps.data ?? []).filter((e) => (skills.data?.bySvc[r.service_id] ?? []).includes(e.id))
            return (
              <div key={r.id} className="rounded-lg border border-line p-3">
                <div className="flex items-center justify-between text-sm"><b>{r.name}</b><span className="text-xs text-muted">Estimasi {durationLabel(orig.estimated_duration_min)}</span></div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Field label="Durasi final (menit)"><Input type="number" min={5} max={720} step={5} value={r.duration} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, duration: Number(e.target.value) } : x))} /></Field>
                  <Field label="Therapist"><Select value={r.employee} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, employee: e.target.value } : x))}><option value="">Otomatis (sesuai keahlian & jadwal)</option>{eligible.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select></Field>
                </div>
              </div>)
          })}
        </div>
        <Field label="Bed"><Select value={bed} onChange={(e) => setBed(e.target.value)}><option value="">Otomatis (bed kosong)</option>{beds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        <div className="rounded-lg bg-surface2 px-3 py-2 text-[13px]">Total durasi <b>{durationLabel(total)}</b> · dialokasikan <b>{time.replace(':', '.')}–{endLabel.replace(':', '.')}</b></div>
        {msg && <OverridePanel value={ov} onChange={setOv} message={msg} />}
        <input type="hidden" value={salonId} readOnly />
      </div>
    </Modal>
  )
}

interface SvcRow { service_id: string; duration: string; employee: string }
export function NewBookingModal({ onClose, presetCustomer }: { onClose: () => void; presetCustomer?: string }) {
  const { salonId, salon, tz, branches, defaultBranchId } = useSalon(); const { run, busy } = useRunner()
  const svcs = useServices(true); const emps = useEmployees(true); const skills = useSkills(); const res = useResources()
  const [customer, setCustomer] = useState<string | null>(presetCustomer ?? null); const [branch, setBranch] = useState(defaultBranchId)
  const [source, setSource] = useState<BookingSource>('walk_in'); const [rows, setRows] = useState<SvcRow[]>([{ service_id: '', duration: '', employee: '' }])
  const [date, setDate] = useState(todayKey(tz)); const [time, setTime] = useState(''); const [bed, setBed] = useState(''); const [notes, setNotes] = useState('')
  const [ov, setOv] = useState<OverrideState>(initialOverride); const [msg, setMsg] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null)
  const ids = rows.map((r) => r.service_id).filter(Boolean)
  const slots = useQuery({
    queryKey: ['slots-staff', salon.slug, branch, date, ids.join(',')], enabled: ids.length > 0 && Boolean(branch),
    queryFn: () => rpc<{ open: boolean; slots: SlotInfo[] }>('get_public_slots', { p_slug: salon.slug, p_branch: branch, p_date: date, p_service_ids: ids }),
  })
  useEffect(() => { setMsg(null) }, [date, time, ids.join(',')])  // eslint-disable-line react-hooks/exhaustive-deps
  const beds = (res.data ?? []).filter((r) => r.kind === 'bed' && r.is_active && r.branch_id === branch)

  async function submit() {
    setErr(null)
    const items = rows.filter((r) => r.service_id).map((r) => ({ service_id: r.service_id, duration_min: r.duration ? Number(r.duration) : undefined, employee_id: r.employee || undefined }))
    const r = await run(() => rpc('staff_create_booking', { p_salon: salonId, p_branch: branch, p_customer: customer, p_source: source, p_start: zonedToIso(date, time, tz), p_items: items, p_override: overridePayload(ov), p_notes: notes || null, p_resource: bed || null }),
      { silent: true, ok: 'Booking dibuat dan dikonfirmasi', invalidate: INVALIDATE })
    if (r.ok) return onClose()
    const e = r.error as AppError
    if (e.code === 'SLOT_FULL') setMsg(fullSlotMessage(e.detail, tz, date)); else setErr(e.message)
  }
  const ready = Boolean(customer && branch && ids.length && time)
  return (
    <Modal open onClose={onClose} wide title="Booking baru" description="Dibuat langsung oleh salon (walk-in / penjadwalan internal) dan otomatis berstatus dikonfirmasi."
      footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={!ready || (msg !== null && ov.enabled && ov.reason.trim().length < 3)} onClick={() => void submit()}>Simpan booking</Button></>}>
      <div className="space-y-4">
        {err && <Notice tone="danger">{err}</Notice>}
        <CustomerPicker value={customer} onChange={(id) => setCustomer(id)} />
        <div className="grid gap-3 sm:grid-cols-2">
          {branches.length > 1 && <Field label="Cabang"><Select value={branch} onChange={(e) => { setBranch(e.target.value); setBed('') }}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}
          <Field label="Sumber"><Select value={source} onChange={(e) => setSource(e.target.value as BookingSource)}><option value="walk_in">Walk-in</option><option value="dashboard">Dashboard admin</option><option value="internal_schedule">Penjadwalan internal</option></Select></Field>
        </div>
        <div className="space-y-2">
          <div className="text-[13px] font-medium">Layanan (1–3)</div>
          {rows.map((r, i) => {
            const eligible = (emps.data ?? []).filter((e) => (skills.data?.bySvc[r.service_id] ?? []).includes(e.id))
            const svc = svcs.data?.find((s) => s.id === r.service_id)
            return (
              <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_6rem_1fr_auto]">
                <Select value={r.service_id} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, service_id: e.target.value, employee: '', duration: '' } : x))} aria-label="Layanan"><option value="">Pilih layanan…</option>{(svcs.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} — {rupiah(s.price)}</option>)}</Select>
                <Input type="number" min={5} step={5} placeholder={svc ? String(svc.duration_min) : 'Menit'} value={r.duration} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, duration: e.target.value } : x))} aria-label="Durasi menit" />
                <Select value={r.employee} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, employee: e.target.value } : x))} aria-label="Therapist"><option value="">Therapist otomatis</option>{eligible.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select>
                {rows.length > 1 && <Button variant="ghost" size="icon" aria-label="Hapus layanan" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>}
              </div>)
          })}
          {rows.length < 3 && <Button size="sm" variant="outline" onClick={() => setRows([...rows, { service_id: '', duration: '', employee: '' }])}><Plus className="size-4" />Tambah layanan</Button>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Tanggal"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Jam mulai"><Input type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} /></Field></div>
        {ids.length > 0 && slots.data && (
          <div><div className="mb-1.5 text-xs text-muted">Ketersediaan (durasi standar layanan) — ketuk untuk memilih jam</div>
            {!slots.data.open ? <Notice tone="warn">Salon tutup pada tanggal ini.</Notice> : (
              <div className="flex flex-wrap gap-1.5">{slots.data.slots.map((s) => { const t = fmtTime(s.start, tz).replace('.', ':'); return <button key={s.start} onClick={() => setTime(t)} className={cn('h-8 rounded-md border px-2 text-xs tabular-nums', time === t ? 'border-brand bg-brand text-brandfg' : s.available ? 'border-line2 hover:bg-brandsoft' : 'border-dashed border-line text-faint line-through')}>{t}</button> })}</div>)}</div>)}
        <Field label="Bed (opsional)"><Select value={bed} onChange={(e) => setBed(e.target.value)}><option value="">Otomatis (bed kosong)</option>{beds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        <Field label="Catatan"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} /></Field>
        {msg && <OverridePanel value={ov} onChange={setOv} message={msg} />}
      </div>
    </Modal>
  )
}
