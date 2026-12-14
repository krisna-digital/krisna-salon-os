import { supabase } from './supabase'

/**
 * Supabase invite / recovery links created by the Admin API return tokens in the URL hash
 * (#access_token=...), which collides with HashRouter. Supabase appends that fragment to whatever
 * redirect URL was used, so links can also arrive as #/reset-password#access_token=... — parse the
 * token segment wherever it starts. Consume it once at startup, then route to the proper page.
 */
export async function consumeAuthHash(): Promise<void> {
  const h = window.location.hash
  if (!h) return

  if (h.includes('access_token=')) {
    const at = h.indexOf('access_token=')
    const p = new URLSearchParams(h.slice(h.lastIndexOf('#', at) + 1))
    const access_token = p.get('access_token'); const refresh_token = p.get('refresh_token'); const type = p.get('type')
    if (access_token && refresh_token) {
      history.replaceState(null, '', window.location.pathname + window.location.search + '#/')
      await supabase.auth.setSession({ access_token, refresh_token }).catch(() => null)
      window.location.hash = type === 'invite' || type === 'recovery' ? '#/reset-password' : '#/'
      return
    }
  }

  // Expired or already-used links: GoTrue redirects back with #error=...&error_description=...
  if (h.includes('error_description=') || h.startsWith('#error=')) {
    window.location.hash = '#/reset-password'
  }
}
