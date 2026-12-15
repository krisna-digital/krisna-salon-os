import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Clock, MapPin, MessageCircle, Phone } from 'lucide-react'
import { rpc } from '@/lib/supabase'
import { brandVars } from '@/lib/brand'
import { publicUrl } from '@/lib/storage'
import { durationLabel, rupiah } from '@/lib/format'
import { useAuth } from '@/hooks/useAuth'
import { useLenis, useSectionReveal } from '@/hooks/useMotion'
import { Avatar, ErrorBox, Loading, LinkButton } from '@/components/ui'
import { ThemeToggle } from '@/components/Shell'
import BookingFlow from '@/features/booking/BookingFlow'
import { waLink } from '@/lib/whatsapp'
import { homeFor } from './auth'
import type { PublicSalon } from '@/types/db'

const DAYS: [string, string][] = [['mon', 'Senin'], ['tue', 'Selasa'], ['wed', 'Rabu'], ['thu', 'Kamis'], ['fri', 'Jumat'], ['sat', 'Sabtu'], ['sun', 'Minggu']]

export function usePublicSalon(slug?: string) {
  return useQuery({ queryKey: ['public-salon', slug], enabled: Boolean(slug), queryFn: () => rpc<PublicSalon | null>('get_public_salon', { p_slug: slug }) })
}

function PublicShell({ salon, children }: { salon: PublicSalon; children: React.ReactNode }) {
  const auth = useAuth(); useLenis(true); const ref = useSectionReveal()
  return (
    <div ref={ref} style={brandVars(salon.brand_color)} className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-4">
          <Link to={`/s/${salon.slug}`} className="flex min-w-0 items-center gap-2"><Avatar name={salon.name} src={publicUrl(salon.logo_path)} size={30} /><span className="truncate font-semibold">{salon.name}</span></Link>
          <div className="flex items-center gap-1"><ThemeToggle />
            {auth.user ? <LinkButton size="sm" variant="outline" to={homeFor(auth)}>Akun saya</LinkButton> : <LinkButton size="sm" variant="outline" to={`/login?salon=${salon.slug}&next=${encodeURIComponent(`/s/${salon.slug}`)}`}>Masuk</LinkButton>}
          </div>
        </div>
      </header>
      {children}
      <footer className="border-t border-line py-6 text-center text-xs text-muted">{salon.name} · didukung KRISNA SalonOS</footer>
    </div>
  )
}

