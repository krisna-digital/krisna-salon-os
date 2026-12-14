import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { num, rupiah } from '@/lib/format'

const axis = { stroke: 'var(--faint)', fontSize: 11, tickLine: false, axisLine: false } as const
const tip = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, boxShadow: 'var(--shadow)', color: 'var(--text)' }, cursor: { fill: 'color-mix(in srgb, var(--brand) 8%, transparent)' } }
const short = (n: number) => n >= 1e9 ? `${num(n / 1e9, 1)} M` : n >= 1e6 ? `${num(n / 1e6, 1)} jt` : n >= 1e3 ? `${num(n / 1e3, 0)} rb` : String(n)

export function ChartBox({ height = 220, children, label }: { height?: number; children: React.ReactElement; label: string }) {
  return <div role="img" aria-label={label} style={{ width: '100%', height }}><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div>
}
export function MoneyArea({ data, x, y, label }: { data: Record<string, unknown>[]; x: string; y: string; label: string }) {
  return (
    <ChartBox label={label}>
      <AreaChart data={data} margin={{ left: -8, right: 8, top: 6 }}>
        <defs><linearGradient id="g-brand" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--brand)" stopOpacity={0.28} /><stop offset="100%" stopColor="var(--brand)" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey={x} {...axis} tickFormatter={(v: string) => String(v).slice(-5)} minTickGap={24} /><YAxis {...axis} tickFormatter={short} width={48} />
        <Tooltip {...tip} formatter={(v) => [rupiah(Number(v)), 'Pendapatan']} />
        <Area type="monotone" dataKey={y} stroke="var(--brand)" strokeWidth={2} fill="url(#g-brand)" isAnimationActive={false} />
      </AreaChart>
    </ChartBox>)
}
export function MoneyBars({ data, x, y, label, layout = 'horizontal', money = true, unit = '' }: { data: Record<string, unknown>[]; x: string; y: string; label: string; layout?: 'horizontal' | 'vertical'; money?: boolean; unit?: string }) {
  const vertical = layout === 'vertical'
  return (
    <ChartBox label={label} height={vertical ? Math.max(180, data.length * 34) : 220}>
      <BarChart data={data} layout={vertical ? 'vertical' : 'horizontal'} margin={{ left: vertical ? 8 : -8, right: 12, top: 6 }}>
        <CartesianGrid stroke="var(--border)" horizontal={!vertical} vertical={vertical} />
        {vertical ? <><XAxis type="number" {...axis} tickFormatter={money ? short : undefined} /><YAxis type="category" dataKey={x} {...axis} width={110} /></>
          : <><XAxis dataKey={x} {...axis} tickFormatter={(v: string) => String(v).slice(-5)} minTickGap={16} /><YAxis {...axis} tickFormatter={money ? short : undefined} width={44} /></>}
        <Tooltip {...tip} formatter={(v) => [money ? rupiah(Number(v)) : `${num(Number(v), 1)}${unit}`, '']} />
        <Bar dataKey={y} fill="var(--brand)" radius={vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]} isAnimationActive={false} maxBarSize={28} />
      </BarChart>
    </ChartBox>)
}
export function CustomersChart({ data }: { data: { month: string; new_customers: number; total: number }[] }) {
  return (
    <ChartBox label="Jumlah pelanggan per bulan">
      <ComposedChart data={data} margin={{ left: -12, right: 8, top: 6 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="month" {...axis} tickFormatter={(v: string) => v.slice(5)} /><YAxis {...axis} width={36} allowDecimals={false} />
        <Tooltip {...tip} />
        <Bar dataKey="new_customers" name="Pelanggan baru" fill="var(--brand)" fillOpacity={0.35} radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={24} />
        <Line type="monotone" dataKey="total" name="Total pelanggan" stroke="var(--brand)" strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ChartBox>)
}
