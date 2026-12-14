import { Async, Card, CardHeader, DataTable, PageHeader } from '@/components/ui'
import { useSalonOverview } from './data'
import { usePlatformStats } from './Overview'
import { MoneyBars } from '@/components/charts'

export default function StatsPage() {
  const s = useSalonOverview(); const st = usePlatformStats()
  return (
    <div><PageHeader title="Statistik Penggunaan" desc="Agregat penggunaan per salon (tanpa data pribadi)." />
      <Async q={s} empty={(r) => !r.length}>{(rows) => <><Card className="mb-4"><CardHeader title="Booking 30 hari per salon" /><MoneyBars data={rows.map((r) => ({ name: r.name, n: r.appointments_30d }))} x="name" y="n" label="Booking 30 hari per salon" money={false} /></Card>
        <DataTable rows={rows} rowKey={(r) => r.id} cols={[{ key: 'n', header: 'Salon', primary: true, cell: (r) => <b>{r.name}</b> }, { key: 'b', header: 'Cabang', cell: (r) => r.branches }, { key: 'e', header: 'Staf', cell: (r) => r.employees }, { key: 'c', header: 'Pelanggan', cell: (r) => r.customers }, { key: 'a', header: 'Booking 30h', cell: (r) => r.appointments_30d }]} /></>}</Async>
      {st.data && <p className="mt-3 text-xs text-muted">{st.data.transactions_30d} transaksi di seluruh platform dalam 30 hari terakhir.</p>}
    </div>
  )
}
