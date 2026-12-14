import { createClient } from '@supabase/supabase-js'
import { toAppError } from './errors'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && key && !url.includes('YOUR-PROJECT') && !key.includes('YOUR-ANON'))

// Only the public URL + anon/publishable key are ever used in the browser.
// PKCE keeps auth tokens out of the URL hash, which the HashRouter owns.
export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'public-anon-key-not-configured', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
})

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw toAppError(error)
  return data as T
}

/** Unwrap a PostgREST query builder result. */
export async function run<T>(q: PromiseLike<{ data: T | null; error: { message: string; details?: string | null; code?: string } | null }>): Promise<T> {
  const { data, error } = await q
  if (error) throw toAppError(error)
  return data as T
}

export async function callFunction<T = unknown>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let payload: { error?: string; message?: string; detail?: string } | null = null
    try { payload = await (error as { context?: Response }).context?.json() } catch { /* ignore */ }
    throw toAppError({ message: payload?.error ? `${payload.error}: ${payload.message ?? payload.detail ?? ''}` : error.message })
  }
  return data as T
}