export function PublicSalonPage() {
  const { slug } = useParams(); const q = usePublicSalon(slug)
  if (q.isLoading) return <Loading />
  if (q.error) return <div className="mx-auto max-w-md p-6"><ErrorBox error={q.error} /></div>
  const s = q.data
  if (!s) return <div className="grid min-h-dvh place-items-center text-center"><div><h1 className="text-xl font-semibold">Salon tidak ditemukan</h1><p className="mt-1 text-sm text-muted">Periksa kembali alamat salon.</p><LinkButton to="/" className="mt-4">Beranda</LinkButton></div></div>
  const cover = publicUrl(s.cover_path)
  const bookLink = `/s/${s.slug}/book`
  return (
    <PublicShell salon={s}>
      <main className="mx-auto max-w-4xl px-4 pb-16">
        <section data-section className="relative mt-4 overflow-hidden rounded-2xl border border-line bg-brandsoft">
          {cover && <img src={cover} alt="" className="h-44 w-full object-cover md:h-64" />}
          <div className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between md:p-7">
            <div className="flex items-center gap-4"><Avatar name={s.name} src={publicUrl(s.logo_path)} size={64} /><div><h1 className="text-2xl font-semibold tracking-tight">{s.name}</h1>{s.tagline && <p className="text-sm text-muted">{s.tagline}</p>}</div></div>
            <LinkButton to={bookLink} size="lg">Booking sekarang</LinkButton>
          </div>
        </section>
        {s.description && <section data-section className="mt-6"><p className="text-[15px] leading-relaxed text-muted">{s.description}</p></section>}
        <section data-section className="mt-6 grid gap-3 sm:grid-cols-2">
          {s.address && <div className="flex gap-3 rounded-card border border-line bg-surface p-4"><MapPin className="mt-0.5 size-4 shrink-0 text-brand" /><div className="text-sm">{s.address}</div></div>}
          {s.whatsapp && <a className="flex gap-3 rounded-card border border-line bg-surface p-4 transition-colors hover:bg-surface2" href={waLink(s.whatsapp, `Halo ${s.name}, saya ingin bertanya.`)} target="_blank" rel="noreferrer"><MessageCircle className="mt-0.5 size-4 shrink-0 text-brand" /><div className="text-sm">WhatsApp <span className="text-muted">+{s.whatsapp.replace(/\D/g, '')}</span></div></a>}
        </section>

        <section data-section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Layanan & harga</h2>
          {!s.services.length && <p className="rounded-card border border-dashed border-line bg-surface p-4 text-sm text-muted">Salon ini belum mempublikasikan layanan. Hubungi salon untuk informasi harga.</p>}
          {(s.categories.length ? s.categories : [{ id: '', name: 'Layanan', sort_order: 0 }]).map((c) => {
            const list = s.services.filter((v) => (c.id ? v.category_id === c.id : true)); if (!list.length) return null
            return (
              <div key={c.id || 'all'} className="mb-4">
                {s.categories.length > 0 && <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{c.name}</h3>}
                <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                  {list.map((v) => (
                    <li key={v.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface2">
                      {v.photo_path && <img src={publicUrl(v.photo_path)!} alt="" loading="lazy" className="size-12 shrink-0 rounded-md object-cover" />}
                      <div className="min-w-0 flex-1"><div className="font-medium">{v.name}</div>{v.description && <div className="line-clamp-2 text-[13px] text-muted">{v.description}</div>}<div className="mt-0.5 flex items-center gap-1 text-xs text-muted"><Clock className="size-3" />{durationLabel(v.duration_min)}</div></div>
                      <div className="text-right font-semibold tabular-nums">{rupiah(v.price)}</div>
                    </li>))}
                </ul>
              </div>)
          })}
        </section>

        {s.therapists.length > 0 && <section data-section className="mt-8"><h2 className="mb-3 text-lg font-semibold">Tim kami</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{s.therapists.map((t) => <div key={t.id} className="rounded-card border border-line bg-surface p-4 text-center"><div className="mx-auto w-fit"><Avatar name={t.full_name} src={publicUrl(t.photo_path)} size={56} /></div><div className="mt-2 text-sm font-medium">{t.full_name}</div><div className="text-xs text-muted">{t.position}</div></div>)}</div></section>}

        <section data-section className="mt-8"><h2 className="mb-3 text-lg font-semibold">{s.branches.length > 1 ? 'Cabang & jam buka' : 'Jam buka'}</h2>
          <div className="grid gap-3 md:grid-cols-2">{s.branches.map((b) => (
            <div key={b.id} className="rounded-card border border-line bg-surface p-4"><div className="font-medium">{b.name}</div>
              {b.address && <div className="mt-0.5 flex items-start gap-1.5 text-[13px] text-muted"><MapPin className="mt-0.5 size-3.5 shrink-0" />{b.address}</div>}
              {b.phone && <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted"><Phone className="size-3.5" />{b.phone}</div>}
              <dl className="mt-3 space-y-1 text-[13px]">{DAYS.map(([k, label]) => { const h = b.open_hours?.[k]; return <div key={k} className="flex justify-between"><dt className="text-muted">{label}</dt><dd className="tabular-nums">{h ? `${h[0]} – ${h[1]}` : 'Tutup'}</dd></div> })}</dl>
            </div>))}</div></section>

        <section data-section className="mt-10 text-center"><LinkButton to={bookLink} size="lg">Booking sekarang</LinkButton></section>
      </main>
    </PublicShell>
  )
}

export function PublicBookPage() {
  const { slug } = useParams(); const q = usePublicSalon(slug)
  if (q.isLoading) return <Loading />
  const s = q.data
  if (q.error || !s) return <div className="mx-auto max-w-md p-6"><ErrorBox error={q.error ?? new Error('Salon tidak ditemukan')} /></div>
  return (
    <PublicShell salon={s}>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-5">
        <div className="mb-5"><Link className="text-[13px] text-brand" to={`/s/${s.slug}`}>← {s.name}</Link><h1 className="mt-1 text-2xl font-semibold tracking-tight">Booking treatment</h1></div>
        <BookingFlow salon={s} />
      </main>
    </PublicShell>
  )
}
