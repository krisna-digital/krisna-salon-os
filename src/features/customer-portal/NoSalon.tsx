import { LogOut } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { ThemeToggle } from '@/components/Shell'
import { KrisnaMark } from '@/components/Brand'
import { Button, Card, PageHeader } from '@/components/ui'
import SalonDirectory from '@/components/SalonDirectory'

/**
 * Shown at /me when the signed-in user is not yet a customer of any salon.
 * Instead of bouncing back to the marketing page, let them pick a real salon from the directory.
 */
export default function NoSalon() {
  const { user, signOut } = useAuth()
  const meta = (user?.user_metadata ?? {}) as { full_name?: string }
  const name = meta.full_name?.split(' ')[0] || 'Pelanggan'

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
        <div className="flex items-center gap-2 font-semibold"><KrisnaMark />KRISNA SalonOS</div>
        <div className="flex items-center gap-1"><ThemeToggle /><Button variant="ghost" size="sm" onClick={() => void signOut()}><LogOut className="size-4" />Keluar</Button></div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-16">
        <PageHeader title={`Halo, ${name}`} desc="Pilih salon untuk mulai booking." />
        <Card className="mb-5 p-4 text-[13px] text-muted">
          Akun Anda belum terhubung ke salon mana pun. Pilih salon di bawah ini, lalu buat booking — keanggotaan salon dibuat otomatis saat booking pertama Anda selesai.
        </Card>
        <SalonDirectory />
      </main>
    </div>
  )
}
