// Platform owner (KRISNA DIGITAL) onboards a new salon: invites the salon owner by email and provisions the tenant.
// Authorization: caller must be an active row in platform_admins (verified server-side).
import { adminClient, callerClient, corsHeaders, json, requireUser } from '../_shared/cors.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'METHOD_NOT_ALLOWED' }, 405)
  const user = await requireUser(req)
  if (!user) return json(req, { error: 'UNAUTHENTICATED' }, 401)
  const { data: isAdmin } = await callerClient(req).rpc('is_platform_admin')
  if (isAdmin !== true) return json(req, { error: 'FORBIDDEN' }, 403)

  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json(req, { error: 'INVALID_JSON' }, 400) }
  const name = String(b.name ?? '').trim(); const slug = String(b.slug ?? '').trim().toLowerCase(); const email = String(b.owner_email ?? '').trim().toLowerCase()
  if (name.length < 2 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !/^\S+@\S+\.\S+$/.test(email)) return json(req, { error: 'INVALID_INPUT' }, 400)

  const admin = adminClient()
  // No hash here: Supabase appends #access_token=... and the app routes to /reset-password itself.
  const redirectTo = String(Deno.env.get('SITE_URL') ?? 'https://krisna-digital.github.io/krisna-salon-os/')
  let ownerId: string | null = null
  const { data: inv, error: invErr } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { full_name: String(b.owner_name ?? '') } })
  if (invErr) {
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
    ownerId = list?.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null
    if (!ownerId) return json(req, { error: 'INVITE_FAILED', detail: invErr.message }, 400)
  } else ownerId = inv.user.id

  // Run the provisioning RPC as the platform admin so audit rows record the real actor.
  const { data: salonId, error } = await callerClient(req).rpc('platform_provision_salon', {
    p_name: name, p_slug: slug, p_owner: ownerId, p_plan_code: String(b.plan_code ?? 'starter'), p_brand: String(b.brand_color ?? '#0f766e'),
  })
  if (error) return json(req, { error: 'PROVISION_FAILED', detail: error.message }, 400)
  return json(req, { ok: true, salon_id: salonId, owner_id: ownerId })
})
