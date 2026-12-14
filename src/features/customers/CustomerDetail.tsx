import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Link2, Pencil, Plus, Tag } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDate, fmtDateTime, rupiah } from '@/lib/format'
import { Async, Badge, Button, Card, CardHeader, DataTable, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Stat, StatusBadge, Tabs, Textarea, type Col } from '@/components/ui'
import { WhatsAppButton } from '@/features/shared/parts'
import { NewBookingModal } from '@/features/booking/BookingModals'
import type { Appointment, Customer, Plan, Session, Transaction } from '@/types/db'
import { CustomerFormModal } from './CustomersPage'

type Tab = 'summary' | 'visits' | 'treatment' | 'tx' | 'notes'
export default function CustomerDetail() {
  const { id } = useParams(); const nav = useNavigate(); const { salonId, tz, salon, isFrontdesk } = useSalon(); const { run: act, busy } = useRunner()
  const [tab, setTab] = useState<Tab>('summary'); const [edit, setEdit] = useState(false); const [book, setBook] = useState(false); const [link, setLink] = useState(false); const [email, setEmail] = useState(''); const [note, setNote] = useState('')
  const c = useQuery({ queryKey: ['customer', id], queryFn: () => run<Customer>(supabase.from('customers').select('*').eq('id', id!).eq('salon_id', salonId).single()) })
  const appts = useQuery({ queryKey: ['customer', id, 'appts'], queryFn: () => run<Appointment[]>(supabase.from('appointments').select('*, appointment_items(*)').eq('customer_id', id!).order('starts_at', { ascending: false }).limit(100)) })
  const plans = useQuery({ queryKey: ['customer', id, 'plans'], queryFn: () => run<Plan[]>(supabase.from('treatment_plans').select('*').eq('customer_id', id!).order('created_at', { ascending: false })) })
  const sessions = useQuery({ queryKey: ['customer', id, 'sessions'], queryFn: () => run<Session[]>(supabase.from('treatment_sessions').select('*, treatment_plans(name, total_sessions, completed_sessions)').eq('customer_id', id!).order('starts_at', { ascending: false })) })
  const txs = useQuery({ queryKey: ['customer', id, 'tx'], enabled: isFrontdesk, queryFn: () => run<Transaction[]>(supabase.from('transactions').select('*').eq('customer_id', id!).order('created_at', { ascending: false }).limit(100)) })
  const notes = useQuery({ queryKey: ['customer', id, 'notes'], enabled: isFrontdesk, queryFn: () => run<{ id: string; note: string; created_at: string }[]>(supabase.from('customer_notes').select('*').eq('customer_id', id!).order('created_at', { ascending: false })) })
  const tags = useQuery({ queryKey: ['customer-tags', salonId], enabled: isFrontdesk, queryFn: () => run<{ id: string; name: string }[]>(supabase.from('customer_tags').select('id, name').eq('salon_id', salonId).order('name')) })
  const assigned = useQuery({ queryKey: ['customer', id, 'tags'], enabled: isFrontdesk, queryFn: () => run<{ tag_id: string }[]>(supabase.from('customer_tag_assignments').select('tag_id').eq('customer_id', id!)) })
  const [newTag, setNewTag] = useState('')

  if (c.isLoading) return <Loading />
  if (c.error || !c.data) return <ErrorBox error={c.error ?? new Error('Pelanggan tidak ditemukan')} />
  const cu = c.data
  const spent = (txs.data ?? []).reduce((a, t) => a + Number(t.paid_amount) - Number(t.refunded_amount), 0)
  const next = (sessions.data ?? []).filter((s) => ['scheduled', 'confirmed'].includes(s.status) && s.starts_at && new Date(s.starts_at) > new Date()).sort((a, b) => a.starts_at!.localeCompare(b.starts_at!))[0]
  const tabs = isFrontdesk ? [{ id: 'summary' as Tab, label: 'Ringkasan' }, { id: 'visits' as Tab, label: 'Kunjungan' }, { id: 'treatment' as Tab, label: 'Treatment & program' }, { id: 'tx' as Tab, label: 'Transaksi' }, { id: 'notes' as Tab, label: 'Catatan & tag' }] : [{ id: 'summary' as Tab, label: 'Ringkasan' }, { id: 'visits' as Tab, label: 'Kunjungan' }, { id: 'treatment' as Tab, label: 'Treatment & program' }]
  const apptCols: Col<Appointment>[] = [
    { key: 't', header: 'Waktu', primary: true, cell: (a) => fmtDateTime(a.starts_at ?? a.requested_start, tz) }, { key: 's', header: 'Layanan', cell: (a) => (a.appointment_items ?? []).map((i) => i.service_name).join(' + ') }, { key: 'st', header: 'Status', cell: (a) => <StatusBadge status={a.status} /> }]
  const txCols: Col<Transaction>[] = [
    { key: 'n', header: 'No.', primary: true, cell: (t) => t.number }, { key: 'd', header: 'Tanggal', cell: (t) => fmtDate(t.created_at, tz) }, { key: 'to', header: 'Total', cell: (t) => rupiah(t.total) }, { key: 'p', header: 'Dibayar', cell: (t) => rupiah(t.paid_amount) }, { key: 's', header: 'Status', cell: (t) => <Badge tone={t.payment_status === 'paid' ? 'ok' : t.payment_status === 'partial' ? 'warn' : 'neutral'}>{t.payment_status}</Badge> }]

  return (
    <div>
      <button onClick={() => nav(-1)} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-ink"><ArrowLeft className="size-4" />Kembali</button>
      <PageHeader title={cu.full_name} desc={`${cu.phone}${cu.email ? ' · ' + cu.email : ''}`}
        actions={<>{isFrontdesk && <><Button variant="outline" onClick={() => setEdit(true)}><Pencil className="size-4" />Ubah</Button><Button onClick={() => setBook(true)}><Plus className="size-4" />Booking</Button><Link to={`/app/programs?customer=${cu.id}`}><Button variant="outline">Program baru</Button></Link></>}
          <WhatsAppButton phone={cu.phone} code="reminder" size="md" label="WhatsApp" vars={{ nama: cu.full_name, salon: salon.name, layanan: '', tanggal: next ? fmtDate(next.starts_at, tz) : '', jam: '' }} /></>} />
      <Tabs value={tab} onChange={setTab} items={tabs} />
      {tab === 'summary' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="grid grid-cols-2 gap-3 lg:col-span-3 lg:grid-cols-4">
            <Stat label="Total belanja" value={isFrontdesk ? rupiah(spent) : '—'} />
            <Stat label="Kunjungan" value={(appts.data ?? []).filter((a) => a.status === 'completed').length} />
            <Stat label="Program aktif" value={(plans.data ?? []).filter((p) => p.status === 'active').length} />
            <Stat label="Jadwal berikutnya" value={next ? fmtDate(next.starts_at, tz) : '—'} sub={next ? next.service_name : undefined} />
          </div>
          <Card className="lg:col-span-2"><CardHeader title="Profil" /><dl className="grid gap-3 p-4 text-sm sm:grid-cols-2">
            {[['Tanggal lahir', cu.birth_date ? fmtDate(cu.birth_date, 'UTC') : '—'], ['Jenis kelamin', cu.gender ?? '—'], ['Alamat', cu.address ?? '—'], ['Akun online', cu.user_id ? 'Terhubung' : 'Belum ada akun'], ['Verifikasi HP', cu.phone_verified_at ? 'Terverifikasi' : 'Belum']].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            <div className="sm:col-span-2"><dt className="text-xs text-muted">Preferensi</dt><dd>{cu.preferences || '—'}</dd></div></dl>
            {isFrontdesk && !cu.user_id && <div className="border-t border-line p-4"><Button size="sm" variant="outline" onClick={() => setLink(true)}><Link2 className="size-4" />Tautkan ke akun pelanggan</Button></div>}</Card>
        </div>)}
      {tab === 'visits' && <Card><Async q={appts}>{(r) => <DataTable cols={apptCols} rows={r} rowKey={(a) => a.id} />}</Async></Card>}
      {tab === 'treatment' && (
        <div className="space-y-4">
          <Card><CardHeader title="Program treatment" /><Async q={plans} empty={(p) => !p.length}>{(r) => <ul className="divide-y divide-line">{r.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3"><div><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.completed_sessions} dari {p.total_sessions} sesi selesai</div></div><Badge tone={p.status === 'active' ? 'ok' : 'neutral'}>{p.status}</Badge></li>)}</ul>}</Async></Card>
          <Card><CardHeader title="Riwayat sesi" /><Async q={sessions} empty={(p) => !p.length}>{(r) => <ul className="divide-y divide-line">{r.map((s) => <li key={s.id} className="px-4 py-3"><div className="flex items-center justify-between gap-2"><div><div className="font-medium">{s.treatment_plans?.name} · sesi {s.session_no}</div><div className="text-xs text-muted">{fmtDateTime(s.starts_at, tz)}</div></div><StatusBadge status={s.status} /></div>{s.result_notes && <p className="mt-1 text-[13px] text-muted">Hasil: {s.result_notes}</p>}</li>)}</ul>}</Async></Card>
        </div>)}
      {tab === 'tx' && <Card><Async q={txs}>{(r) => <DataTable cols={txCols} rows={r} rowKey={(t) => t.id} />}</Async></Card>}
      {tab === 'notes' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><CardHeader title="Catatan internal" /><div className="space-y-3 p-4"><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tulis catatan internal (tidak terlihat pelanggan)…" /><Button size="sm" loading={busy} disabled={!note.trim()} onClick={async () => { const r = await act(() => run<null>(supabase.from('customer_notes').insert({ salon_id: salonId, customer_id: cu.id, note: note.trim() })), { ok: 'Catatan disimpan', invalidate: ['customer'] }); if (r.ok) setNote('') }}>Simpan catatan</Button></div>
            <Async q={notes} empty={(n) => !n.length}>{(r) => <ul className="divide-y divide-line border-t border-line">{r.map((n) => <li key={n.id} className="px-4 py-3 text-sm"><p>{n.note}</p><p className="mt-1 text-[11px] text-faint">{fmtDateTime(n.created_at, tz)}</p></li>)}</ul>}</Async></Card>
          <Card><CardHeader title="Tag pelanggan" /><div className="space-y-3 p-4">
            <div className="flex flex-wrap gap-2">{(tags.data ?? []).map((t) => { const on = (assigned.data ?? []).some((a) => a.tag_id === t.id); return <button key={t.id} onClick={() => void act(() => on ? run<null>(supabase.from('customer_tag_assignments').delete().eq('customer_id', cu.id).eq('tag_id', t.id)) : run<null>(supabase.from('customer_tag_assignments').insert({ salon_id: salonId, customer_id: cu.id, tag_id: t.id })), { invalidate: ['customer', 'customers'] })} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[13px] ${on ? 'border-brand bg-brandsoft text-brand' : 'border-line2 text-muted'}`}><Tag className="size-3" />{t.name}</button> })}{!tags.data?.length && <Empty title="Belum ada tag" />}</div>
            <div className="flex gap-2"><Input placeholder="Tag baru (mis. VIP)" value={newTag} onChange={(e) => setNewTag(e.target.value)} /><Button variant="outline" disabled={!newTag.trim()} onClick={async () => { const r = await act(() => run<null>(supabase.from('customer_tags').insert({ salon_id: salonId, name: newTag.trim() })), { ok: 'Tag ditambahkan', invalidate: ['customer-tags'] }); if (r.ok) setNewTag('') }}>Tambah</Button></div></div></Card>
        </div>)}
      {edit && <CustomerFormModal initial={cu} onClose={() => setEdit(false)} />}
      {book && <NewBookingModal presetCustomer={cu.id} onClose={() => setBook(false)} />}
      <Modal open={link} onClose={() => setLink(false)} title="Tautkan akun pelanggan" description="Masukkan email akun yang sudah terdaftar. Riwayat dan jadwal akan muncul di akun tersebut."
        footer={<><Button variant="outline" onClick={() => setLink(false)}>Batal</Button><Button loading={busy} disabled={!email.includes('@')} onClick={async () => { const r = await act(() => rpc('staff_link_customer_account', { p_customer: cu.id, p_email: email }), { ok: 'Akun ditautkan', invalidate: ['customer', 'customers'] }); if (r.ok) setLink(false) }}>Tautkan</Button></>}>
        <Field label="Email akun pelanggan"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field></Modal>
    </div>
  )
}
