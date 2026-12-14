import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/hooks/useAuth'
import { ThemeProvider } from '@/hooks/useTheme'
import { ToastProvider } from '@/hooks/useToast'
import { router } from '@/routes'
import { rpc } from '@/lib/supabase'
import { clearPendingJoin, getPendingJoin } from '@/pages/auth'

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } } })

/** After sign-in, finish a customer registration that was started on a salon's public page. Idempotent. */
function PendingJoin() {
  const { user, refresh } = useAuth()
  useEffect(() => {
    const slug = getPendingJoin()
    if (!user || !slug) return
    const m = (user.user_metadata ?? {}) as { full_name?: string; phone?: string }
    if (!m.full_name || !m.phone) { clearPendingJoin(); return }
    rpc('join_salon_as_customer', { p_slug: slug, p_full_name: m.full_name, p_phone: m.phone, p_email: user.email ?? null })
      .then(() => refresh()).catch(() => undefined).finally(clearPendingJoin)
  }, [user, refresh])
  return null
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <AuthProvider><PendingJoin /><RouterProvider router={router} /></AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
