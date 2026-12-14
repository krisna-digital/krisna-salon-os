import { useCustomerSalon } from '@/layouts/CustomerLayout'
import { fmtDateTime, rupiah } from '@/lib/format'
import { Async, Badge, Card, Empty, PageHeader } from '@/components/ui'
import { useMyTransactions } from './data'

const L: Record<string, string> = { paid: 'Lunas', partial: 'Sebagian', unpaid: 'Belum dibayar', refunded: 'Refund', void: 'Batal' }
export default function Transactions() {
  const { tz } = useCustomerSalon(); const q = useMyTransactions()
  return (
    <div><PageHeader title="Riwayat Transaksi" />
      <Async q={q} empty={(r) => !r.length}>{(rows) => <div className="space-y-3">{rows.map((t) => <Card key={t.id}><div className="flex items-start justify-between gap-2"><div><div className="font-medium">{t.number}</div><div className="text-[13px] text-muted">{fmtDateTime(t.created_at, tz)}</div></div><div className="text-right"><div className="font-semibold tabular-nums">{rupiah(t.total)}</div><Badge tone={t.payment_status === 'paid' ? 'ok' : 'warn'}>{L[t.payment_status]}</Badge></div></div></Card>)}</div>}</Async>
      {q.data && !q.data.length && <Empty title="Belum ada transaksi" />}</div>
  )
}
