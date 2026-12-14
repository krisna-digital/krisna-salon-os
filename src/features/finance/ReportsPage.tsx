import { useQuery } from '@tanstack/react-query'
import { rpc } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { rupiah } from '@/lib/format'
import { downloadCsv } from '@/lib/csv'
import { Async, Button, Card, CardHeader, PageHeader, Stat } from '@/components/ui'
import { MoneyBars } from '@/components/charts'
import { useDateRange } from '@/features/shared/range'
import { METHOD } from '@/features/pos/Receipt'
import type { Series } from '@/types/db'

interface Fin { from: string; to: string; sales_value: number; cash_received: number; receivables: number; expenses: number; commission_accrued: number; commission_unpaid_total: number; estimated_profit: number; by_method: { method: string; amount: number }[]; expenses_by_category: { category: string; amount: number }[] }

export default function ReportsPage() {
  const { salonId, branchId } = useSalon(); const { from, to, controls } = useDateRange(30); const b = branchId === 'all' ? null : branchId
  const q = useQuery({ queryKey: ['finance', salonId, b, from, to], queryFn: () => rpc<Fin>('finance_report', { p_salon: salonId, p_branch: b, p_from: from, p_to: to }) })
  const ser = useQuery({ queryKey: ['dashboard', salonId, b, from, to, 'series'], queryFn: () => rpc<Series>('dashboard_series', { p_salon: salonId, p_branch: b, p_from: from, p_to: to }) })
  return (
    <div>
      <PageHeader title="Laporan Keuangan" desc="Pendapatan kas, pengeluaran dan estimasi laba" actions={<Button variant="outline" disabled={!q.data} onClick={() => { const d = q.data!; downloadCsv(`laporan-${from}-${to}.csv`, [['Periode', `${d.from} s/d ${d.to}`], ['Nilai penjualan', d.sales_value], ['Kas diterima (bersih refund)', d.cash_received], ['Piutang', d.receivables], ['Pengeluaran', d.expenses], ['Komisi timbul', d.commission_accrued], ['Komisi belum dibayar (total)', d.commission_unpaid_total], ['Estimasi laba', d.estimated_profit], [], ['Metode', 'Jumlah'], ...d.by_method.map((m) => [METHOD[m.method], m.amount]), [], ['Kategori pengeluaran', 'Jumlah'], ...d.expenses_by_category.map((c) => [c.category, c.amount])]) }}>Ekspor CSV</Button>} />
      <div className="mb-4">{controls}</div>
      <Async q={q}>{(d) => <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Nilai penjualan" value={rupiah(d.sales_value)} /><Stat label="Kas diterima" value={rupiah(d.cash_received)} tone="ok" /><Stat label="Pengeluaran" value={rupiah(d.expenses)} tone="warn" /><Stat label="Estimasi laba" value={rupiah(d.estimated_profit)} tone={d.estimated_profit >= 0 ? 'ok' : 'danger'} sub="Kas diterima − pengeluaran" /></div>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Piutang" value={rupiah(d.receivables)} /><Stat label="Komisi timbul" value={rupiah(d.commission_accrued)} /><Stat label="Komisi belum dibayar" value={rupiah(d.commission_unpaid_total)} /></div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card><CardHeader title="Per metode pembayaran" />{d.by_method.length ? <MoneyBars data={d.by_method.map((m) => ({ name: METHOD[m.method], amount: m.amount }))} x="name" y="amount" label="Pendapatan per metode pembayaran" /> : <p className="text-sm text-muted">Belum ada pembayaran.</p>}</Card>
          <Card><CardHeader title="Pengeluaran per kategori" />{d.expenses_by_category.length ? <MoneyBars data={d.expenses_by_category.map((c) => ({ name: c.category, amount: c.amount }))} x="name" y="amount" label="Pengeluaran per kategori" /> : <p className="text-sm text-muted">Belum ada pengeluaran.</p>}</Card>
        </div></>}</Async>
      <Async q={ser}>{(s) => <Card className="mt-4"><CardHeader title="Pendapatan harian" /><MoneyBars data={s.revenue_daily} x="day" y="revenue" label="Pendapatan harian" /></Card>}</Async>
    </div>
  )
}
