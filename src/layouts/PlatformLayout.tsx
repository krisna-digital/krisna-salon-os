import { Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { Shell } from '@/components/Shell'
import { PLATFORM_NAV } from '@/routes/nav'

export default function PlatformLayout() {
  const { isPlatformAdmin } = useAuth()
  if (!isPlatformAdmin) return <Navigate to="/" replace />
  return <Shell items={PLATFORM_NAV} brandName="KRISNA DIGITAL" subtitle="Platform Owner" />
}
