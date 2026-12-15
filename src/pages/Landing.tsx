import { Link, Navigate } from 'react-router-dom'
import { CalendarCheck, HeartPulse, ShieldCheck, Store } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useLenis, useSectionReveal } from '@/hooks/useMotion'
import { LinkButton } from '@/components/ui'
import { ThemeToggle } from '@/components/Shell'
import { KrisnaMark } from '@/components/Brand'
import SalonDirectory from '@/components/SalonDirectory'
import { homeFor } from './auth'
import { isConfigured } from '@/lib/supabase'

export default function Landing() {
  const auth = useAuth()
  useLenis(true); const ref = useSectionReveal()
  if (!auth.loading && auth.user) return <Navigate to={homeFor(auth)} replace />
  return (
    <div ref={ref} className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
        <div className="flex items-center gap-2 font-semibold"><KrisnaMark />KRISNA SalonOS</div>
        <div className="flex items-center gap-1"><ThemeToggle />{auth.user ? <LinkButton to={homeFor(auth)} size="sm">Buka akun</LinkButton> : <><LinkButton to="/login" variant="ghost" size="sm">Masuk</LinkButton><LinkButton to="/register" size="sm">Daftar</LinkButton></>}</div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-20">
        <section data-section className="py-14 text-center md:py-20">
          <h1 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight md:text-5xl">Pilih salon favorit Anda, lalu booking treatment-nya.</h1>
          <p className="mx-auto mt-4 max-w-xl text-muted">Lihat salon yang menerima booking online di KRISNA SalonOS. Masuk untuk memantau jadwal, program treatment, dan riwayat kunjungan Anda.</p>
          {!isConfigured && <p className="mx-auto mt-4 max-w-md rounded-lg bg-warnsoft px-3 py-2 text-[13px] text-warn">Supabase belum dikonfigurasi. Lihat docs/SUPABASE_SETUP.md lalu isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.</p>}
        </section>

        <section data-section>
          <h2 className="mb-1 text-lg font-semibold">Salon yang bisa dibooking</h2>
          <p className="mb-4 text-[13px] text-muted">Klik salon untuk melihat layanan dan memilih jadwal.</p>
          <SalonDirectory />
        </section>

        <section data-section className="mt-12 grid gap-4 md:grid-cols-3">
          {[{ i: CalendarCheck, t: 'Booking tanpa bentrok', d: 'Kapasitas bed, therapist, dan jam operasional diperiksa di server sebelum jadwal disimpan.' },
            { i: HeartPulse, t: 'Program treatment', d: 'Sesi lanjutan dijadwalkan langsung oleh salon dan muncul otomatis di akun pelanggan.' },
            { i: ShieldCheck, t: 'Data terpisah per salon', d: 'Setiap salon hanya melihat datanya sendiri, dilindungi Row Level Security.' }].map((x) => (
            <div key={x.t} className="rounded-card border border-line bg-surface p-5 shadow-card"><x.i className="size-5 text-brand" /><h3 className="mt-3 font-semibold">{x.t}</h3><p className="mt-1 text-[13px] text-muted">{x.d}</p></div>))}
        </section>

        <section data-section className="mt-10 flex flex-col items-center gap-3 rounded-card border border-line bg-surface p-6 text-center shadow-card">
          <Store className="size-6 text-brand" /><h3 className="font-semibold">Pemilik salon?</h3>
          <p className="max-w-md text-[13px] text-muted">Akun salon dibuat oleh KRISNA DIGITAL. Hubungi kami untuk mendaftarkan salon Anda, lalu masuk dengan undangan yang dikirim ke email Anda.</p>
          <Link className="text-sm font-medium text-brand" to="/login">Masuk sebagai staf</Link>
        </section>
      </main>
      <footer className="border-t border-line py-6 text-center text-xs text-muted">© {new Date().getFullYear()} KRISNA DIGITAL · KRISNA SalonOS</footer>
    </div>
  )
}
