import { useMemo } from 'react'
import { addDays, zonedToIso } from '@/lib/format'
/** ISO instants bounding a local day range [from, to] (inclusive dates) in the salon timezone. */
export function useRange(from: string, to: string, tz: string) {
  return useMemo(() => ({ start: zonedToIso(from, '00:00', tz), end: zonedToIso(addDays(to, 1), '00:00', tz) }), [from, to, tz])
}
