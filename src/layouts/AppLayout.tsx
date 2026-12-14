import { Navigate, useLocation } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { SalonProvider, useSalon } from '@/hooks/useSalon'
import { useAuth } from '@/hooks/useAuth'
import { Select } from '@/components/ui'
import { Shell } from '@/components/Shell'
import { SALON_NAV } from '@/routes/nav'
import { brandVars } from '@/lib/brand'
import { Notice } from '@/components/ui'

function Inner() {
  const s = useSalon(); const loc = useLocation()
  const items = SALON_NAV.filter((n) => n.roles.includes(s.role))
  const allowed = items.some((n) => (n.end ? loc.pathname === n.to : loc.pathname === n.to || loc.pathname.startsWith(n.to + '/')))
  if (s.isTherapist && loc.pathname === '/app') return <Navigate to="/app/my" replace />
  if (!allowed && loc.pathname !== '/app/notifications') return <Navigate to={s.isTherapist ? '/app/my' : '/app'} replace />
  const switcher = (
    <div className="space-y-2">
      {s.allSalons.length > 1 && (
        <Select value={s.salonId} onChange={(e) => s.switchSalon(e.target.value)} aria-label="Pilih salon">{s.allSalons.map((m) => <option key={m.salon_id} value={m.salon_id}>{m.salons.name}</option>)}</Select>)}
      {s.branches.length > 1 && s.isFrontdesk && (
        <div className="flex items-center gap-2"><Building2 className="size-4 shrink-0 text-muted" />
          <Select value={s.branchId} onChange={(e) => s.setBranchId(e.target.value)} aria-label="Filter cabang"><option value="all">Semua cabang</option>{s.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></div>)}
      {s.salon.is_demo && <Notice tone="warn" className="py-1.5 text-xs">Data DEMO — bukan data produksi</Notice>}
    </div>)
  return (
    <div style={brandVars(s.salon.brand_color)}>
      <Shell items={items} brandName={s.salon.name} brandLogo={s.salon.logo_path} subtitle={roleLabel(s.role)} sidebarTop={s.allSalons.length > 1 || s.branches.length > 1 || s.salon.is_demo ? switcher : undefined} notifTz={s.tz} notifSalonId={s.salonId} />
    </div>
  )
}
const roleLabel = (r: string) => ({ owner: 'Pemilik', admin: 'Admin', cashier: 'Kasir', therapist: 'Therapist/Stylist', customer: 'Pelanggan' } as Record<string, string>)[r] ?? r

export default function AppLayout() {
  const { staffMemberships } = useAuth()
  if (!staffMemberships.length) return <Navigate to="/" replace />
  return <SalonProvider><Inner /></SalonProvider>
}
