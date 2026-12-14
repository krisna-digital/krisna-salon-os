import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, ChevronsUpDown, LogOut, Menu, Moon, Sun, X } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'motion/react'
import { supabase, run, rpc } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { publicUrl } from '@/lib/storage'
import { fmtDateTime } from '@/lib/format'
import { useTheme } from '@/hooks/useTheme'
import { useAuth } from '@/hooks/useAuth'
import { usePageTransition } from '@/hooks/useMotion'
import type { NotificationRow } from '@/types/db'
import type { NavItem } from '@/routes/nav'
import { Avatar, Button, Empty } from '@/components/ui'

export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  return <Button variant="ghost" size="icon" onClick={toggle} aria-label={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}>{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}</Button>
}

export function NotificationBell({ tz = 'Asia/Makassar', salonId }: { tz?: string; salonId?: string }) {
  const { user } = useAuth(); const qc = useQueryClient(); const nav = useNavigate()
  const [open, setOpen] = useState(false); const box = useRef<HTMLDivElement>(null)
  const q = useQuery({
    queryKey: ['notifications', user?.id, salonId], enabled: Boolean(user), refetchInterval: 60_000,
    queryFn: () => run<NotificationRow[]>(supabase.from('notifications').select('*').match(salonId ? { salon_id: salonId } : {}).order('created_at', { ascending: false }).limit(30)),
  })
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [open])
  const unread = (q.data ?? []).filter((n) => !n.read_at).length
  return (
    <div className="relative" ref={box}>
      <Button variant="ghost" size="icon" aria-label="Notifikasi" onClick={() => setOpen((o) => !o)} className="relative">
        <Bell className="size-4" />{unread > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">{unread > 9 ? '9+' : unread}</span>}
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
            className="fixed inset-x-3 top-14 z-50 max-h-[70dvh] overflow-y-auto rounded-xl border border-line bg-surface shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5"><span className="text-sm font-semibold">Notifikasi</span>
              {unread > 0 && <button className="text-xs font-medium text-brand" onClick={async () => { await rpc('mark_notifications_read', {}); await qc.invalidateQueries({ queryKey: ['notifications'] }) }}>Tandai semua dibaca</button>}</div>
            {!q.data?.length ? <Empty title="Belum ada notifikasi" /> : q.data.map((n) => (
              <button key={n.id} onClick={async () => { await rpc('mark_notifications_read', { p_ids: [n.id] }); await qc.invalidateQueries({ queryKey: ['notifications'] }); setOpen(false); if (n.link) nav(n.link) }}
                className={cn('block w-full border-b border-line px-4 py-3 text-left last:border-0 hover:bg-surface2', !n.read_at && 'bg-brandsoft/60')}>
                <div className="text-sm font-medium">{n.title}</div>{n.body && <div className="text-[13px] text-muted">{n.body}</div>}
                <div className="mt-1 text-[11px] text-faint">{fmtDateTime(n.created_at, tz)}</div>
              </button>))}
          </motion.div>)}
      </AnimatePresence>
    </div>
  )
}

export function UserMenu() {
  const { user, signOut } = useAuth(); const nav = useNavigate()
  return (
    <div className="flex items-center gap-2">
      <span className="hidden max-w-40 truncate text-xs text-muted lg:block">{user?.email}</span>
      <Button variant="ghost" size="icon" aria-label="Keluar" onClick={async () => { await signOut(); nav('/') }}><LogOut className="size-4" /></Button>
    </div>
  )
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  return (
    <nav className="space-y-0.5">
      {items.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} onClick={onNavigate}
          className={({ isActive }) => cn('group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors', isActive ? 'bg-brandsoft text-brand' : 'text-muted hover:bg-surface2 hover:text-ink')}>
          <n.icon className="size-4 shrink-0" /><span className="truncate">{n.label}</span>
        </NavLink>))}
    </nav>
  )
}

export interface ShellProps {
  items: NavItem[]; brandName: string; brandLogo?: string | null; subtitle?: string; headerExtra?: ReactNode; sidebarTop?: ReactNode; notifTz?: string; notifSalonId?: string
}
/** Responsive shell: sidebar on desktop, compact top bar + bottom tab bar + drawer on mobile. */
export function Shell({ items, brandName, brandLogo, subtitle, headerExtra, sidebarTop, notifTz, notifSalonId }: ShellProps) {
  const [drawer, setDrawer] = useState(false); const loc = useLocation()
  const main = useRef<HTMLDivElement>(null)
  usePageTransition(main, loc.pathname)
  useEffect(() => { setDrawer(false) }, [loc.pathname])
  const bottom = items.filter((i) => i.primary).slice(0, 4)
  const logo = publicUrl(brandLogo)
  return (
    <div className="min-h-dvh md:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface md:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4"><Avatar name={brandName} src={logo} size={28} /><div className="min-w-0"><div className="truncate text-sm font-semibold">{brandName}</div>{subtitle && <div className="truncate text-[11px] text-muted">{subtitle}</div>}</div></div>
        {sidebarTop && <div className="border-b border-line p-3">{sidebarTop}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto p-3"><NavList items={items} /></div>
        <div className="border-t border-line p-3 text-[11px] text-faint">KRISNA SalonOS · KRISNA DIGITAL</div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur md:px-6">
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Menu" onClick={() => setDrawer(true)}><Menu className="size-5" /></Button>
        <div className="flex min-w-0 items-center gap-2 md:hidden"><Avatar name={brandName} src={logo} size={24} /><span className="truncate text-sm font-semibold">{brandName}</span></div>
        <div className="ml-auto flex items-center gap-1">{headerExtra}<NotificationBell tz={notifTz} salonId={notifSalonId} /><ThemeToggle /><UserMenu /></div>
      </header>

      <main ref={main} className="mx-auto w-full max-w-7xl px-3 pb-24 pt-5 md:px-6 md:pb-10"><Outlet /></main>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface md:hidden" style={{ gridTemplateColumns: `repeat(${bottom.length + 1}, minmax(0, 1fr))` }} aria-label="Navigasi utama">
        {bottom.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium', isActive ? 'text-brand' : 'text-muted')}>
            <n.icon className="size-5" /><span className="max-w-full truncate px-1">{n.label.split(' ')[0]}</span>
          </NavLink>))}
        <button onClick={() => setDrawer(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium text-muted"><Menu className="size-5" />Lainnya</button>
      </nav>

      <AnimatePresence>
        {drawer && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-black/45 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-surface shadow-2xl md:hidden" initial={{ x: -300 }} animate={{ x: 0 }} exit={{ x: -300 }} transition={{ type: 'tween', duration: 0.2 }}>
              <div className="flex h-14 items-center justify-between border-b border-line px-4"><span className="text-sm font-semibold">{brandName}</span><Button variant="ghost" size="icon" onClick={() => setDrawer(false)} aria-label="Tutup"><X className="size-5" /></Button></div>
              {sidebarTop && <div className="border-b border-line p-3">{sidebarTop}</div>}
              <div className="min-h-0 flex-1 overflow-y-auto p-3"><NavList items={items} onNavigate={() => setDrawer(false)} /></div>
            </motion.aside>
          </>)}
      </AnimatePresence>
    </div>
  )
}
export { ChevronsUpDown }
