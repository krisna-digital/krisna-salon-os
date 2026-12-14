import { useState } from 'react'
import { rpc } from '@/lib/supabase'
import { useRunner } from '@/hooks/useRunner'
import { addDays, fmtDate, todayKey } from '@/lib/format'
import { Async, Badge, Button, DataTable, Field, Input, Modal, PageHeader, Select } from '@/components/ui'
import { STATUS_LABEL, usePlans, useSalonOverview, type SalonRow } from './data'

export default function SubscriptionsPage() {
  const q = useSalonOverview(); const plans = usePlans(); const { run: act, busy } = useRunner(); const [sel, setSel] = useState<SalonRow | null>(null)
  const today = todayKey('Asia/Makassar')
  const [f, setF] = useState({ plan: '', status: 'active', starts: today, ends: addDays(today, 30), payment: 'paid', notes: '' })
  return (
    <div><PageHeader title="Subscription" desc="Atur paket, masa berlaku dan status pembayaran. Riwayat perubahan tercatat di audit log." />
      <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[
        { key: 'n', header: 'Salon', primary: true, cell: (r) => <b>{r.name}</b> }, { key: 'p', header: 'Paket', cell: (r) => r.plan_name ?? '—' },
        { key: 's', header: 'Status', cell: (r) => <Badge tone={r.sub_status === 'active' ? 'ok' : r.sub_status === 'trial' ? 'info' : 'danger'}>{STATUS_LABEL[r.sub_status ?? ''] ?? 'Belum ada'}</Badge> },
        { key: 'e', header: 'Berakhir', cell: (r) => r.sub_ends_on ? fmtDate(`${r.sub_ends_on}T00:00:00Z`, 'UTC') : '—' }, { key: 'pay', header: 'Pembayaran', hideMobile: true, cell: (r) => r.payment_status ?? '—' },
        { key: 'a', header: '', cell: (r) => <Button size="sm" variant="outline" onClick={() => { setSel(r); setF({ ...f, plan: plans.data?.find((p) => p.name === r.plan_name)?.id ?? plans.data?.[0]?.id ?? '' }) }}>Ubah paket</Button> },
      ]} />}</Async>
      {sel && <Modal open onClose={() => setSel(null)} title={`Paket ${sel.name}`} footer={<><Button variant="outline" onClick={() => setSel(null)}>Batal</Button><Button loading={busy} disabled={!f.plan || (f.ends !== '' && f.ends < f.starts)} onClick={async () => { const r = await act(() => rpc('platform_change_plan', { p_salon: sel.id, p_plan: f.plan, p_status: f.status, p_starts: f.starts, p_ends: f.ends || null, p_payment: f.payment, p_notes: f.notes || null }), { ok: 'Langganan diperbarui', invalidate: ['platform'] }); if (r.ok) setSel(null) }}>Simpan</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Paket"><Select value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })}>{plans.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Mulai"><Input type="date" value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} /></Field><Field label="Berakhir"><Input type="date" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} /></Field>
          <Field label="Pembayaran"><Select value={f.payment} onChange={(e) => setF({ ...f, payment: e.target.value })}><option value="paid">Lunas</option><option value="unpaid">Belum dibayar</option><option value="partial">Sebagian</option></Select></Field><Field label="Catatan"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div></Modal>}
    </div>
  )
}
