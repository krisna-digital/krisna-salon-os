import { dateKey, fmtDayLabel, fmtTime } from './format'

export function parseNext(next: string | null | undefined, tz: string): { day: string; time: string } | null {
  if (!next || next === 'none') return null
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(next)) return { day: next.slice(0, 10), time: next.slice(11, 16) } // local wall-clock from DB error detail
  return { day: dateKey(next, tz), time: fmtTime(next, tz).replace('.', ':') }
}
/** "Slot penuh! Seluruh bed sedang digunakan. Slot berikutnya diperkirakan tersedia pukul 13.00." */
export function fullSlotMessage(next: string | null | undefined, tz: string, requestedDay?: string): string {
  const base = 'Slot penuh! Seluruh bed sedang digunakan.'
  const p = parseNext(next, tz)
  if (!p) return `${base} Belum ada slot kosong dalam 14 hari ke depan.`
  const t = p.time.replace(':', '.')
  return `${base} Slot berikutnya diperkirakan tersedia ${requestedDay && requestedDay !== p.day ? `${fmtDayLabel(p.day)} ` : ''}pukul ${t}.`
}
