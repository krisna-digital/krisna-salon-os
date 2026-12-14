import { useCustomerSalon } from '@/layouts/CustomerLayout'
import { fmtDateTime } from '@/lib/format'
import { Async, Badge, Card, Empty, PageHeader, StatusBadge } from '@/components/ui'
import { Progress } from '@/features/treatment-programs/ProgramsPage'
import { SignedImg } from '@/features/treatment-programs/SessionModals'
import { useMyPlans } from './data'

export default function Programs() {
  const { tz } = useCustomerSalon(); const q = useMyPlans()
  return (
    <div>
      <PageHeader title="Program Treatment" desc="Progres dan jadwal sesi program Anda" />
      <Async q={q} empty={(d) => !d.plans.length}>{({ plans, sessions }) => <div className="space-y-4">{plans.map((p) => <Card key={p.id}>
        <div className="flex items-start justify-between gap-2"><div className="font-semibold">{p.name}</div><Badge tone={p.status === 'active' ? 'ok' : 'neutral'}>{p.status === 'active' ? 'Berjalan' : p.status === 'completed' ? 'Selesai' : p.status}</Badge></div>
        <div className="mt-2 text-sm">{p.completed_sessions} dari {p.total_sessions} sesi selesai</div><div className="mt-1.5"><Progress done={p.completed_sessions} total={p.total_sessions} /></div>
        <ul className="mt-3 divide-y divide-line">{sessions.filter((s) => s.plan_id === p.id).map((s) => <li key={s.id} className="py-2.5 text-sm"><div className="flex items-start justify-between gap-2"><div><b>Sesi {s.session_no}</b> · {s.service_name}<div className="text-[13px] text-muted">{s.starts_at ? fmtDateTime(s.starts_at, tz) : 'Belum dijadwalkan'}</div>{['scheduled', 'confirmed'].includes(s.status) && s.scheduling_source === 'staff_scheduled' && <div className="text-xs text-brand">Dijadwalkan oleh pihak salon</div>}</div><StatusBadge status={s.status} /></div>
          {s.result_notes && <p className="mt-1.5 rounded-md bg-surface2 px-2.5 py-1.5 text-[13px]">{s.result_notes}</p>}{(s.before_photo_path || s.after_photo_path) && <div className="mt-1.5 flex gap-2">{s.before_photo_path && <SignedImg path={s.before_photo_path} className="h-20 w-20 rounded-md object-cover" />}{s.after_photo_path && <SignedImg path={s.after_photo_path} className="h-20 w-20 rounded-md object-cover" />}</div>}</li>)}</ul></Card>)}</div>}</Async>
      {q.data && !q.data.plans.length && <Empty title="Belum ada program treatment" />}
    </div>
  )
}
