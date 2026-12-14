// WhatsApp Business / provider integration point (NOT enabled by default).
// The web app currently opens WhatsApp via wa.me links with a prepared message (manual send by staff) — that is NOT automatic delivery.
// To enable automatic sending: set WA_PROVIDER_URL + WA_PROVIDER_TOKEN (any HTTPS gateway/WhatsApp Business Platform proxy) and call this function.
import { callerClient, corsHeaders, json, requireUser } from '../_shared/cors.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  const user = await requireUser(req)
  if (!user) return json(req, { error: 'UNAUTHENTICATED' }, 401)
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json(req, { error: 'INVALID_JSON' }, 400) }
  const salonId = String(b.salon_id ?? '')
  const { data: ok } = await callerClient(req).rpc('is_frontdesk', { p_salon: salonId })
  if (ok !== true) return json(req, { error: 'FORBIDDEN' }, 403)
  const url = Deno.env.get('WA_PROVIDER_URL'); const token = Deno.env.get('WA_PROVIDER_TOKEN')
  if (!url || !token) return json(req, { error: 'PROVIDER_NOT_CONFIGURED', message: 'Pengiriman WhatsApp otomatis belum dikonfigurasi. Gunakan tombol wa.me untuk pengiriman manual.' }, 501)
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ to: b.to, message: b.message }) })
  return r.ok ? json(req, { ok: true }) : json(req, { error: `PROVIDER_HTTP_${r.status}` }, 502)
})
