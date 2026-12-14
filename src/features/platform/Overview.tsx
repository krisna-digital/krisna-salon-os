import { useQuery } from '@tanstack/react-query'
import { rpc } from '@/lib/supabase'
import { Async, Card, CardHeader, PageHeader, Notice, Stat } from '@/components/ui'
import { MoneyBars } from '@/components/charts'

export interface PStats { salons_total: number; salons_active: number; subscriptions_active: number; users_staff: number; customers_total: number; appointments_30d: number; transactions_30d: number; by_plan: { plan: string; salons: number }[]; signups_monthly: { month: string; salons: number }[] }
export const usePlatformStats = () => useQuery({ queryKey: ['platform', 'stats'], queryFn: () => rpc<PStats>('platform_stats') })

export default function Overview() {
  const q = usePlatformStats()
  return (
    <div><PageHeader title="Overview Platform" desc="Ringkasan seluruh salon. Hanya angka agregat — data pribadi pelanggan tidak ditampilkan." />
      <Async q={q}>{(s) => <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Total salon" value={s.salons_total} /><Stat label="Salon aktif" value={s.salons_active} tone="ok" /><Stat label="Langganan aktif" value={s.subscriptions_active} /><Stat label="Staf aktif" value={s.users_staff} /></div>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Total pelanggan (angka)" value={s.customers_total} /><Stat label="Booking 30 hari" value={s.appointments_30d} /><Stat label="Transaksi 30 hari" value={s.transactions_30d} /></div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2"><Card><CardHeader title="Salon per paket" />{s.by_plan.length ? <MoneyBars data={s.by_plan} x="plan" y="salons" label="Salon per paket" money={false} /> : <p className="text-sm text-muted">Belum ada langganan.</p>}</Card><Card><CardHeader title="Salon baru per bulan" />{s.signups_monthly.length ? <MoneyBars data={s.signups_monthly} x="month" y="salons" label="Salon baru per bulan" money={false} /> : <p className="text-sm text-muted">Belum ada data.</p>}</Card></div></>}</Async>
      <Notice className="mt-4">Platform owner tidak dapat melihat data pelanggan, transaksi atau catatan treatment salon.</Notice>
    </div>
  )
}
