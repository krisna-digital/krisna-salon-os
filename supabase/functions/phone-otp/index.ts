// Phone verification structure. NO SMS provider is bundled: OTP delivery is OFF until you configure one.
// Env: OTP_PROVIDER = "twilio" | "zenziva" | "custom-webhook"  (unset → returns PROVIDER_NOT_CONFIGURED, nothing is "faked")
//      OTP_WEBHOOK_URL (+ OTP_WEBHOOK_TOKEN) for generic HTTPS delivery providers.
// Codes are stored hashed (SHA-256 + per-row salt) in customer_phone_verifications, expire in 10 minutes, max 5 attempts.
import { adminClient, corsHeaders, json, requireUser } from '../_shared/cors.ts'

const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (x) => x.toString(16).padStart(2, '0')).join('')

async function deliver(phone: string, code: string): Promise<{ ok: boolean; provider: string; error?: string }> {
  const provider = Deno.env.get('OTP_PROVIDER')
  if (!provider) return { ok: false, provider: 'unconfigured', error: 'PROVIDER_NOT_CONFIGURED' }
  if (provider === 'custom-webhook') {
    const url = Deno.env.get('OTP_WEBHOOK_URL'); if (!url) return { ok: false, provider, error: 'OTP_WEBHOOK_URL_MISSING' }
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('OTP_WEBHOOK_TOKEN') ?? ''}` }, body: JSON.stringify({ to: phone, message: `Kode verifikasi KRISNA SalonOS: ${code}` }) })
    return r.ok ? { ok: true, provider } : { ok: false, provider, error: `PROVIDER_HTTP_${r.status}` }
  }
  // Add provider adapters (Twilio, Zenziva, etc.) here following docs/INTEGRATIONS.md.
  return { ok: false, provider, error: 'PROVIDER_ADAPTER_NOT_IMPLEMENTED' }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  const user = await requireUser(req)
  if (!user) return json(req, { error: 'UNAUTHENTICATED' }, 401)
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json(req, { error: 'INVALID_JSON' }, 400) }
  const admin = adminClient()
  const action = String(b.action ?? '')

  if (action === 'send') {
    const phone = String(b.phone ?? '').replace(/[^\d+]/g, '')
    if (phone.length < 8) return json(req, { error: 'INVALID_PHONE' }, 400)
    const since = new Date(Date.now() - 60_000).toISOString()
    const { count } = await admin.from('customer_phone_verifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since)
    if ((count ?? 0) > 0) return json(req, { error: 'RATE_LIMITED' }, 429)
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
    const salt = crypto.randomUUID()
    const sent = await deliver(phone, code)
    await admin.from('customer_phone_verifications').insert({ user_id: user.id, phone, code_hash: `${salt}:${await sha(salt + code)}`, provider: sent.provider, expires_at: new Date(Date.now() + 10 * 60_000).toISOString() })
    if (!sent.ok) return json(req, { error: sent.error, message: 'Pengiriman OTP belum dikonfigurasi oleh KRISNA DIGITAL.' }, 501)
    return json(req, { ok: true })
  }

  if (action === 'verify') {
    const code = String(b.code ?? '')
    const { data: row } = await admin.from('customer_phone_verifications').select('*').eq('user_id', user.id).is('verified_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (!row || new Date(row.expires_at) < new Date() || row.attempts >= 5) return json(req, { error: 'CODE_EXPIRED' }, 400)
    await admin.from('customer_phone_verifications').update({ attempts: row.attempts + 1 }).eq('id', row.id)
    const [salt, hash] = String(row.code_hash).split(':')
    if (hash !== await sha(salt + code)) return json(req, { error: 'CODE_INVALID' }, 400)
    await admin.from('customer_phone_verifications').update({ verified_at: new Date().toISOString() }).eq('id', row.id)
    // Mark every customer record of this user whose phone matches the verified number.
    await admin.from('customers').update({ phone_verified_at: new Date().toISOString() }).eq('user_id', user.id).eq('phone', row.phone)
    return json(req, { ok: true })
  }
  return json(req, { error: 'UNKNOWN_ACTION' }, 400)
})
