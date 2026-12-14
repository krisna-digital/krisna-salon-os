import { Link } from 'react-router-dom'
import { CalendarPlus, HeartPulse } from 'lucide-react'
import { useCustomerSalon } from '@/layouts/CustomerLayout'
import { fmtDateTime, durationLabel } from '@/lib/format'
import { Async, Badge, Card, CardHeader, Empty, LinkButton, PageHeader, StatusBadge } from '@/components/ui'
import { Progress } from '@/features/treatment-programs/ProgramsPage'
import { useMe, useMyAppointments, useMyPlans } from './data'

export default function Home() {
  const { salon, tz } = useCustomerSalon(); const me = useMe(); const ap = useMyAppointments(); const pl = useMyPlans()
  const now = Date.now()
  const nextAppt = (ap.data ?? []).filter((a) => ['pending', 'confirmed'].includes(a.status) && new Date(a.starts_at ?? a.requested_start).getTime() >= now - 3600_000).sort((a, b) => (a.starts_at ?? a.requested_start).localeCompare(b.starts_at ?? b.requested_start))[0]
  return (
    <div>
      <PageHeader title={`Halo, ${me.data?.full_name?.split(' ')[0] ?? 'Pelanggan'}`} desc={salon.name} actions={<LinkButton to="/me/book"><CalendarPlus className="size-4" />Booking baru</LinkButton>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Jadwal berikutnya" />
          <Async q={ap}>{() => nextAppt ? <div><div className="flex items-start justify-between gap-2"><div><div className="font-medium">{(nextAppt.appointment_items ?? []).map((i) => i.service_name).join(' + ')}</div><div className="text-[13px] text-muted">{fmtDateTime(nextAppt.starts_at ?? nextAppt.requested_start, tz)}</div></div><StatusBadge status={nextAppt.status} /></div>{nextAppt.status === 'pending' && <p className="mt-2 text-xs text-muted">Menunggu konfirmasi salon. Durasi final ditetapkan saat dikonfirmasi.</p>}<Link className="mt-3 inline-block text-[13px] text-brand" to="/me/upcoming">Lihat semua jadwal →</Link></div> : <Empty title="Belum ada jadwal mendatang" hint="Buat booking untuk treatment Anda." />}</Async></Card>
        <Card><CardHeader title="Program treatment" />
          <Async q={pl}>{({ plans, sessions }) => { const active = plans.filter((p) => p.status === 'active'); return active.length ? <ul className="space-y-4">{active.map((p) => { const next = sessions.find((s) => s.plan_id === p.id && ['scheduled', 'confirmed'].includes(s.status)); return <li key={p.id}><div className="mb-1 flex justify-between text-sm"><b>{p.name}</b><span className="text-muted">{p.completed_sessions}/{p.total_sessions}</span></div><Progress done={p.completed_sessions} total={p.total_sessions} />{next && <p className="mt-1.5 text-[13px]">Sesi {next.session_no}: {fmtDateTime(next.starts_at, tz)} <Badge tone="info">Dijadwalkan oleh pihak salon</Badge></p>}</li> })}</ul> : <Empty title="Tidak ada program aktif" />}}</Async>
          <Link className="mt-3 inline-flex items-center gap-1 text-[13px] text-brand" to="/me/programs"><HeartPulse className="size-4" />Detail program</Link></Card>
      </div>
      <span className="sr-only">{durationLabel(0)}</span>
    </div>
  )
}
