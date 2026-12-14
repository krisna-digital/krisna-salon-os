import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banknote, Plus, Trash2 } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDate, rupiah } from '@/lib/format'
import { Async, Badge, Button, Card, CardHeader, DataTable, Field, Input, Modal, PageHeader, Select, Stat, Tabs, ConfirmModal } from '@/components/ui'
import { useEmployees, useServices } from '@/features/shared/queries'

interface Entry { id: string; employee_id: string; transaction_id: string; base_amount: number; rule_type: 'percent' | 'fixed'; rule_value: number; amount: number; status: string; is_adjustment: boolean; created_at: string; employees?: { full_name: string } | null; transactions?: { number: string } | null }
interface Rule { id: string; service_id: string | null; employee_id: string | null; type: 'percent' | 'fixed'; value: number; is_active: boolean }

export default function CommissionsPage() {
  const { salonId, isManager, tz } = useSalon(); const { run: act, busy } = useRunner(); const emps = useEmployees(); const svcs = useServices()
  const [tab, setTab] = useState<'entries' | 'rules' | 'payouts'>('entries'); const [emp, setEmp] = useState('all'); const [pay, setPay] = useState<string | null>(null); const [add, setAdd] = useState(false)
  const entries = useQuery({ queryKey: ['commissions', salonId, emp], queryFn: () => { let b = supabase.from('commission_entries').select('*, employees(full_name), transactions(number)').eq('salon_id', salonId).order('created_at', { ascending: false }).limit(500); if (emp !== 'all') b = b.eq('employee_id', emp); return run<Entry[]>(b) } })
  const rules = useQuery({ queryKey: ['commission_rules', salonId], enabled: isManager, queryFn: () => run<Rule[]>(supabase.from('commission_rules').select('*').eq('salon_id', salonId).order('created_at')) })
  const payouts = useQuery({ queryKey: ['payouts', salonId, emp], queryFn: () => { let b = supabase.from('commission_payouts').select('*, employees(full_name)').eq('salon_id', salonId).order('paid_at', { ascending: false }).limit(200); if (emp !== 'all') b = b.eq('employee_id', emp); return run<{ id: string; amount: number; paid_at: string; period_to: string | null; employees?: { full_name: string } | null }[]>(b) } })
  const unpaid = (entries.data ?? []).filter((e) => e.status === 'unpaid').reduce((s, e) => s + Number(e.amount), 0)
  const paid = (entries.data ?? []).filter((e) => e.status === 'paid').reduce((s, e) => s + Number(e.amount), 0)
  const payEmp = pay ? emps.data?.find((e) => e.id === pay) : null; const payAmt = (entries.data ?? []).filter((e) => e.employee_id === pay && e.status === 'unpaid').reduce((s, e) => s + Number(e.amount), 0)
  const [rf, setRf] = useState({ service: '', employee: '', type: 'percent', value: '10' })
  return (
    <div>
      <PageHeader title="Komisi" desc={isManager ? 'Aturan, rekap dan pembayaran komisi karyawan' : 'Rekap komisi Anda'} actions={isManager && emp !== 'all' && unpaid > 0 ? <Button onClick={() => setPay(emp)}><Banknote className="size-4" />Bayar komisi</Button> : undefined} />
      <div className="mb-4 grid grid-cols-2 gap-3"><Stat label="Belum dibayar" value={rupiah(unpaid)} tone="warn" /><Stat label="Sudah dibayar" value={rupiah(paid)} tone="ok" /></div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={tab} onChange={setTab} items={[{ id: 'entries', label: 'Rekap' }, { id: 'payouts', label: 'Pembayaran' }, ...(isManager ? [{ id: 'rules' as const, label: 'Aturan' }] : [])]} />
        {isManager && tab !== 'rules' && <Select className="w-52" value={emp} onChange={(e) => setEmp(e.target.value)}><option value="all">Semua karyawan</option>{emps.data?.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select>}
      </div>
      {tab === 'entries' && <Async q={entries} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[
        { key: 'd', header: 'Tanggal', primary: true, cell: (r) => fmtDate(r.created_at, tz) }, { key: 'e', header: 'Karyawan', cell: (r) => r.employees?.full_name ?? '-' }, { key: 't', header: 'Transaksi', cell: (r) => r.transactions?.number ?? '-' },
        { key: 'b', header: 'Dasar', cell: (r) => rupiah(r.base_amount) }, { key: 'r', header: 'Aturan', cell: (r) => r.rule_type === 'percent' ? `${r.rule_value}%` : rupiah(r.rule_value) },
        { key: 'a', header: 'Komisi', cell: (r) => <b className={`tabular-nums ${r.amount < 0 ? 'text-danger' : ''}`}>{rupiah(r.amount)}{r.is_adjustment ? ' (koreksi refund)' : ''}</b> },
        { key: 's', header: 'Status', cell: (r) => <Badge tone={r.status === 'paid' ? 'ok' : r.status === 'reversed' ? 'danger' : 'warn'}>{{ paid: 'Dibayar', unpaid: 'Belum dibayar', reversed: 'Dibatalkan' }[r.status] ?? r.status}</Badge> },
      ]} />}</Async>}
      {tab === 'payouts' && <Async q={payouts} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[{ key: 'd', header: 'Dibayar', primary: true, cell: (r) => fmtDate(r.paid_at, tz) }, { key: 'e', header: 'Karyawan', cell: (r) => r.employees?.full_name ?? '-' }, { key: 'p', header: 'Sampai tanggal', cell: (r) => r.period_to ? fmtDate(r.period_to, 'UTC') : '-' }, { key: 'a', header: 'Jumlah', cell: (r) => <b className="tabular-nums">{rupiah(r.amount)}</b> }]} />}</Async>}
      {tab === 'rules' && isManager && (
        <Card><CardHeader title="Aturan komisi" desc="Prioritas: aturan karyawan + layanan → karyawan → layanan." action={<Button size="sm" onClick={() => setAdd(true)}><Plus className="size-4" />Aturan baru</Button>} />
          <Async q={rules} empty={(r) => !r.length}>{(rows) => <ul className="divide-y divide-line">{rows.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-2.5 text-sm"><span>{r.employee_id ? emps.data?.find((e) => e.id === r.employee_id)?.full_name : 'Semua karyawan'} · {r.service_id ? svcs.data?.find((s) => s.id === r.service_id)?.name : 'Semua layanan'}</span><span className="flex items-center gap-2"><b>{r.type === 'percent' ? `${r.value}%` : rupiah(r.value)}</b><Button size="sm" variant="ghost" aria-label="Hapus" disabled={busy} onClick={() => void act(() => run(supabase.from('commission_rules').delete().eq('id', r.id)), { ok: 'Aturan dihapus', invalidate: ['commission_rules'] })}><Trash2 className="size-4 text-danger" /></Button></span></li>)}</ul>}</Async></Card>
      )}
      <ConfirmModal open={Boolean(pay)} onClose={() => setPay(null)} busy={busy} title={`Bayar komisi ${payEmp?.full_name ?? ''}`} text={`Total ${rupiah(payAmt)} akan ditandai dibayar dan dicatat sebagai pengeluaran.`} confirmLabel="Bayar sekarang" onConfirm={async () => { const r = await act(() => rpc('pay_commissions', { p_salon: salonId, p_employee: pay, p_to: null }), { ok: 'Komisi dibayarkan', invalidate: ['commissions', 'payouts', 'expenses', 'dashboard'] }); if (r.ok) setPay(null) }} />
      {add && <Modal open onClose={() => setAdd(false)} title="Aturan komisi baru" footer={<><Button variant="outline" onClick={() => setAdd(false)}>Batal</Button><Button loading={busy} disabled={!rf.service && !rf.employee} onClick={async () => { const r = await act(() => run(supabase.from('commission_rules').insert({ salon_id: salonId, service_id: rf.service || null, employee_id: rf.employee || null, type: rf.type, value: Number(rf.value) })), { ok: 'Aturan ditambahkan', invalidate: ['commission_rules'] }); if (r.ok) setAdd(false) }}>Simpan</Button></>}>
        <div className="space-y-3"><Field label="Karyawan"><Select value={rf.employee} onChange={(e) => setRf({ ...rf, employee: e.target.value })}><option value="">Semua karyawan</option>{emps.data?.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select></Field>
          <Field label="Layanan"><Select value={rf.service} onChange={(e) => setRf({ ...rf, service: e.target.value })}><option value="">Semua layanan</option>{svcs.data?.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Jenis"><Select value={rf.type} onChange={(e) => setRf({ ...rf, type: e.target.value })}><option value="percent">Persentase</option><option value="fixed">Nominal tetap</option></Select></Field><Field label="Nilai"><Input type="number" min={0} step="any" value={rf.value} onChange={(e) => setRf({ ...rf, value: e.target.value })} /></Field></div></div></Modal>}
    </div>
  )
}
