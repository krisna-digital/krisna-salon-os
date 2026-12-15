import { lazy, Suspense, type ReactNode } from 'react'
import { createHashRouter, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { Loading } from '@/components/ui'
import { isConfigured } from '@/lib/supabase'
import Landing from '@/pages/Landing'
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/pages/auth'
import { NotFound, RouteError, SetupNeeded } from '@/pages/Misc'
import { PublicBookPage, PublicSalonPage } from '@/pages/PublicSalon'
import AppLayout from '@/layouts/AppLayout'
import CustomerLayout from '@/layouts/CustomerLayout'
import PlatformLayout from '@/layouts/PlatformLayout'

const L = (f: () => Promise<{ default: React.ComponentType }>) => { const C = lazy(f); return <Suspense fallback={<Loading />}><C /></Suspense> }

function RequireAuth({ children }: { children?: ReactNode }) {
  const { user, loading } = useAuth(); const loc = useLocation()
  if (!isConfigured) return <SetupNeeded />
  if (loading) return <Loading />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  return <>{children ?? <Outlet />}</>
}
function Root() { return isConfigured ? <Outlet /> : <SetupNeeded /> }

export const router = createHashRouter([
  {
    element: <Root />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/s/:slug', element: <PublicSalonPage /> },
      { path: '/s/:slug/book', element: <PublicBookPage /> },
      {
        path: '/me', element: <RequireAuth><CustomerLayout /></RequireAuth>,
        children: [
          { index: true, element: L(() => import('@/features/customer-portal/Home')) },
          { path: 'book', element: L(() => import('@/features/customer-portal/Book')) },
          { path: 'upcoming', element: L(() => import('@/features/customer-portal/Upcoming')) },
          { path: 'programs', element: L(() => import('@/features/customer-portal/Programs')) },
          { path: 'history', element: L(() => import('@/features/customer-portal/History')) },
          { path: 'transactions', element: L(() => import('@/features/customer-portal/Transactions')) },
          { path: 'profile', element: L(() => import('@/features/customer-portal/Profile')) },
        ],
      },
      {
        path: '/app', element: <RequireAuth><AppLayout /></RequireAuth>,
        children: [
          { index: true, element: L(() => import('@/features/dashboard/Dashboard')) },
          { path: 'my', element: L(() => import('@/features/calendar/MySchedule')) },
          { path: 'calendar', element: L(() => import('@/features/calendar/CalendarPage')) },
          { path: 'bookings', element: L(() => import('@/features/booking/BookingsPage')) },
          { path: 'customers', element: L(() => import('@/features/customers/CustomersPage')) },
          { path: 'customers/:id', element: L(() => import('@/features/customers/CustomerDetail')) },
          { path: 'programs', element: L(() => import('@/features/treatment-programs/ProgramsPage')) },
          { path: 'services', element: L(() => import('@/features/services/ServicesPage')) },
          { path: 'employees', element: L(() => import('@/features/employees/EmployeesPage')) },
          { path: 'commissions', element: L(() => import('@/features/commissions/CommissionsPage')) },
          { path: 'pos', element: L(() => import('@/features/pos/PosPage')) },
          { path: 'transactions', element: L(() => import('@/features/pos/TransactionsPage')) },
          { path: 'inventory', element: L(() => import('@/features/inventory/InventoryPage')) },
          { path: 'suppliers', element: L(() => import('@/features/inventory/SuppliersPage')) },
          { path: 'expenses', element: L(() => import('@/features/finance/ExpensesPage')) },
          { path: 'reports', element: L(() => import('@/features/finance/ReportsPage')) },
          { path: 'branches', element: L(() => import('@/features/settings/BranchesPage')) },
          { path: 'public-page', element: L(() => import('@/features/settings/PublicPageSettings')) },
          { path: 'settings', element: L(() => import('@/features/settings/SettingsPage')) },
        ],
      },
      {
        path: '/platform', element: <RequireAuth><PlatformLayout /></RequireAuth>,
        children: [
          { index: true, element: L(() => import('@/features/platform/Overview')) },
          { path: 'salons', element: L(() => import('@/features/platform/SalonsPage')) },
          { path: 'salons/new', element: L(() => import('@/features/platform/NewSalon')) },
          { path: 'subscriptions', element: L(() => import('@/features/platform/SubscriptionsPage')) },
          { path: 'plans', element: L(() => import('@/features/platform/PlansPage')) },
          { path: 'stats', element: L(() => import('@/features/platform/StatsPage')) },
          { path: 'audit', element: L(() => import('@/features/platform/AuditPage')) },
          { path: 'settings', element: L(() => import('@/features/platform/PlatformSettings')) },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])
