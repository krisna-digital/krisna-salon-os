import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase, run } from '@/lib/supabase'
import { useAuth } from './useAuth'
import type { Branch, Membership, Role, Salon } from '@/types/db'

interface SalonState {
  membership: Membership; salon: Salon; salonId: string; role: Role; tz: string
  branches: Branch[]; branchId: string | 'all'; setBranchId: (b: string | 'all') => void; defaultBranchId: string
  isOwner: boolean; isManager: boolean; isFrontdesk: boolean; isTherapist: boolean
  can: (perm: string) => boolean
  switchSalon: (id: string) => void; allSalons: Membership[]; refreshSalon: () => void
}
const Ctx = createContext<SalonState | null>(null)
const KEY = 'krisna-current-salon'
const read = (): string | null => { try { return localStorage.getItem(KEY) } catch { return null } }

export function SalonProvider({ children }: { children: ReactNode }) {
  const { staffMemberships } = useAuth()
  const [currentId, setCurrentId] = useState<string | null>(read)
  const membership = staffMemberships.find((m) => m.salon_id === currentId) ?? staffMemberships[0]
  const salonId = membership?.salon_id
  useEffect(() => { if (salonId) try { localStorage.setItem(KEY, salonId) } catch { /* ignore */ } }, [salonId])
  const [branchId, setBranchId] = useState<string | 'all'>('all')

  const salonQ = useQuery({
    queryKey: ['salon', salonId], enabled: Boolean(salonId),
    queryFn: () => run<Salon>(supabase.from('salons').select('*').eq('id', salonId!).single()),
  })
  const branchesQ = useQuery({
    queryKey: ['branches', salonId], enabled: Boolean(salonId),
    queryFn: () => run<Branch[]>(supabase.from('branches').select('*').eq('salon_id', salonId!).eq('is_active', true).order('name')),
  })

  const value = useMemo<SalonState | null>(() => {
    if (!membership || !salonQ.data || !branchesQ.data) return null
    const role = membership.role
    return {
      membership, salon: salonQ.data, salonId: membership.salon_id, role, tz: salonQ.data.timezone,
      branches: branchesQ.data, branchId, setBranchId, defaultBranchId: branchId !== 'all' ? branchId : (branchesQ.data[0]?.id ?? ''),
      isOwner: role === 'owner', isManager: role === 'owner' || role === 'admin', isFrontdesk: role !== 'therapist' && role !== 'customer', isTherapist: role === 'therapist',
      can: (p) => role === 'owner' || membership.permissions?.[p] === true,
      switchSalon: (id) => { setCurrentId(id); setBranchId('all') }, allSalons: staffMemberships,
      refreshSalon: () => { void salonQ.refetch(); void branchesQ.refetch() },
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [membership, salonQ.data, branchesQ.data, branchId, staffMemberships])

  if (!membership) return null
  if (!value) return <div className="grid min-h-dvh place-items-center text-sm text-muted">Memuat salon…</div>
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSalon(): SalonState { const v = useContext(Ctx); if (!v) throw new Error('useSalon outside SalonProvider'); return v }
