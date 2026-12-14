// Creates a staff login (admin / cashier / therapist) for a salon.
// Authorization: caller must be an active OWNER of the salon (checked with the caller's own JWT through RLS-safe RPC, not a client-supplied role).
// The new user receives a password-recovery email so they set their own password; no password is ever returned or stored here.
import { adminClient, callerClient, corsHeaders, json, requireUser } from '../_shared/cors.ts'

const ROLES = ['admin', 'cashier', 'therapist']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'METHOD_NOT_ALLOWED' }, 405)
  const user = await requireUser(req)
  if (!user) return json(req, { error: 'UNAUTHENTICATED' }, 401)

  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json(req, { error: 'INVALID_JSON' }, 400) }
  const salonId = String(b.salon_id ?? ''); const role = String(b.role ?? ''); const email = String(b.email ?? '').trim().toLowerCase()
  const fullName = String(b.full_name ?? '').trim()
  if (!/^[0-9a-f-]{36}$/i.test(salonId) || !ROLES.includes(role) || !/^\S+@\S+\.\S+$/.test(email) || fullName.length < 2) return json(req, { error: 'INVALID_INPUT' }, 400)

  // Authorization with the caller's JWT: is_owner() reads auth.uid() from the token.
  const { data: isOwner, error: authErr } = await callerClient(req).rpc('is_owner', { p_salon: salonId })
  if (authErr || isOwner !== true) return json(req, { error: 'FORBIDDEN' }, 403)

  const admin = adminClient()
  // No hash here: Supabase appends #access_token=... and the app routes to /reset-password itself.
  const redirectTo = String(Deno.env.get('SITE_URL') ?? 'https://krisna-digital.github.io/krisna-salon-os/')
  let userId: string | null = null
  const { data: created, error: invErr } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { full_name: fullName, phone: b.phone ?? null } })
  if (invErr) {
    // user may already exist (e.g. works at another salon) → look them up by listing, then link
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
    userId = list?.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null
    if (!userId) return json(req, { error: 'INVITE_FAILED', detail: invErr.message }, 400)
  } else userId = created.user.id

  const permissions = (typeof b.permissions === 'object' && b.permissions) ? b.permissions : {}
  const { data: empId, error: provErr } = await admin.rpc('provision_staff', {
    p_salon: salonId, p_user: userId, p_role: role, p_full_name: fullName, p_phone: (b.phone as string) ?? null, p_email: email,
    p_position: (b.position as string) ?? null, p_branch: (b.branch_id as string) ?? null, p_permissions: permissions,
  })
  if (provErr) return json(req, { error: 'PROVISION_FAILED', detail: provErr.message }, 400)
  return json(req, { ok: true, employee_id: empId, invited: !invErr })
})
