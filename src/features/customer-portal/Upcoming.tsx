import { useState } from 'react'
import { rpc } from '@/lib/supabase'
import { useCustomerSalon } from '@/layouts/CustomerLayout'
import { useRunner } from '@/hooks/useRunner'
import { addDays, fmtDateTime, todayKey, zonedToIso } from '@/lib/format'
import { Async, Button, Card, ConfirmModal, Empty, Field, Input, Modal, Notice, PageHeader, StatusBadge } from '@/components/ui'
import { CUST_KEYS, useMyAppointments, useMyPlans } from './data'
import type { Appointment, Session } from '@/types/db'

export default function Upcoming() {
  const { tz } = useCustomerSalon(); const { run: act, busy } = useRunner(); const ap = useMyAppointments(); const pl = useMyPlans()
  const [cancel, setCancel] = useState<Appointment | null>(null); const [re, setRe] = useState<Appointment | null>(null); const [d, setD] = useState(''); const [t, setT] = useState(''); const [err, setErr] = useState<string | null>(null)
  const [decline, setDecline] = useState<Session | null>(null)
  const now = Date.now(); const upcoming = (ap.data ?? []).filter((a) => ['pending', 'confirmed', 'arrived', 'in_progress'].includes(a.status) && new Date(a.starts_at ?? a.requested_start).getTime() > now - 6 * 3600_000).sort((a, b) => (a.starts_at ?? a.requested_start).localeCompare(b.starts_at ?? b.requested_start))
  return (
    <div>
      <PageHeader title="Jadwal Mendatang" desc="Booking dan sesi program Anda" />
      <h2 className="mb-2 text-sm font-semibold">Booking</h2>
      <Async q={ap} empty={() => !upcoming.length}>{() => <div className="space-y-3">{upcoming.map((a) => <Card key={a.id}><div className="flex flex-wrap items-start justify-between gap-2"><div><div className="font-medium">{(a.appointment_items ?? []).map((i) => i.service_name).join(' + ')}</div><div className="text-[13px] text-muted">{fmtDateTime(a.starts_at ?? a.requested_start, tz)}</div>{a.status === 'pending' && <div className="mt-1 text-xs text-muted">Waktu yang Anda minta. Menunggu konfirmasi salon.</div>}</div><StatusBadge status={a.status} /></div>
        {['pending', 'confirmed'].includes(a.status) && <div className="mt-3 flex gap-2">{a.status === 'pending' && <Button size="sm" variant="outline" onClick={() => { setRe(a); setD(''); setT(''); setErr(null) }}>Ubah jadwal</Button>}<Button size="sm" variant="ghost" className="text-danger" onClick={() => setCancel(a)}>Batalkan</Button></div>}</Card>)}</div>}</Async>
      {!upcoming.length && !ap.isLoading && <Empty title="Belum ada booking mendatang" />}
      <h2 className="mb-2 mt-6 text-sm font-semibold">Sesi program</h2>
      <Async q={pl}>{({ plans, sessions }) => { const up = sessions.filter((s) => ['scheduled', 'confirmed'].includes(s.status) && s.starts_at); return up.length ? <div className="space-y-3">{up.map((s) => <Card key={s.id}><div className="flex flex-wrap items-start justify-between gap-2"><div><div className="font-medium">{plans.find((p) => p.id === s.plan_id)?.name} · Sesi {s.session_no}</div><div className="text-[13px] text-muted">{s.service_name} · {fmtDateTime(s.starts_at, tz)}</div><div className="mt-1 text-xs text-brand">Dijadwalkan oleh pihak salon — tidak perlu booking ulang</div></div><StatusBadge status={s.status} /></div>
        {s.customer_confirmation_status === 'pending' && <div className="mt-3 flex gap-2"><Button size="sm" loading={busy} onClick={() => void act(() => rpc('customer_respond_session', { p_session: s.id, p_confirm: true }), { ok: 'Terima kasih, jadwal dikonfirmasi', invalidate: CUST_KEYS })}>Konfirmasi hadir</Button><Button size="sm" variant="outline" onClick={() => setDecline(s)}>Tidak bisa hadir</Button></div>}
        {s.customer_confirmation_status === 'confirmed' && <p className="mt-2 text-xs text-ok">Anda sudah mengonfirmasi kehadiran.</p>}{s.customer_confirmation_status === 'declined' && <p className="mt-2 text-xs text-danger">Anda memberi tahu tidak bisa hadir. Salon akan menghubungi untuk jadwal baru.</p>}</Card>)}</div> : <Empty title="Belum ada sesi terjadwal" hint="Sesi berikutnya akan muncul di sini setelah dijadwalkan salon." /> }}</Async>
      <ConfirmModal open={Boolean(cancel)} onClose={() => setCancel(null)} danger busy={busy} title="Batalkan booking?" text="Pembatalan mengikuti kebijakan salon." onConfirm={async () => { const r = await act(() => rpc('cancel_my_appointment', { p_appointment: cancel!.id, p_reason: null }), { ok: 'Booking dibatalkan', invalidate: CUST_KEYS }); if (r.ok) setCancel(null) }} />
      <ConfirmModal open={Boolean(decline)} onClose={() => setDecline(null)} busy={busy} title="Tidak bisa hadir?" text="Salon akan diberi tahu dan menghubungi Anda untuk menjadwalkan ulang." onConfirm={async () => { const r = await act(() => rpc('customer_respond_session', { p_session: decline!.id, p_confirm: false }), { ok: 'Pemberitahuan terkirim ke salon', invalidate: CUST_KEYS }); if (r.ok) setDecline(null) }} />
      {re && <Modal open onClose={() => setRe(null)} title="Ubah jadwal booking" description="Hanya booking yang belum dikonfirmasi. Salon tetap akan mengonfirmasi ulang." footer={<><Button variant="outline" onClick={() => setRe(null)}>Batal</Button><Button loading={busy} disabled={!d || !t} onClick={async () => { setErr(null); const r = await act(() => rpc('reschedule_my_pending_booking', { p_appointment: re.id, p_new_start: zonedToIso(d, t, tz) }), { silent: true, ok: 'Jadwal diubah', invalidate: CUST_KEYS }); if (r.ok) setRe(null); else setErr((r.error as Error).message) }}>Simpan</Button></>}>
        <div className="grid grid-cols-2 gap-3">{err && <Notice tone="danger" className="col-span-2">{err}</Notice>}<Field label="Tanggal"><Input type="date" min={todayKey(tz)} max={addDays(todayKey(tz), 90)} value={d} onChange={(e) => setD(e.target.value)} /></Field><Field label="Jam"><Input type="time" step={900} value={t} onChange={(e) => setT(e.target.value)} /></Field></div></Modal>}
    </div>
  )
}
