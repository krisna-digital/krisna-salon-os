import { useCustomerSalon } from '@/layouts/CustomerLayout'
import { fmtDateTime } from '@/lib/format'
import { Async, Card, Empty, PageHeader, StatusBadge } from '@/components/ui'
import { useMyAppointments } from './data'

export default function History() {
  const { tz } = useCustomerSalon(); const q = useMyAppointments()
  const done = (q.data ?? []).filter((a) => ['completed', 'cancelled', 'no_show'].includes(a.status))
  return (
    <div><PageHeader title="Riwayat Treatment" />
      <Async q={q} empty={() => !done.length}>{() => <div className="space-y-3">{done.map((a) => <Card key={a.id}><div className="flex items-start justify-between gap-2"><div><div className="font-medium">{(a.appointment_items ?? []).map((i) => i.service_name).join(' + ')}</div><div className="text-[13px] text-muted">{fmtDateTime(a.starts_at ?? a.requested_start, tz)}</div></div><StatusBadge status={a.status} /></div></Card>)}</div>}</Async>
      {q.data && !done.length && <Empty title="Belum ada riwayat" />}</div>
  )
}
