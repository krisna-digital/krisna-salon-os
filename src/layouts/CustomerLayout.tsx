import { createContext, useContext, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { Shell } from '@/components/Shell'
import { CUSTOMER_NAV } from '@/routes/nav'
import { brandVars } from '@/lib/brand'
import { Select } from '@/components/ui'
import type { Membership, SalonLite } from '@/types/db'

interface CustomerCtx { salon: SalonLite; membership: Membership; tz: string }
const Ctx = createContext<CustomerCtx | null>(null)

export function useCustomerSalon(): CustomerCtx { const v = useContext(Ctx); if (!v) throw new Error('outside CustomerLayout'); return v }
const KEY = 'krisna-customer-salon'

export default function CustomerLayout() {
  const { customerMemberships } = useAuth()
  const [id, setId] = useState<string | null>(() => { try { return localStorage.getItem(KEY) } catch { return null } })
  const m = customerMemberships.find((x) => x.salon_id === id) ?? customerMemberships[0]
  const value = useMemo(() => (m ? { salon: m.salons, membership: m, tz: m.salons.timezone } : null), [m])
  if (!m || !value) return <Navigate to="/" replace />
  const pick = (v: string) => { setId(v); try { localStorage.setItem(KEY, v) } catch { /* ignore */ } }
  return (
    <Ctx.Provider value={value}>
      <div style={brandVars(m.salons.brand_color)}>
        <Shell items={CUSTOMER_NAV} brandName={m.salons.name} brandLogo={m.salons.logo_path} subtitle="Akun pelanggan" notifTz={m.salons.timezone} notifSalonId={m.salon_id}
          sidebarTop={customerMemberships.length > 1 ? <Select value={m.salon_id} onChange={(e) => pick(e.target.value)} aria-label="Pilih salon">{customerMemberships.map((x) => <option key={x.salon_id} value={x.salon_id}>{x.salons.name}</option>)}</Select> : undefined} />
      </div>
    </Ctx.Provider>
  )
}
