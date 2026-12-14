import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useToast } from './useToast'
import { errMsg } from '@/lib/errors'

export type Result<T> = { ok: true; data: T } | { ok: false; error: unknown }

/** Runs an async action with busy state, success/error toasts and query invalidation. */
export function useRunner() {
  const toast = useToast(); const qc = useQueryClient(); const [busy, setBusy] = useState(false)
  const run = useCallback(async <T,>(fn: () => Promise<T>, opts: { ok?: string; invalidate?: string[]; silent?: boolean } = {}): Promise<Result<T>> => {
    setBusy(true)
    try {
      const data = await fn()
      if (opts.ok) toast.push('success', opts.ok)
      for (const k of opts.invalidate ?? []) await qc.invalidateQueries({ queryKey: [k] })
      return { ok: true, data }
    } catch (error) {
      if (!opts.silent) toast.push('error', errMsg(error))
      return { ok: false, error }
    } finally { setBusy(false) }
  }, [toast, qc])
  return { run, busy }
}
