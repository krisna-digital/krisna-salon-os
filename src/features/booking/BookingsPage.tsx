import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, CheckCheck, CircleDot, Plus, Receipt, UserX, XCircle } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDateTime, fmtTime, durationLabel, rupiah, fmtDate } from '@/lib/format'
import { Async, Badge, Button, Card, DataTable, Empty, Modal, ConfirmModal, PageHeader, StatusBadge, Tabs, type Col, Field, Textarea } from '@/components/ui'
import { WhatsAppButton } from '@/features/shared/parts'
import { useEmployees, useResources } from '@/features/shared/queries'
import { ConfirmBookingModal, NewBookingModal } from './BookingModals'
import type { Appointment, ApptStatus } from '@/types/db'

type Tab = 'pending' | 'upcoming' | 'past'
const STATUSES: Record<Tab, ApptStatus[]> = { pending: ['pending'], upcoming: ['confirmed', 'arrived', 'in_progress'], past: ['completed', 'cancelled', 'no_show'] }
const SOURCE: Record<string, string> = { public_website: 'Website', dashboard: 'Dashboard', walk_in: 'Walk-in', internal_schedule: 'Internal' }
const INV = ['bookings', 'calendar', 'dashboard']

export default function BookingsPage() {
  const { salonId, branchId, tz, salon, isManager } = useSalon(); const { run: act, busy } = useRunner(); const nav = useNavigate()
  const [tab, setTab] = useState<Tab>('pending'); const [sel, setSel] = useState<string | null>(null)
  const [modal, setModal] = useState<'new' | 'confirm' | 'reschedule' | null>(null)
  const [cancel, setCancel] = useState<{ id: string; status: 'cancelled' | 'no_show' } | null>(null); const [reason, setReason] = useState('')
  const emps = useEmployees(); const res = useResources()
  const q = useQuery({
    queryKey: ['bookings', salonId, branchId, tab], refetchInterval: 30_000,
    queryFn: () => {
      let b = supabase.from('appointments').select('*, customers(full_name, phone, user_id), appointment_items(*)').eq('salon_id', salonId).in('status', STATUSES[tab])
        .order('starts_at', { ascending: tab !== 'past' }).limit(150)
      if (branchId !== 'all') b = b.eq('branch_id', branchId)
      return run<Appointment[]>(b)
    },
  })
  const counts = useQuery({
    queryKey: ['bookings', salonId, branchId, 'pending-count'],
    queryFn: async () => { let b = supabase.from('appointments').select('id', { count: 'exact', head: true }).eq('salon_id', salonId).eq('status', 'pending'); if (branchId !== 'all') b = b.eq('branch_id', branchId); return (await b).count ?? 0 },
  })
  const empName = (id: string | null) => emps.data?.find((e) => e.id === id)?.full_name ?? '—'
  const bedName = (id: string | null) => id ? (res.data?.find((r) => r.id === id)?.name ?? '—') : 'Tanpa bed'
  const current = useMemo(() => q.data?.find((a) => a.id === sel) ?? null, [q.data, sel])
  const setStatus = (id: string, status: ApptStatus, why?: string) => act(() => rpc('set_appointment_status', { p_appointment: id, p_status: status, p_reason: why ?? null }), { ok: 'Status diperbarui', invalidate: INV })

  const cols: Col<Appointment>[] = [
    { key: 't', header: 'Waktu', primary: true, cell: (a) => <div><div className="font-medium">{fmtDateTime(a.starts_at ?? a.requested_start, tz)}</div>{a.ends_at && <div className="text-xs text-muted">s/d {fmtTime(a.ends_at, tz)}</div>}</div> },
    { key: 'c', header: 'Pelanggan', cell: (a) => a.customers?.full_name ?? '—' },
    { key: 's', header: 'Layanan', cell: (a) => (a.appointment_items ?? []).map((i) => i.service_name).join(' + ') },
    { key: 'e', header: 'Therapist / Bed', hideMobile: true, cell: (a) => { const i = a.appointment_items?.[0]; return <span className="text-[13px]">{i?.employee_id ? empName(i.employee_id) : '—'} · {i ? bedName(i.resource_id) : '—'}</span> } },
    { key: 'src', header: 'Sumber', hideMobile: true, cell: (a) => <Badge>{SOURCE[a.source]}</Badge> },
    { key: 'st', header: 'Status', cell: (a) => <StatusBadge status={a.status} /> },
  ]
  return (
    <div>
      <PageHeader title="Booking" desc="Konfirmasi permintaan pelanggan dan kelola jadwal treatment" actions={<Button onClick={() => setModal('new')}><Plus className="size-4" />Booking baru</Button>} />
      <Tabs value={tab} onChange={setTab} items={[{ id: 'pending', label: 'Menunggu konfirmasi', count: counts.data }, { id: 'upcoming', label: 'Terjadwal' }, { id: 'past', label: 'Riwayat' }]} />
      <Card><Async q={q}>{(rows) => <DataTable cols={cols} rows={rows} rowKey={(a) => a.id} onRow={(a) => setSel(a.id)} empty={<Empty title={tab === 'pending' ? 'Tidak ada permintaan menunggu' : 'Belum ada data'} />} />}</Async></Card>

      {current && modal === null && (
        <Modal open onClose={() => setSel(null)} title="Detail booking" wide
          footer={<>
            {current.status === 'pending' && <Button onClick={() => setModal('confirm')}><CheckCheck className="size-4" />Konfirmasi</Button>}
            {(current.status === 'pending' || current.status === 'confirmed') && <Button variant="outline" onClick={() => setModal('reschedule')}><CalendarClock className="size-4" />Ubah jadwal</Button>}
            {current.status === 'confirmed' && <Button variant="outline" loading={busy} onClick={() => void setStatus(current.id, 'arrived')}>Tandai tiba</Button>}
            {(current.status === 'confirmed' || current.status === 'arrived') && <Button variant="outline" loading={busy} onClick={() => void setStatus(current.id, 'in_progress')}><CircleDot className="size-4" />Mulai treatment</Button>}
            {current.status === 'in_progress' && <Button loading={busy} onClick={async () => { await setStatus(current.id, 'completed') }}><CheckCheck className="size-4" />Selesaikan</Button>}
            {current.status === 'completed' && <Button onClick={() => nav(`/app/pos?appointment=${current.id}`)}><Receipt className="size-4" />Buat tagihan</Button>}
            {['confirmed', 'arrived'].includes(current.status) && <Button variant="ghost" onClick={() => setCancel({ id: current.id, status: 'no_show' })}><UserX className="size-4" />Tidak hadir</Button>}
            {['pending', 'confirmed', 'arrived'].includes(current.status) && <Button variant="ghost" className="text-danger" onClick={() => setCancel({ id: current.id, status: 'cancelled' })}><XCircle className="size-4" />Batalkan</Button>}
          </>}>
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-base font-semibold">{current.customers?.full_name}</div><div className="text-muted">{current.customers?.phone}</div></div><StatusBadge status={current.status} /></div>
            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-xs text-muted">{current.status === 'pending' ? 'Waktu diminta' : 'Jadwal'}</dt><dd className="font-medium">{fmtDateTime(current.starts_at ?? current.requested_start, tz)}</dd></div>
              <div><dt className="text-xs text-muted">Sumber</dt><dd className="font-medium">{SOURCE[current.source]}</dd></div>
              {current.notes && <div className="col-span-2"><dt className="text-xs text-muted">Catatan pelanggan</dt><dd>{current.notes}</dd></div>}
            </dl>
            <div className="overflow-hidden rounded-lg border border-line">
              {(current.appointment_items ?? []).sort((a, b) => a.sort_order - b.sort_order).map((i) => (
                <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5 last:border-0">
                  <div><div className="font-medium">{i.service_name}</div><div className="text-xs text-muted">{empName(i.employee_id)} · {bedName(i.resource_id)}{!i.resource_id && i.starts_at && <Badge tone="warn" className="ml-1.5">Overbooking</Badge>}</div></div>
                  <div className="text-right text-[13px]"><div>{rupiah(i.price)}</div><div className="text-xs text-muted">Estimasi {durationLabel(i.estimated_duration_min)}{i.final_duration_min ? <> · <b className="text-ink">Final {durationLabel(i.final_duration_min)}</b></> : ''}</div></div>
                </div>))}
            </div>
            <div className="flex flex-wrap gap-2">
              <WhatsAppButton phone={current.customers?.phone} code={current.status === 'pending' ? 'booking_received' : current.status === 'cancelled' ? 'cancelled' : 'booking_confirmed'} label={current.status === 'pending' ? 'WA: booking diterima' : current.status === 'cancelled' ? 'WA: pembatalan' : 'WA: konfirmasi'}
                vars={{ nama: current.customers?.full_name, salon: salon.name, layanan: (current.appointment_items ?? []).map((i) => i.service_name).join(' + '), tanggal: fmtDate(current.starts_at ?? current.requested_start, tz), jam: fmtTime(current.starts_at ?? current.requested_start, tz) }} />
              {['confirmed', 'arrived'].includes(current.status) && <WhatsAppButton phone={current.customers?.phone} code="reminder" label="WA: pengingat" vars={{ nama: current.customers?.full_name, salon: salon.name, layanan: (current.appointment_items ?? []).map((i) => i.service_name).join(' + '), tanggal: fmtDate(current.starts_at, tz), jam: fmtTime(current.starts_at, tz) }} />}
            </div>
            {isManager && <p className="text-xs text-faint">Tombol WhatsApp membuka aplikasi WhatsApp dengan pesan siap kirim (pengiriman manual, bukan otomatis).</p>}
          </div>
        </Modal>)}
      {current && (modal === 'confirm' || modal === 'reschedule') && <ConfirmBookingModal appt={current} mode={modal} onClose={() => setModal(null)} />}
      {modal === 'new' && <NewBookingModal onClose={() => setModal(null)} />}
      <ConfirmModal open={Boolean(cancel)} onClose={() => { setCancel(null); setReason('') }} danger busy={busy} title={cancel?.status === 'no_show' ? 'Tandai tidak hadir?' : 'Batalkan booking?'}
        confirmLabel={cancel?.status === 'no_show' ? 'Tandai tidak hadir' : 'Batalkan booking'}
        text={<div className="space-y-3"><p>Bed dan therapist akan dibebaskan kembali.</p><Field label="Alasan (opsional)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>}
        onConfirm={async () => { if (!cancel) return; const r = await setStatus(cancel.id, cancel.status, reason); if (r.ok) { setCancel(null); setReason(''); setSel(null) } }} />
    </div>
  )
}
