import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDateTime, zonedToIso } from '@/lib/format'
import { Async, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Switch, Tabs } from '@/components/ui'
import { useResources } from '@/features/shared/queries'
import type { Branch } from '@/types/db'

const KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
const LABEL: Record<string, string> = { mon: 'Senin', tue: 'Selasa', wed: 'Rabu', thu: 'Kamis', fri: 'Jumat', sat: 'Sabtu', sun: 'Minggu' }
interface BS { min_notice_minutes: number; max_days_ahead: number; cancellation_hours: number; slot_step_minutes: number; auto_confirm: boolean; allow_public_booking: boolean }
const DEF_BS: BS = { min_notice_minutes: 60, max_days_ahead: 60, cancellation_hours: 12, slot_step_minutes: 30, auto_confirm: false, allow_public_booking: true }

function BranchModal({ branch, onClose }: { branch?: Branch; onClose: () => void }) {
  const { salonId, tz, refreshSalon } = useSalon(); const { run: act, busy } = useRunner(); const resources = useResources()
  const [tab, setTab] = useState<'info' | 'hours' | 'beds' | 'booking' | 'blackout'>('info')
  const [f, setF] = useState({ name: branch?.name ?? '', address: branch?.address ?? '', phone: branch?.phone ?? '', active: branch?.is_active ?? true })
  const [hours, setHours] = useState<Branch['open_hours']>(branch?.open_hours ?? Object.fromEntries(KEYS.map((k) => [k, ['09:00', '20:00']])))
  const bs = useQuery({ queryKey: ['booking_settings', branch?.id], enabled: Boolean(branch), queryFn: async () => (await run<BS[]>(supabase.from('booking_settings').select('*').eq('branch_id', branch!.id)))[0] ?? DEF_BS })
  const [b, setB] = useState<BS | null>(null); const cur = b ?? bs.data ?? DEF_BS
  const bo = useQuery({ queryKey: ['blackouts', branch?.id], enabled: Boolean(branch), queryFn: () => run<{ id: string; during: string; reason: string | null; resource_id: string | null }[]>(supabase.from('booking_blackouts').select('id, during, reason, resource_id').eq('branch_id', branch!.id).order('created_at', { ascending: false }).limit(50)) })
  const [nb, setNb] = useState('Bed 4'); const [bk, setBk] = useState({ date: '', from: '09:00', to: '12:00', reason: '', resource: '' })
  const beds = (resources.data ?? []).filter((r) => r.branch_id === branch?.id)
  const saveBranch = () => act(async () => {
    const row = { salon_id: salonId, name: f.name.trim(), address: f.address || null, phone: f.phone || null, is_active: f.active, open_hours: hours }
    if (branch) await run(supabase.from('branches').update(row).eq('id', branch.id))
    else { const nb2 = await run<{ id: string }>(supabase.from('branches').insert(row).select('id').single()); await run(supabase.from('booking_settings').upsert({ salon_id: salonId, branch_id: nb2.id, ...DEF_BS }, { onConflict: 'branch_id' })) }
  }, { ok: 'Cabang disimpan', invalidate: ['branches'] })
  return (
    <Modal open onClose={onClose} wide title={branch ? branch.name : 'Cabang baru'}
      footer={tab === 'info' || tab === 'hours' ? <><Button variant="outline" onClick={onClose}>Tutup</Button><Button loading={busy} disabled={f.name.trim().length < 2} onClick={async () => { const r = await saveBranch(); if (r.ok) { refreshSalon(); if (!branch) onClose() } }}>Simpan</Button></> : <Button variant="outline" onClick={onClose}>Tutup</Button>}>
      <Tabs value={tab} onChange={setTab} items={[{ id: 'info', label: 'Info' }, { id: 'hours', label: 'Jam buka' }, ...(branch ? [{ id: 'beds' as const, label: 'Bed & fasilitas' }, { id: 'booking' as const, label: 'Aturan booking' }, { id: 'blackout' as const, label: 'Blokir jadwal' }] : [])]} />
      {tab === 'info' && <div className="space-y-3"><Field label="Nama cabang" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Alamat"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field><Field label="Telepon"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field><Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Cabang aktif" /></div>}
      {tab === 'hours' && <ul className="space-y-2">{KEYS.map((k) => { const h = hours[k]; return <li key={k} className="flex flex-wrap items-center gap-2"><span className="w-20 text-sm">{LABEL[k]}</span><Switch checked={Boolean(h)} onChange={(v) => setHours({ ...hours, [k]: v ? ['09:00', '20:00'] : null })} label={h ? 'Buka' : 'Tutup'} />{h && <><Input aria-label="Buka" className="w-28" type="time" value={h[0]} onChange={(e) => setHours({ ...hours, [k]: [e.target.value, h[1]] })} /><span>–</span><Input aria-label="Tutup" className="w-28" type="time" value={h[1]} onChange={(e) => setHours({ ...hours, [k]: [h[0], e.target.value] })} /></>}</li> })}</ul>}
      {tab === 'beds' && branch && <div className="space-y-3"><p className="text-[13px] text-muted">Kapasitas normal adalah jumlah bed aktif. Fasilitas alternatif hanya dipakai lewat override staf berizin.</p>
        <ul className="divide-y divide-line rounded-lg border border-line">{beds.map((r) => <li key={r.id} className="flex items-center justify-between px-3 py-2 text-sm"><span>{r.name} <Badge className="ml-1">{r.kind === 'bed' ? 'Bed' : 'Alternatif'}</Badge></span><Switch checked={r.is_active} label="Aktif" onChange={(v) => void act(() => run(supabase.from('salon_resources').update({ is_active: v }).eq('id', r.id)), { invalidate: ['resources'] })} /></li>)}</ul>
        <div className="flex gap-2"><Input value={nb} onChange={(e) => setNb(e.target.value)} aria-label="Nama bed" /><Button variant="outline" loading={busy} disabled={!nb.trim()} onClick={() => void act(() => run(supabase.from('salon_resources').insert({ salon_id: salonId, branch_id: branch.id, name: nb.trim(), kind: 'bed' })), { ok: 'Bed ditambahkan', invalidate: ['resources'] })}><Plus className="size-4" />Bed</Button><Button variant="outline" loading={busy} disabled={!nb.trim()} onClick={() => void act(() => run(supabase.from('salon_resources').insert({ salon_id: salonId, branch_id: branch.id, name: nb.trim(), kind: 'alternative' })), { ok: 'Fasilitas alternatif ditambahkan', invalidate: ['resources'] })}><Plus className="size-4" />Alternatif</Button></div></div>}
      {tab === 'booking' && branch && <Async q={bs}>{() => <div className="space-y-3"><div className="grid gap-3 sm:grid-cols-2">
        <Field label="Minimal pemesanan sebelum (menit)"><Input type="number" min={0} value={cur.min_notice_minutes} onChange={(e) => setB({ ...cur, min_notice_minutes: Number(e.target.value) })} /></Field>
        <Field label="Maksimal hari ke depan"><Input type="number" min={1} value={cur.max_days_ahead} onChange={(e) => setB({ ...cur, max_days_ahead: Number(e.target.value) })} /></Field>
        <Field label="Batas pembatalan (jam sebelum)"><Input type="number" min={0} value={cur.cancellation_hours} onChange={(e) => setB({ ...cur, cancellation_hours: Number(e.target.value) })} /></Field>
        <Field label="Interval slot"><Select value={cur.slot_step_minutes} onChange={(e) => setB({ ...cur, slot_step_minutes: Number(e.target.value) })}>{[5, 10, 15, 20, 30, 60].map((m) => <option key={m} value={m}>{m} menit</option>)}</Select></Field></div>
        <Switch checked={cur.allow_public_booking} onChange={(v) => setB({ ...cur, allow_public_booking: v })} label="Terima booking dari halaman publik" />
        <Switch checked={cur.auto_confirm} onChange={(v) => setB({ ...cur, auto_confirm: v })} label="Konfirmasi otomatis (tidak disarankan: durasi final tetap ditetapkan staf)" />
        <Button loading={busy} onClick={() => void act(() => run(supabase.from('booking_settings').upsert({ salon_id: salonId, branch_id: branch.id, ...cur }, { onConflict: 'branch_id' })), { ok: 'Aturan booking disimpan', invalidate: ['booking_settings'] })}>Simpan aturan</Button></div>}</Async>}
      {tab === 'blackout' && branch && <div className="space-y-3"><p className="text-[13px] text-muted">Blokir bed atau seluruh cabang pada waktu tertentu (libur, perawatan).</p>
        <Async q={bo}>{(rows) => <ul className="divide-y divide-line rounded-lg border border-line">{!rows.length && <li className="px-3 py-2 text-sm text-muted">Belum ada blokir.</li>}{rows.map((r) => { const m = /[[(]"?([^",]+)"?,"?([^",\])]+)/.exec(r.during); return <li key={r.id} className="flex items-center justify-between px-3 py-2 text-sm"><span>{m ? `${fmtDateTime(new Date(m[1]!.replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString(), tz)} → ${fmtDateTime(new Date(m[2]!.replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString(), tz)}` : r.during} · {r.resource_id ? resources.data?.find((x) => x.id === r.resource_id)?.name : 'Seluruh cabang'}{r.reason ? ` · ${r.reason}` : ''}</span><Button size="sm" variant="ghost" aria-label="Hapus" onClick={() => void act(() => run(supabase.from('booking_blackouts').delete().eq('id', r.id)), { invalidate: ['blackouts'] })}><Trash2 className="size-4 text-danger" /></Button></li> })}</ul>}</Async>
        <div className="flex flex-wrap items-end gap-2"><Input className="w-40" type="date" aria-label="Tanggal" value={bk.date} onChange={(e) => setBk({ ...bk, date: e.target.value })} /><Input className="w-28" type="time" aria-label="Mulai" value={bk.from} onChange={(e) => setBk({ ...bk, from: e.target.value })} /><Input className="w-28" type="time" aria-label="Selesai" value={bk.to} onChange={(e) => setBk({ ...bk, to: e.target.value })} /><Select className="w-40" aria-label="Bed" value={bk.resource} onChange={(e) => setBk({ ...bk, resource: e.target.value })}><option value="">Seluruh cabang</option>{beds.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select><Input className="w-40" placeholder="Alasan" value={bk.reason} onChange={(e) => setBk({ ...bk, reason: e.target.value })} />
          <Button variant="outline" disabled={!bk.date || bk.to <= bk.from} loading={busy} onClick={() => void act(() => run(supabase.from('booking_blackouts').insert({ salon_id: salonId, branch_id: branch.id, resource_id: bk.resource || null, during: `[${zonedToIso(bk.date, bk.from, tz)},${zonedToIso(bk.date, bk.to, tz)})`, reason: bk.reason || null })), { ok: 'Jadwal diblokir', invalidate: ['blackouts', 'calendar'] })}><Plus className="size-4" />Blokir</Button></div></div>}
    </Modal>
  )
}

export default function BranchesPage() {
  const { branches, salon } = useSalon(); const [edit, setEdit] = useState<Branch | 'new' | null>(null); const res = useResources()
  return (
    <div>
      <PageHeader title="Cabang" desc={`${salon.name} · ${branches.length} cabang`} actions={<Button onClick={() => setEdit('new')}><Plus className="size-4" />Cabang baru</Button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{branches.map((b) => <Card key={b.id} hover className="cursor-pointer" onClick={() => setEdit(b)}><CardHeader title={b.name} action={b.is_active ? <Badge tone="ok">Aktif</Badge> : <Badge>Nonaktif</Badge>} /><p className="text-[13px] text-muted">{b.address ?? 'Alamat belum diisi'}</p><p className="mt-2 text-[13px]">{(res.data ?? []).filter((r) => r.branch_id === b.id && r.kind === 'bed' && r.is_active).length} bed aktif</p></Card>)}</div>
      {edit && <BranchModal branch={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}
