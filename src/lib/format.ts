const TZ_LABEL: Record<string, string> = { 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT' }
export const tzLabel = (tz: string) => TZ_LABEL[tz] ?? tz

export const rupiah = (n: number | string | null | undefined) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n ?? 0))
export const num = (n: number | string | null | undefined, max = 2) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: max }).format(Number(n ?? 0))

function parts(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== 'literal') o[p.type] = Number(p.value)
  return o
}
function tzOffsetMs(utcMs: number, tz: string) {
  const p = parts(utcMs, tz)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utcMs / 1000) * 1000
}

/** Convert a wall-clock date (YYYY-MM-DD) + time (HH:mm) in a salon timezone to an ISO instant. */
export function zonedToIso(date: string, time: string, tz: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm)
  const off1 = tzOffsetMs(guess, tz)
  let t = guess - off1
  const off2 = tzOffsetMs(t, tz)
  if (off2 !== off1) t = guess - off2
  return new Date(t).toISOString()
}

export function dateKey(iso: string | Date, tz: string): string {
  const p = parts(new Date(iso).getTime(), tz)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}
export const todayKey = (tz: string) => dateKey(new Date(), tz)
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}
export const weekdayOf = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay()
export function startOfWeek(key: string) { const w = weekdayOf(key); return addDays(key, -((w + 6) % 7)) } // Monday
export const monthKey = (key: string) => key.slice(0, 7)
export function daysInMonthGrid(ym: string): string[] {
  const first = `${ym}-01`; const start = startOfWeek(first); const out: string[] = []
  for (let i = 0; i < 42; i++) out.push(addDays(start, i))
  return out
}

export const minutesOfDay = (iso: string, tz: string) => { const p = parts(new Date(iso).getTime(), tz); return p.hour * 60 + p.minute }
export const fmtTime = (iso: string | null | undefined, tz: string) => iso ? new Intl.DateTimeFormat('id-ID', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)) : '-'
export const fmtDate = (iso: string | null | undefined, tz: string) => iso ? new Intl.DateTimeFormat('id-ID', { timeZone: tz, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : '-'
export const fmtDateShort = (iso: string | null | undefined, tz: string) => iso ? new Intl.DateTimeFormat('id-ID', { timeZone: tz, day: '2-digit', month: 'short' }).format(new Date(iso)) : '-'
export const fmtDateTime = (iso: string | null | undefined, tz: string) => iso ? `${fmtDate(iso, tz)}, ${fmtTime(iso, tz)} ${tzLabel(tz)}` : '-'
export const fmtDayLabel = (key: string) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${key}T00:00:00Z`))
export const fmtDayShort = (key: string) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', weekday: 'short', day: 'numeric' }).format(new Date(`${key}T00:00:00Z`))
export const fmtMonthLabel = (ym: string) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${ym}-01T00:00:00Z`))
export const durationLabel = (min: number) => min >= 60 ? `${Math.floor(min / 60)} jam${min % 60 ? ` ${min % 60} mnt` : ''}` : `${min} mnt`
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
export const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('')
