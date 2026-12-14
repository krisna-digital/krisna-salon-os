import { useState } from 'react'
import { Plus } from 'lucide-react'
import { rpc } from '@/lib/supabase'
import { useRunner } from '@/hooks/useRunner'
import { fmtDate } from '@/lib/format'
import { Async, Badge, ConfirmModal, DataTable, LinkButton, PageHeader, Switch } from '@/components/ui'
import { STATUS_LABEL, useSalonOverview, type SalonRow } from './data'

export default function SalonsPage() {
  const q = useSalonOverview(); const { run: act, busy } = useRunner(); const [tgt, setTgt] = useState<SalonRow | null>(null)
  return (
    <div>
      <PageHeader title="Daftar Salon" desc="Menonaktifkan salon memblokir akses; datanya tetap tersimpan." actions={<LinkButton to="/platform/salons/new"><Plus className="size-4" />Tambah salon</LinkButton>} />
      <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[
        { key: 'n', header: 'Salon', primary: true, cell: (r) => <div><div className="font-medium">{r.name} {r.is_demo && <Badge tone="warn">DEMO</Badge>}</div><div className="text-xs text-muted">/{r.slug} · sejak {fmtDate(r.created_at, 'UTC')}</div></div> },
        { key: 'p', header: 'Paket', cell: (r) => r.plan_name ? <>{r.plan_name} <Badge tone={r.sub_status === 'active' ? 'ok' : r.sub_status === 'trial' ? 'info' : 'danger'}>{STATUS_LABEL[r.sub_status ?? ''] ?? '-'}</Badge></> : '—' },
        { key: 'e', header: 'Berakhir', hideMobile: true, cell: (r) => r.sub_ends_on ? fmtDate(`${r.sub_ends_on}T00:00:00Z`, 'UTC') : '—' },
        { key: 'u', header: 'Cabang / Staf / Pelanggan', hideMobile: true, cell: (r) => `${r.branches} / ${r.employees} / ${r.customers}` },
        { key: 'b', header: 'Booking 30h', hideMobile: true, cell: (r) => r.appointments_30d },
        { key: 'a', header: 'Aktif', cell: (r) => <Switch checked={r.is_active} onChange={() => setTgt(r)} label={r.is_active ? 'Aktif' : 'Nonaktif'} /> },
      ]} />}</Async>
      <ConfirmModal open={Boolean(tgt)} onClose={() => setTgt(null)} danger={tgt?.is_active} busy={busy} title={tgt?.is_active ? `Nonaktifkan ${tgt?.name}?` : `Aktifkan ${tgt?.name}?`} text={tgt?.is_active ? 'Pengguna salon tidak dapat masuk dan halaman publik ditutup. Seluruh data tetap tersimpan dan dapat diaktifkan kembali.' : 'Akses salon dipulihkan.'} onConfirm={async () => { const r = await act(() => rpc('platform_set_salon_active', { p_salon: tgt!.id, p_active: !tgt!.is_active }), { ok: 'Status salon diperbarui', invalidate: ['platform'] }); if (r.ok) setTgt(null) }} />
    </div>
  )
}
