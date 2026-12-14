import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { addDays, dateKey, daysInMonthGrid, fmtDayLabel, fmtDayShort, fmtMonthLabel, fmtTime, minutesOfDay, startOfWeek, todayKey, zonedToIso, hhmm } from '@/lib/format'
import { useRange } from '@/hooks/useDay'
import { Async, Badge, Button, ConfirmModal, Modal, PageHeader, Select, STATUS, Notice } from '@/components/ui'
import { cn } from '@/lib/cn'
import { useEmployees, useResources } from '@/features/shared/queries'
import type { Appointment, Session } from '@/types/db'

type View = 'day' | 'week' | 'month'; type Group = 'therapist' | 'bed' | 'branch'
export interface Ev { key: string; kind: 'appt' | 'session'; id: string; apptId: string; start: string; end: string; title: string; sub: string; status: string; emp: string | null; res: string | null; branch: string; badge?: string; movable: boolean }
const H0 = 8, H1 = 21, PX = 56 // visible hours and pixels per hour

export function useEvents(from: string, to: string, onlyMine = false) {
  const { salonId, tz, branchId } = useSalon(); const r = useRange(from, to, tz); const emps = useEmployees(); const res = useResources()
  return useQuery({
    queryKey: ['calendar', salonId, branchId, from, to, onlyMine], enabled: Boolean(emps.data && res.data), refetchInterval: 45_000,
    queryFn: async (): Promise<Ev[]> => {
      const bed = new Map((res.data ?? []).map((x) => [x.id, x]))
      let aq = supabase.from('appointment_items').select('*, appointments!inner(id, status, branch_id, source, customer_id, customers(full_name))').eq('salon_id', salonId).not('starts_at', 'is', null).lt('starts_at', r.end).gt('ends_at', r.start).not('status', 'in', '(cancelled,no_show)')
      let sq = supabase.from('treatment_sessions').select('*, customers(full_name), treatment_plans(name)').eq('salon_id', salonId).not('starts_at', 'is', null).lt('starts_at', r.end).gt('ends_at', r.start).not('status', 'in', '(cancelled,no_show)')
      if (branchId !== 'all') { aq = aq.eq('appointments.branch_id', branchId); sq = sq.eq('branch_id', branchId) }
      const [a, s] = await Promise.all([run<(Appointment['appointment_items'] extends (infer I)[] | undefined ? I : never & { appointments: { id: string; status: string; branch_id: string; customers: { full_name: string } | null } })[]>(aq), run<Session[]>(sq)])
      const out: Ev[] = []
      for (const i of a as unknown as { id: string; appointment_id: string; service_name: string; employee_id: string | null; resource_id: string | null; starts_at: string; ends_at: string; status: string; appointments: { status: string; branch_id: string; customers: { full_name: string } | null } }[]) {
        const kind = i.resource_id ? bed.get(i.resource_id)?.kind : null
        out.push({ key: 'i' + i.id, kind: 'appt', id: i.id, apptId: i.appointment_id, start: i.starts_at, end: i.ends_at, title: i.appointments.customers?.full_name ?? '—', sub: i.service_name, status: i.appointments.status,
          emp: i.employee_id, res: i.resource_id, branch: i.appointments.branch_id, badge: kind === 'alternative' ? 'Fasilitas alt.' : !i.resource_id ? 'Overbooking' : undefined, movable: ['pending', 'confirmed'].includes(i.appointments.status) })
      }
      for (const x of s) out.push({ key: 's' + x.id, kind: 'session', id: x.id, apptId: x.id, start: x.starts_at!, end: x.ends_at!, title: x.customers?.full_name ?? '—', sub: `${x.treatment_plans?.name ?? 'Program'} · sesi ${x.session_no}`, status: x.status, emp: x.employee_id, res: x.resource_id, branch: x.branch_id, movable: ['scheduled', 'confirmed'].includes(x.status), badge: !x.resource_id ? 'Overbooking' : bed.get(x.resource_id)?.kind === 'alternative' ? 'Fasilitas alt.' : undefined })
      return onlyMine ? out.filter((e) => e.emp) : out
    },
  })
}

function EventChip({ e, tz, style, onClick, draggable, onDragStart }: { e: Ev; tz: string; style?: React.CSSProperties; onClick: () => void; draggable?: boolean; onDragStart?: (ev: React.DragEvent) => void }) {
  const c = STATUS[e.status]?.color ?? '#64748b'
  return (
    <button onClick={onClick} draggable={draggable} onDragStart={onDragStart} style={{ ...style, borderLeftColor: c, background: `color-mix(in srgb, ${c} 14%, var(--surface))` }}
      className={cn('absolute overflow-hidden rounded-md border border-line border-l-4 px-1.5 py-0.5 text-left text-[11px] leading-tight shadow-sm transition-shadow hover:z-10 hover:shadow-md', e.badge && 'ring-1 ring-warn', draggable && 'cursor-grab active:cursor-grabbing')}>
      <div className="truncate font-semibold">{fmtTime(e.start, tz)} {e.title}</div><div className="truncate text-muted">{e.sub}</div>{e.badge && <div className="truncate font-medium text-warn">{e.badge}</div>}
    </button>)
}

