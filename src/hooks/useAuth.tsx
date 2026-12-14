import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase, isConfigured } from '@/lib/supabase'
import type { Membership } from '@/types/db'

interface AuthState {
  loading: boolean; session: Session | null; user: User | null; memberships: Membership[]; isPlatformAdmin: boolean
  staffMemberships: Membership[]; customerMemberships: Membership[]
  signOut: () => Promise<void>; refresh: () => Promise<void>
}
const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [booted, setBooted] = useState(!isConfigured)

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setBooted(true) })
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === 'SIGNED_OUT') qc.clear() }) // never clear on INITIAL_SESSION: it would orphan in-flight public queries
    return () => sub.subscription.unsubscribe()
  }, [qc])

  const uid = session?.user.id
  const mem = useQuery({
    queryKey: ['me', uid], enabled: Boolean(uid), staleTime: 60_000,
    queryFn: async () => {
      const [m, pa] = await Promise.all([
        supabase.from('salon_members').select('id, salon_id, role, permissions, salons(id, slug, name, brand_color, logo_path, is_active, timezone)').eq('user_id', uid!).eq('is_active', true),
        supabase.from('platform_admins').select('user_id').eq('user_id', uid!).eq('is_active', true).maybeSingle(),
      ])
      return { memberships: ((m.data ?? []) as unknown as Membership[]).filter((x) => x.salons), isPlatformAdmin: Boolean(pa.data) }
    },
  })

  const signOut = useCallback(async () => { await supabase.auth.signOut(); qc.clear() }, [qc])
  const refresh = useCallback(async () => { await mem.refetch() }, [mem])
  const memberships = mem.data?.memberships ?? []
  const value = useMemo<AuthState>(() => ({
    loading: !booted || (Boolean(uid) && mem.isLoading), session, user: session?.user ?? null, memberships,
    isPlatformAdmin: mem.data?.isPlatformAdmin ?? false,
    staffMemberships: memberships.filter((m) => m.role !== 'customer'), customerMemberships: memberships.filter((m) => m.role === 'customer'),
    signOut, refresh,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [booted, uid, mem.isLoading, mem.data, session, signOut, refresh])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState { const v = useContext(Ctx); if (!v) throw new Error('useAuth outside AuthProvider'); return v }
