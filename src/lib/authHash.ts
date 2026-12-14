import { supabase } from './supabase'

/**
 * Supabase invite / email-confirmation links created by the Admin API return tokens in the URL hash
 * (#access_token=...), which collides with HashRouter. Consume them once at startup, then route to the proper page.
 */
export async function consumeAuthHash(): Promise<void> {
  const h = window.location.hash
  if (!h.startsWith('#access_token=') && !h.includes('&access_token=')) return
  const p = new URLSearchParams(h.slice(1))
  const access_token = p.get('access_token'); const refresh_token = p.get('refresh_token'); const type = p.get('type')
  history.replaceState(null, '', window.location.pathname + window.location.search + '#/')
  if (access_token && refresh_token) {
    await supabase.auth.setSession({ access_token, refresh_token })
    window.location.hash = type === 'invite' || type === 'recovery' ? '#/reset-password' : '#/'
  }
}