export default function CalendarPage() {
  const { tz, branchId, branches, isFrontdesk, salonId } = useSalon(); const { run: act, busy } = useRunner()
  const [view, setView] = useState<View>('day'); const [group, setGroup] = useState<Group>('therapist'); const [day, setDay] = useState(todayKey(tz))
  const [filter, setFilter] = useState(''); const [open, setOpen] = useState<Ev | null>(null)
  const [drop, setDrop] = useState<{ ev: Ev; start: string; col: string } | null>(null); const [dropErr, setDropErr] = useState<string | null>(null)
  const emps = useEmployees(true); const res = useResources()
  const range = useMemo(() => view === 'day' ? [day, day] : view === 'week' ? [startOfWeek(day), addDays(startOfWeek(day), 6)] : (() => { const g = daysInMonthGrid(day.slice(0, 7)); return [g[0], g[41]] })(), [view, day])
  const q = useEvents(range[0], range[1])
  const step = (n: number) => setDay(view === 'day' ? addDays(day, n) : view === 'week' ? addDays(day, 7 * n) : addDays(day.slice(0, 7) + '-15', 30 * n))
  const beds = (res.data ?? []).filter((r) => r.is_active && (branchId === 'all' || r.branch_id === branchId))
  const columns = group === 'therapist' ? (emps.data ?? []).filter((e) => branchId === 'all' || !e.branch_id || e.branch_id === branchId).map((e) => ({ id: e.id, label: e.full_name }))
    : group === 'bed' ? [...beds.map((b) => ({ id: b.id, label: b.name })), { id: '__none', label: 'Overbooking' }] : branches.map((b) => ({ id: b.id, label: b.name }))
  const colOf = (e: Ev) => group === 'therapist' ? e.emp ?? '' : group === 'bed' ? e.res ?? '__none' : e.branch

  const onDropTo = (e: React.DragEvent, col: string, dayKey: string) => {
    e.preventDefault(); const raw = e.dataTransfer.getData('text/plain'); const ev = q.data?.find((x) => x.key === raw); if (!ev || !ev.movable) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(); const mins = Math.round(((e.clientY - rect.top) / PX * 60 + H0 * 60) / 15) * 15
    setDropErr(null); setDrop({ ev, start: zonedToIso(dayKey, hhmm(Math.max(H0 * 60, Math.min(mins, H1 * 60 - 15))), tz), col })
  }
  async function confirmDrop() {
    if (!drop) return; const { ev, start, col } = drop
    const specs = ev.kind === 'appt' && group === 'therapist' && col && col !== ev.emp ? [{ item_id: ev.id, employee_id: col }] : []
    const r = await act(() => ev.kind === 'appt'
      ? rpc('reschedule_appointment', { p_appointment: ev.apptId, p_new_start: start, p_specs: specs, p_override: null, p_resource: group === 'bed' && col && col !== '__none' ? col : null })
      : rpc('reschedule_treatment_session', { p_session: ev.id, p_new_start: start, p_employee: group === 'therapist' && col ? col : null, p_resource: group === 'bed' && col && col !== '__none' ? col : null, p_reason: 'Dipindahkan dari kalender' }),
      { silent: true, ok: 'Jadwal dipindahkan', invalidate: ['calendar', 'bookings', 'dashboard', 'programs'] })
    if (r.ok) setDrop(null); else setDropErr((r.error as Error).message)
  }
  const evs = (q.data ?? [])
  const nowMin = minutesOfDay(new Date().toISOString(), tz)
  const hours = Array.from({ length: H1 - H0 }, (_, i) => H0 + i)

  const Grid = ({ cols, dayKey, labelFor, pick }: { cols: { id: string; label: string }[]; dayKey: string; labelFor?: (c: { id: string; label: string }) => string; pick: (e: Ev, c: string) => boolean }) => (
    <div className="scroll-x rounded-card border border-line bg-surface">
      <div className="flex min-w-fit">
        <div className="sticky left-0 z-10 w-12 shrink-0 border-r border-line bg-surface"><div className="h-9 border-b border-line" />
          {hours.map((h) => <div key={h} style={{ height: PX }} className="border-b border-line pr-1 text-right text-[10px] text-faint">{String(h).padStart(2, '0')}.00</div>)}</div>
        {cols.map((c) => (
          <div key={c.id} className="min-w-[140px] flex-1 border-r border-line last:border-r-0">
            <div className="flex h-9 items-center justify-center truncate border-b border-line px-2 text-xs font-semibold">{labelFor ? labelFor(c) : c.label}</div>
            <div className="relative" style={{ height: PX * (H1 - H0) }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDropTo(e, c.id, dayKey)}>
              {hours.map((h) => <div key={h} style={{ height: PX }} className="border-b border-line/70" />)}
              {dayKey === todayKey(tz) && nowMin >= H0 * 60 && nowMin <= H1 * 60 && <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-danger" style={{ top: ((nowMin - H0 * 60) / 60) * PX }} />}
              {evs.filter((e) => dateKey(e.start, tz) === dayKey && pick(e, c.id)).map((e) => {
                const s = Math.max(minutesOfDay(e.start, tz), H0 * 60); const en = Math.min(minutesOfDay(e.end, tz) || H1 * 60, H1 * 60)
                return <EventChip key={e.key} e={e} tz={tz} onClick={() => setOpen(e)} draggable={isFrontdesk && e.movable} onDragStart={(ev) => ev.dataTransfer.setData('text/plain', e.key)}
                  style={{ top: ((s - H0 * 60) / 60) * PX, height: Math.max(((en - s) / 60) * PX - 2, 22), left: 3, right: 3 }} />
              })}
            </div>
          </div>))}
      </div>
    </div>)

  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(day), i)); const grid = daysInMonthGrid(day.slice(0, 7))
  return (
    <div>
      <PageHeader title="Kalender" desc="Booking, treatment berlangsung, sesi program, dan pemakaian bed"
        actions={<>
          <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">{(['day', 'week', 'month'] as View[]).map((v) => <button key={v} onClick={() => setView(v)} className={cn('rounded-md px-3 py-1.5 text-[13px] font-medium', view === v ? 'bg-brand text-brandfg' : 'text-muted')}>{{ day: 'Harian', week: 'Mingguan', month: 'Bulanan' }[v]}</button>)}</div>
        </>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => step(-1)} aria-label="Sebelumnya"><ChevronLeft className="size-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => setDay(todayKey(tz))}>Hari ini</Button>
        <Button variant="outline" size="icon" onClick={() => step(1)} aria-label="Berikutnya"><ChevronRight className="size-4" /></Button>
        <div className="mx-1 text-sm font-semibold">{view === 'month' ? fmtMonthLabel(day.slice(0, 7)) : view === 'day' ? fmtDayLabel(day) : `${fmtDayShort(week[0])} – ${fmtDayShort(week[6])}`}</div>
        <div className="ml-auto flex gap-2">
          {view !== 'month' && <Select value={group} onChange={(e) => { setGroup(e.target.value as Group); setFilter('') }} className="w-auto" aria-label="Tampilan per"><option value="therapist">Per therapist</option><option value="bed">Per bed</option><option value="branch">Per cabang</option></Select>}
          {view === 'week' && <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto" aria-label="Filter"><option value="">Semua {group === 'therapist' ? 'therapist' : group === 'bed' ? 'bed' : 'cabang'}</option>{columns.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select>}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">{['pending', 'confirmed', 'arrived', 'in_progress', 'completed'].map((s) => <span key={s} className="inline-flex items-center gap-1"><i className="size-2.5 rounded-sm" style={{ background: STATUS[s].color }} />{STATUS[s].label}</span>)}<span className="inline-flex items-center gap-1"><i className="size-2.5 rounded-sm ring-1 ring-warn" />Override kapasitas</span></div>
      <Async q={q}>{() => (
        view === 'day' ? <Grid cols={columns} dayKey={day} pick={(e, c) => colOf(e) === c} />
        : view === 'week' ? <WeekGrid week={week} evs={evs} group={group} filter={filter} tz={tz} onOpen={setOpen} onDrop={onDropTo} canMove={isFrontdesk} hours={hours} nowMin={nowMin} />
        : (
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-card border border-line bg-line">
            {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => <div key={d} className="bg-surface2 py-1.5 text-center text-xs font-medium text-muted">{d}</div>)}
            {grid.map((d) => { const list = evs.filter((e) => dateKey(e.start, tz) === d); const inMonth = d.slice(0, 7) === day.slice(0, 7)
              return <button key={d} onClick={() => { setDay(d); setView('day') }} className={cn('min-h-20 bg-surface p-1.5 text-left align-top transition-colors hover:bg-surface2 md:min-h-24', !inMonth && 'opacity-45')}>
                <div className={cn('mb-1 grid size-6 place-items-center rounded-full text-xs', d === todayKey(tz) && 'bg-brand font-semibold text-brandfg')}>{Number(d.slice(8))}</div>
                {list.slice(0, 2).map((e) => <div key={e.key} className="mb-0.5 hidden truncate rounded px-1 text-[10px] md:block" style={{ background: `color-mix(in srgb, ${STATUS[e.status]?.color} 18%, var(--surface))` }}>{fmtTime(e.start, tz)} {e.title}</div>)}
                {list.length > 0 && <Badge tone="brand">{list.length}</Badge>}</button> })}
          </div>))}
      </Async>
      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open?.title ?? ''} description={open?.sub}>
        {open && <div className="space-y-2 text-sm"><div className="flex items-center justify-between"><span className="text-muted">Waktu</span><b>{fmtDayLabel(dateKey(open.start, tz))}, {fmtTime(open.start, tz)}–{fmtTime(open.end, tz)}</b></div>
          <div className="flex items-center justify-between"><span className="text-muted">Therapist</span><b>{emps.data?.find((e) => e.id === open.emp)?.full_name ?? '—'}</b></div>
          <div className="flex items-center justify-between"><span className="text-muted">Bed</span><b>{open.res ? res.data?.find((r) => r.id === open.res)?.name : 'Tanpa bed'}</b></div>
          <div className="flex items-center justify-between"><span className="text-muted">Status</span><Badge tone={STATUS[open.status]?.tone}>{STATUS[open.status]?.label}</Badge></div>
          {open.badge && <Notice tone="warn">{open.badge}</Notice>}
          <p className="pt-2 text-xs text-muted">Kelola status dan konfirmasi di halaman {open.kind === 'appt' ? 'Booking' : 'Program Treatment'}.</p></div>}
      </Modal>
      <ConfirmModal open={Boolean(drop)} onClose={() => { setDrop(null); setDropErr(null) }} busy={busy} title="Pindahkan jadwal?" confirmLabel="Pindahkan"
        text={<div className="space-y-2"><p>{drop?.ev.title} — {drop?.ev.sub}<br />Jadwal baru: <b>{drop && `${fmtDayLabel(dateKey(drop.start, tz))}, ${fmtTime(drop.start, tz)}`}</b></p><p className="text-xs">Server memeriksa ulang bed, therapist, keahlian, dan jam operasional sebelum menyimpan.</p>{dropErr && <Notice tone="danger">{dropErr}</Notice>}</div>} onConfirm={confirmDrop} />
      <input type="hidden" value={salonId} readOnly />
    </div>
  )
}

