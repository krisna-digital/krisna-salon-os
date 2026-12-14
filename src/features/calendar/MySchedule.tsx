import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, dateKey, fmtDayLabel, fmtTime, todayKey } from '@/lib/format'
import { useSalon } from '@/hooks/useSalon'
import { Async, Badge, Button, Card, Empty, PageHeader, StatusBadge } from '@/components/ui'
import { useEvents } from './CalendarPage'

export default function MySchedule() {
  const { tz } = useSalon(); const [day, setDay] = useState(todayKey(tz))
  const q = useEvents(day, addDays(day, 6), true)
  return (
    <div>
      <PageHeader title="Jadwal Saya" desc="Pelanggan dan treatment yang ditugaskan kepada Anda" actions={<><Button variant="outline" size="sm" onClick={() => setDay(addDays(day, -7))}>← Minggu lalu</Button><Button variant="outline" size="sm" onClick={() => setDay(todayKey(tz))}>Minggu ini</Button><Button variant="outline" size="sm" onClick={() => setDay(addDays(day, 7))}>Minggu depan →</Button></>} />
      <Async q={q}>{(all) => (
        <div className="space-y-4">{Array.from({ length: 7 }, (_, i) => addDays(day, i)).map((d) => {
          const list = all.filter((e) => dateKey(e.start, tz) === d).sort((a, b) => a.start.localeCompare(b.start))
          return (
            <Card key={d}><div className="flex items-center justify-between border-b border-line px-4 py-2.5"><h3 className="text-sm font-semibold">{fmtDayLabel(d)}</h3><Badge>{list.length} jadwal</Badge></div>
              {!list.length ? <Empty title="Tidak ada jadwal" /> : <ul className="divide-y divide-line">{list.map((e) => (
                <li key={e.key} className="flex items-center gap-3 px-4 py-3"><div className="w-24 shrink-0 text-sm font-semibold tabular-nums">{fmtTime(e.start, tz)}–{fmtTime(e.end, tz)}</div>
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{e.title}</div><div className="truncate text-xs text-muted">{e.sub}</div></div>
                  <StatusBadge status={e.status} />{e.kind === 'session' && <Link className="text-[13px] font-medium text-brand" to="/app/programs">Buka</Link>}</li>))}</ul>}
            </Card>)
        })}</div>)}</Async>
    </div>
  )
}
