import { useState } from 'react'
import { useSalon } from '@/hooks/useSalon'
import { useRange } from '@/hooks/useDay'
import { addDays, todayKey } from '@/lib/format'
import { Input } from '@/components/ui'

/** Date range controls (salon timezone). `start`/`end` are ISO instants, `from`/`to` are date keys (inclusive). */
export function useDateRange(days = 30) {
  const { tz } = useSalon(); const today = todayKey(tz)
  const [from, setFrom] = useState(addDays(today, -(days - 1))); const [to, setTo] = useState(today)
  const r = useRange(from, to, tz)
  const controls = (
    <div className="flex items-center gap-1.5">
      <Input aria-label="Dari tanggal" className="w-40" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
      <span className="text-muted">–</span>
      <Input aria-label="Sampai tanggal" className="w-40" type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
    </div>
  )
  return { from, to, start: r.start, end: r.end, controls }
}