function WeekGrid({ week, evs, group, filter, tz, onOpen, onDrop, canMove, hours, nowMin }: { week: string[]; evs: Ev[]; group: Group; filter: string; tz: string; onOpen: (e: Ev) => void; onDrop: (e: React.DragEvent, col: string, day: string) => void; canMove: boolean; hours: number[]; nowMin: number }) {
  const colOf = (e: Ev) => group === 'therapist' ? e.emp ?? '' : group === 'bed' ? e.res ?? '__none' : e.branch
  return (
    <div className="scroll-x rounded-card border border-line bg-surface">
      <div className="flex min-w-fit">
        <div className="sticky left-0 z-10 w-12 shrink-0 border-r border-line bg-surface"><div className="h-9 border-b border-line" />{hours.map((h) => <div key={h} style={{ height: PX }} className="border-b border-line pr-1 text-right text-[10px] text-faint">{String(h).padStart(2, '0')}.00</div>)}</div>
        {week.map((d) => (
          <div key={d} className="min-w-[120px] flex-1 border-r border-line last:border-r-0">
            <div className={cn('flex h-9 items-center justify-center border-b border-line text-xs font-semibold', d === todayKey(tz) && 'text-brand')}>{fmtDayShort(d)}</div>
            <div className="relative" style={{ height: PX * hours.length }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, filter, d)}>
              {hours.map((h) => <div key={h} style={{ height: PX }} className="border-b border-line/70" />)}
              {d === todayKey(tz) && nowMin >= H0 * 60 && nowMin <= H1 * 60 && <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-danger" style={{ top: ((nowMin - H0 * 60) / 60) * PX }} />}
              {evs.filter((e) => dateKey(e.start, tz) === d && (!filter || colOf(e) === filter)).map((e) => {
                const s = Math.max(minutesOfDay(e.start, tz), H0 * 60); const en = Math.min(minutesOfDay(e.end, tz) || H1 * 60, H1 * 60)
                return <EventChip key={e.key} e={e} tz={tz} onClick={() => onOpen(e)} draggable={canMove && e.movable} onDragStart={(ev) => ev.dataTransfer.setData('text/plain', e.key)} style={{ top: ((s - H0 * 60) / 60) * PX, height: Math.max(((en - s) / 60) * PX - 2, 22), left: 2, right: 2 }} />
              })}
            </div>
          </div>))}
      </div>
    </div>)
}
