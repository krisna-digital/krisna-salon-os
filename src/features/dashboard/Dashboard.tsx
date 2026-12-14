import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, BedDouble, CalendarClock, CalendarDays, Coins, HeartPulse, Receipt, TrendingUp, UserCheck, Users, Wallet, Hourglass, BarChart3, PiggyBank, Armchair } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useReveal } from '@/hooks/useMotion'
import { addDays, fmtTime, num, rupiah, todayKey } from '@/lib/format'
import { useRange } from '@/hooks/useDay'
import { Async, Badge, Card, CardHeader, Empty, Field, Input, PageHeader, Stat, StatusBadge, Notice } from '@/components/ui'
import { CustomersChart, MoneyArea, MoneyBars } from '@/components/charts'
import type { Appointment, Dashboard as D, Series, Session } from '@/types/db'

export default function Dashboard() {
  const { salonId, branchId, tz } = useSalon()
  const [from, setFrom] = useState(() => todayKey(tz).slice(0, 8) + '01'); const [to, setTo] = useState(() => todayKey(tz))
  const b = branchId === 'all' ? null : branchId
  const sum = useQuery({ queryKey: ['dashboard', salonId, b, from, to, 's'], refetchInterval: 60_000, queryFn: () => rpc<D>('dashboard_summary', { p_salon: salonId, p_branch: b, p_from: from, p_to: to }) })
  const ser = useQuery({ queryKey: ['dashboard', salonId, b, from, to, 'series'], queryFn: () => rpc<Series>('dashboard_series', { p_salon: salonId, p_branch: b, p_from: from, p_to: to }) })
  const today = todayKey(tz); const dayR = useRange(today, today, tz)
  const sched = useQuery({
    queryKey: ['dashboard', salonId, b, today, 'sched'], refetchInterval: 60_000,
    queryFn: async () => {
      const [a, s] = await Promise.all([
        run<Appointment[]>(supabase.from('appointments').select('*, customers(full_name, phone), appointment_items(*)').eq('salon_id', salonId).not('status', 'in', '(cancelled,no_show)').gte('starts_at', dayR.start).lt('starts_at', dayR.end).order('starts_at').match(b ? { branch_id: b } : {})),
        run<Session[]>(supabase.from('treatment_sessions').select('*, customers(full_name, phone), treatment_plans(name, total_sessions, completed_sessions)').eq('salon_id', salonId).not('status', 'in', '(cancelled,no_show)').gte('starts_at', dayR.start).lt('starts_at', dayR.end).order('starts_at').match(b ? { branch_id: b } : {})),
      ])
      return [...a.map((x) => ({ k: 'a' as const, id: x.id, at: x.starts_at!, name: x.customers?.full_name ?? '-', what: (x.appointment_items ?? []).map((i) => i.service_name).join(' + '), status: x.status })),
        ...s.map((x) => ({ k: 's' as const, id: x.id, at: x.starts_at!, name: x.customers?.full_name ?? '-', what: `${x.treatment_plans?.name ?? 'Program'} · sesi ${x.session_no}`, status: x.status }))].sort((p, q) => p.at.localeCompare(q.at))
    },
  })
  const ref = useReveal([sum.data])
  return (
    <div ref={ref}>
      <PageHeader title="Dashboard" desc="Ringkasan operasional dan keuangan salon"
        actions={<div className="flex items-end gap-2"><Field label="Dari"><Input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></Field><Field label="Sampai"><Input type="date" value={to} min={from} max={addDays(todayKey(tz), 0)} onChange={(e) => e.target.value && setTo(e.target.value)} /></Field></div>} />
      <Async q={sum}>{(d) => (
        <>
          {d.pending_confirmation > 0 && <Link to="/app/bookings" className="mb-4 block"><Notice tone="warn"><b>{d.pending_confirmation}</b> booking menunggu konfirmasi — klik untuk meninjau.</Notice></Link>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            <Stat label="Total pelanggan" value={num(d.total_customers, 0)} icon={<Users />} />
            <Stat label="Booking hari ini" value={d.bookings_today} icon={<CalendarDays />} />
            <Stat label="Booking mendatang" value={d.bookings_upcoming} icon={<CalendarClock />} />
            <Stat label="Sedang treatment" value={d.in_treatment_now} icon={<UserCheck />} tone="ok" />
            <Stat label="Transaksi hari ini" value={d.transactions_today} icon={<Receipt />} />
            <Stat label="Pendapatan hari ini" value={rupiah(d.revenue_today)} sub="kas diterima (bersih refund)" icon={<Coins />} tone="ok" />
            <Stat label="Pendapatan bulan ini" value={rupiah(d.revenue_month)} icon={<TrendingUp />} tone="ok" />
            <Stat label="Pengeluaran (periode)" value={rupiah(d.expenses_range)} icon={<Wallet />} tone="warn" />
            <Stat label="Estimasi laba (periode)" value={rupiah(d.est_profit_range)} sub={`pendapatan ${rupiah(d.revenue_range)}`} icon={<PiggyBank />} tone={d.est_profit_range >= 0 ? 'ok' : 'danger'} />
            <Stat label="Bed terpakai" value={`${d.beds_in_use} / ${d.beds_total}`} sub={`${d.beds_available} tersedia`} icon={<BedDouble />} tone={d.beds_available === 0 ? 'danger' : 'brand'} />
            <Stat label="Kapasitas vs aktual" value={`${d.normal_capacity} / ${d.actual_customers_now}`} sub="kapasitas normal / pelanggan aktual" icon={<Armchair />} tone={d.actual_customers_now > d.normal_capacity ? 'warn' : 'brand'} />
            <Stat label="Karyawan bertugas" value={d.staff_on_duty.length} sub={d.staff_on_duty.map((s) => s.name).slice(0, 3).join(', ') || 'Tidak ada'} icon={<UserCheck />} />
            <Stat label="Menunggu konfirmasi" value={d.pending_confirmation} icon={<Hourglass />} tone={d.pending_confirmation ? 'warn' : 'brand'} />
            <Stat label="Program berjalan" value={d.active_programs} icon={<HeartPulse />} />
            <Stat label="Stok hampir habis" value={d.low_stock.length} icon={<AlertTriangle />} tone={d.low_stock.length ? 'danger' : 'brand'} />
            <Stat label="Pendapatan periode" value={rupiah(d.revenue_range)} icon={<BarChart3 />} />
          </div>
          <div className="mt-5 grid gap-4 lg:grid-cols-3">
            <Card data-reveal className="lg:col-span-2"><CardHeader title="Jadwal treatment hari ini" action={<Link className="text-[13px] font-medium text-brand" to="/app/calendar">Buka kalender</Link>} />
              <Async q={sched} empty={(x) => !x.length}>{(rows) => <ul className="divide-y divide-line">{rows.map((r) => (
                <li key={r.k + r.id} className="flex items-center gap-3 px-4 py-2.5"><div className="w-12 shrink-0 text-sm font-semibold tabular-nums">{fmtTime(r.at, tz)}</div><div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{r.name}</div><div className="truncate text-xs text-muted">{r.what}</div></div>{r.k === 's' && <Badge tone="brand">Program</Badge>}<StatusBadge status={r.status} /></li>))}</ul>}</Async>
              {sched.data?.length === 0 && <Empty title="Tidak ada jadwal hari ini" />}
            </Card>
            <Card data-reveal><CardHeader title="Stok hampir habis" />
              {d.low_stock.length === 0 ? <Empty title="Semua stok aman" /> : <ul className="divide-y divide-line">{d.low_stock.map((p) => <li key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm"><span className="truncate">{p.name}</span><Badge tone="danger">{num(p.quantity)} / min {num(p.min_stock)} {p.unit}</Badge></li>)}</ul>}
            </Card>
          </div>
        </>)}</Async>
      <Async q={ser}>{(s) => (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <Card data-reveal><CardHeader title="Pendapatan harian" desc="Kas diterima per hari" /><div className="p-3"><MoneyArea data={s.revenue_daily} x="day" y="revenue" label="Grafik pendapatan harian" /></div></Card>
          <Card data-reveal><CardHeader title="Pendapatan bulanan" desc="12 bulan terakhir" /><div className="p-3"><MoneyBars data={s.revenue_monthly} x="month" y="revenue" label="Grafik pendapatan bulanan" /></div></Card>
          <Card data-reveal><CardHeader title="Layanan terlaris" desc="Berdasarkan nilai penjualan" /><div className="p-3">{s.top_services.length ? <MoneyBars data={s.top_services} x="name" y="revenue" layout="vertical" label="Layanan terlaris" /> : <Empty title="Belum ada penjualan" />}</div></Card>
          <Card data-reveal><CardHeader title="Jumlah pelanggan" /><div className="p-3"><CustomersChart data={s.customers_monthly} /></div></Card>
          <Card data-reveal><CardHeader title="Performa karyawan" desc="Nilai layanan yang ditangani" /><div className="p-3">{s.employee_performance.length ? <MoneyBars data={s.employee_performance} x="name" y="revenue" layout="vertical" label="Performa karyawan" /> : <Empty />}</div></Card>
          <Card data-reveal><CardHeader title="Penggunaan bed" desc="Jam bed terpakai per hari" /><div className="p-3"><MoneyBars data={s.bed_usage_daily} x="day" y="bed_hours" money={false} unit=" jam" label="Penggunaan bed" /></div></Card>
          <Card data-reveal className="lg:col-span-2"><CardHeader title="Pengeluaran" desc="Per hari pada periode terpilih" /><div className="p-3">{s.expenses_daily.length ? <MoneyBars data={s.expenses_daily} x="day" y="amount" label="Grafik pengeluaran" /> : <Empty title="Belum ada pengeluaran pada periode ini" />}</div></Card>
        </div>)}</Async>
    </div>
  )
}
