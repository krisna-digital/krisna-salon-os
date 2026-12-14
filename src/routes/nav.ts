import { BarChart3, Building2, CalendarDays, CalendarRange, ClipboardList, Coins, CreditCard, Globe, HeartPulse, Home, LayoutDashboard, Package, Receipt, Scissors, Settings, ShoppingCart, Truck, UserCog, Users, Wallet, History, UserRound, Layers, ScrollText, Gauge, BadgeCheck, type LucideIcon } from 'lucide-react'
import type { Role } from '@/types/db'

export interface NavItem { to: string; label: string; icon: LucideIcon; roles: Role[]; end?: boolean; primary?: boolean }
const S: Role[] = ['owner', 'admin', 'cashier', 'therapist']; const FD: Role[] = ['owner', 'admin', 'cashier']; const M: Role[] = ['owner', 'admin']

export const SALON_NAV: NavItem[] = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, roles: FD, end: true, primary: true },
  { to: '/app/my', label: 'Jadwal Saya', icon: CalendarRange, roles: ['therapist'], primary: true },
  { to: '/app/calendar', label: 'Kalender', icon: CalendarDays, roles: S, primary: true },
  { to: '/app/bookings', label: 'Booking', icon: ClipboardList, roles: FD, primary: true },
  { to: '/app/customers', label: 'Pelanggan', icon: Users, roles: S },
  { to: '/app/programs', label: 'Program Treatment', icon: HeartPulse, roles: S, primary: true },
  { to: '/app/services', label: 'Layanan', icon: Scissors, roles: FD },
  { to: '/app/employees', label: 'Karyawan', icon: UserCog, roles: M },
  { to: '/app/commissions', label: 'Komisi', icon: Coins, roles: ['owner', 'admin', 'therapist'] },
  { to: '/app/pos', label: 'POS / Kasir', icon: ShoppingCart, roles: FD, primary: true },
  { to: '/app/transactions', label: 'Transaksi', icon: Receipt, roles: FD },
  { to: '/app/inventory', label: 'Inventaris', icon: Package, roles: M },
  { to: '/app/suppliers', label: 'Supplier', icon: Truck, roles: M },
  { to: '/app/expenses', label: 'Pengeluaran', icon: Wallet, roles: M },
  { to: '/app/reports', label: 'Laporan', icon: BarChart3, roles: M },
  { to: '/app/branches', label: 'Cabang', icon: Building2, roles: M },
  { to: '/app/public-page', label: 'Halaman Publik', icon: Globe, roles: ['owner'] },
  { to: '/app/settings', label: 'Pengaturan', icon: Settings, roles: M },
]
export const CUSTOMER_NAV: NavItem[] = [
  { to: '/me', label: 'Beranda', icon: Home, roles: ['customer'], end: true, primary: true },
  { to: '/me/book', label: 'Booking', icon: CalendarDays, roles: ['customer'], primary: true },
  { to: '/me/upcoming', label: 'Jadwal Mendatang', icon: CalendarRange, roles: ['customer'], primary: true },
  { to: '/me/programs', label: 'Program Treatment', icon: HeartPulse, roles: ['customer'], primary: true },
  { to: '/me/history', label: 'Riwayat Treatment', icon: History, roles: ['customer'] },
  { to: '/me/transactions', label: 'Riwayat Transaksi', icon: CreditCard, roles: ['customer'] },
  { to: '/me/profile', label: 'Profil', icon: UserRound, roles: ['customer'], primary: true },
]
export const PLATFORM_NAV: NavItem[] = [
  { to: '/platform', label: 'Overview', icon: Gauge, roles: [], end: true, primary: true },
  { to: '/platform/salons', label: 'Daftar Salon', icon: Building2, roles: [], primary: true },
  { to: '/platform/salons/new', label: 'Tambah Salon', icon: Layers, roles: [] },
  { to: '/platform/subscriptions', label: 'Subscription', icon: BadgeCheck, roles: [], primary: true },
  { to: '/platform/plans', label: 'Paket', icon: Package, roles: [] },
  { to: '/platform/stats', label: 'Statistik Platform', icon: BarChart3, roles: [], primary: true },
  { to: '/platform/audit', label: 'Audit Logs', icon: ScrollText, roles: [] },
  { to: '/platform/settings', label: 'Pengaturan Platform', icon: Settings, roles: [] },
]
