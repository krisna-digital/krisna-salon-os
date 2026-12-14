import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, CalendarCheck, HeartPulse, ShieldCheck, Store } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useLenis, useSectionReveal } from '@/hooks/useMotion'
import { Button, Input, LinkButton } from '@/components/ui'
import { ThemeToggle } from '@/components/Shell'
import { KrisnaMark } from '@/components/Brand'
import { homeFor } from './auth'
import { isConfigured } from '@/lib/supabase'

export default function Landing() {
  const auth = useAuth(); const nav = useNavigate(); const [slug, setSlug] = useState('')
  useLenis(true); const ref = useSectionReveal()
  if (!auth.loading && auth.user && homeFor(auth) !== '/') return <Navigate to={homeFor(auth)} replace />
  const go = () => { const s = slug.trim().toLowerCase().replace(/\s+/g, '-'); if (s) nav(`/s/${s}`) }
  return (
    <div ref={ref} className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
        <div className="flex items-center gap-2 font-semibold"><KrisnaMark />KRISNA SalonOS</div>
        <div className="flex items-center gap-1"><ThemeToggle />{auth.user ? <LinkButton to={homeFor(auth)} size="sm">Buka akun</LinkButton> : <><LinkButton to="/login" variant="ghost" size="sm">Masuk</LinkButton><LinkButton to="/register" size="sm">Daftar</LinkButton></>}</div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-20">
        <section data-section className="py-14 text-center md:py-24">
          <h1 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight md:text-5xl">Manajemen salon yang rapi, dari booking sampai laporan.</h1>
          <p className="mx-auto mt-4 max-w-xl text-muted">Booking tanpa bentrok, program treatment multi-sesi, kasir, komisi, stok, dan laporan — untuk setiap salon dalam satu platform.</p>
          <form className="mx-auto mt-8 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); go() }}>
            <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="Ketik nama/alamat salon, contoh: salon-demo" aria-label="Alamat salon" />
            <Button type="submit">Buka<ArrowRight className="size-4" /></Button>
          </form>
          {!isConfigured && <p className="mx-auto mt-4 max-w-md rounded-lg bg-warnsoft px-3 py-2 text-[13px] text-warn">Supabase belum dikonfigurasi. Lihat docs/SUPABASE_SETUP.md lalu isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.</p>}
        </section>
        <section data-section className="grid gap-4 md:grid-cols-3">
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
