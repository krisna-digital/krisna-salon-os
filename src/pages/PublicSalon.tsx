import { useEffect, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Clock, MapPin, MessageCircle, Phone, Sparkles } from 'lucide-react'
import { rpc } from '@/lib/supabase'
import { brandVars } from '@/lib/brand'
import { cn } from '@/lib/cn'
import { publicUrl } from '@/lib/storage'
import { durationLabel, initials, rupiah } from '@/lib/format'
import { directionsUrl, isGoogleMapsUrl, mailtoHref, mapsEmbedUrl, normalizePublicSettings, safeHttpUrl } from '@/lib/publicPage'
import { useAuth } from '@/hooks/useAuth'
import { useLenis, useSectionReveal } from '@/hooks/useMotion'
import { ErrorBox, LinkButton, Loading } from '@/components/ui'
import { ThemeToggle } from '@/components/Shell'
import { KrisnaMark } from '@/components/Brand'
import BookingFlow from '@/features/booking/BookingFlow'
import { waLink } from '@/lib/whatsapp'
import { homeFor } from './auth'
import type { Branch, PublicSalon } from '@/types/db'

const DAYS: [string, string][] = [['mon', 'Senin'], ['tue', 'Selasa'], ['wed', 'Rabu'], ['thu', 'Kamis'], ['fri', 'Jumat'], ['sat', 'Sabtu'], ['sun', 'Minggu']]
const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
const WEEKDAY_KEY: Record<string, string> = { Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat', Sun: 'sun' }

export function usePublicSalon(slug?: string) {
  return useQuery({ queryKey: ['public-salon', slug], enabled: Boolean(slug), queryFn: () => rpc<PublicSalon | null>('get_public_salon', { p_slug: slug }) })
}

function localNow(tz: string) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())
    const val = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
    const minutes = Number(val('hour')) * 60 + Number(val('minute'))
    return { day: WEEKDAY_KEY[val('weekday')] ?? 'mon', minutes: Number.isFinite(minutes) ? minutes : 0 }
  } catch { return null }
}
const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return (Number(h) || 0) * 60 + (Number(m) || 0) }

/** Whether a branch is open right now, using the salon's timezone and weekly hours. */
function openState(hours: Branch['open_hours'], tz: string): { open: boolean; until?: string } | null {
  const now = localNow(tz); if (!now) return null
  const idx = DAY_ORDER.indexOf(now.day as (typeof DAY_ORDER)[number])
  // Overnight range carried over from yesterday (e.g. 18:00–02:00).
  const prev = hours?.[DAY_ORDER[(idx + 6) % 7]]
  if (prev) { const s = toMinutes(prev[0]); const e = toMinutes(prev[1]); if (e <= s && now.minutes < e) return { open: true, until: prev[1] } }
  const h = hours?.[now.day]
  if (!h) return { open: false }
  const s = toMinutes(h[0]); const e = toMinutes(h[1])
  if (e > s) return now.minutes >= s && now.minutes < e ? { open: true, until: h[1] } : { open: false }
  return now.minutes >= s ? { open: true, until: h[1] } : { open: false }
}

function Monogram({ salon, size = 'sm' }: { salon: PublicSalon; size?: 'sm' | 'lg' }) {
  const logo = publicUrl(salon.logo_path)
  const box = size === 'lg' ? 'size-12' : 'size-9'
  return logo
    ? <img src={logo} alt="" className={cn('shrink-0 rounded-full object-cover ring-1 ring-line', box)} />
    : <span className={cn('grid shrink-0 place-items-center rounded-full bg-ink font-bold tracking-tight text-bg', box, size === 'lg' ? 'text-sm' : 'text-[11px]')}>{initials(salon.name)}</span>
}

function scrollToSection(id: string) {
  const el = document.getElementById(id); if (!el) return
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

function PublicShell({ salon, showNav, children }: { salon: PublicSalon; showNav?: boolean; children: ReactNode }) {
  const auth = useAuth(); const { pathname } = useLocation(); useLenis(true); const ref = useSectionReveal()
  const ps = normalizePublicSettings(salon.public_settings)
  const bookLink = `/s/${salon.slug}/book`
  const wa = salon.whatsapp ? waLink(salon.whatsapp, `Halo ${salon.name}, saya ingin bertanya.`) : null
  const nav = showNav ? [
    ps.show_services && salon.services.length ? { id: 'layanan', label: 'Layanan' } : null,
    salon.therapists.length ? { id: 'tim', label: 'Tim' } : null,
    ps.show_gallery && ps.gallery_paths.length ? { id: 'galeri', label: 'Galeri' } : null,
    ps.show_hours && salon.branches.length ? { id: 'lokasi', label: 'Jam buka' } : null,
  ].filter(Boolean) as { id: string; label: string }[] : []
  const emailHref = mailtoHref(ps.email)
  const instagramHref = safeHttpUrl(ps.instagram)
  const tiktokHref = safeHttpUrl(ps.tiktok)
  const facebookHref = safeHttpUrl(ps.facebook)
  const announcementHref = safeHttpUrl(ps.announcement_url)
  const contact = salon.whatsapp || salon.address || salon.branches.some((b) => b.phone || b.address) || emailHref || instagramHref || tiktokHref || facebookHref
  const footerText = ps.footer_text || 'Pilih layanan dan jadwal yang Anda inginkan, lalu selesaikan booking online. Salon akan mengonfirmasi jadwal kunjungan Anda.'
  const toggleTheme = showNav && ps.show_theme_toggle
  const showLogin = ps.show_login
  return (
    <div ref={ref} style={brandVars(salon.brand_color)} className="min-h-dvh bg-bg">
      {ps.announcement && (
        <div className="border-b border-black/10" style={{ background: 'var(--brand)', color: 'var(--brand-fg)' }}>
          <div className="mx-auto flex max-w-6xl items-center justify-center px-4 py-2 text-center text-[12px] font-medium leading-snug md:px-6">
            {announcementHref
              ? <a href={announcementHref} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">{ps.announcement}</a>
              : <span>{ps.announcement}</span>}
          </div>
        </div>
      )}
      <header className="sticky top-0 z-30 border-b border-line/80 bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
          <Link to={`/s/${salon.slug}`} className="flex min-w-0 items-center gap-2.5">
            <Monogram salon={salon} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold tracking-tight">{salon.name}</span>
              <span className="block truncate text-[9px] font-semibold uppercase tracking-[0.2em] text-faint">{ps.brand_label || 'Salon & perawatan'}</span>
            </span>
          </Link>
          {nav.length > 0 && (
            <nav aria-label="Navigasi halaman salon" className="hidden items-center gap-7 text-[13px] font-medium text-muted lg:flex">
              {nav.map((n) => <button key={n.id} type="button" onClick={() => scrollToSection(n.id)} className="transition-colors hover:text-ink">{n.label}</button>)}
            </nav>
          )}
          <div className="flex items-center gap-1.5">
            {toggleTheme && <ThemeToggle />}
            {showLogin && (auth.user
              ? <LinkButton size="sm" variant="outline" to={homeFor(auth)} className="rounded-full">Akun saya</LinkButton>
              : <LinkButton size="sm" variant="outline" to={`/login?salon=${salon.slug}&next=${encodeURIComponent(pathname)}`} className="rounded-full">Masuk</LinkButton>)}
            {showNav && ps.show_header_cta && <LinkButton size="sm" to={bookLink} className="hidden rounded-full sm:inline-flex">Booking</LinkButton>}
          </div>
        </div>
      </header>

      {children}

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:grid-cols-[1.5fr_1fr_1fr] md:px-6">
          <div>
            <div className="flex items-center gap-2.5">
              <Monogram salon={salon} size="lg" />
              <div className="min-w-0">
                <div className="truncate text-base font-bold tracking-tight">{salon.name}</div>
                {salon.tagline && <div className="truncate text-[13px] text-muted">{salon.tagline}</div>}
              </div>
            </div>
            <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-muted">{footerText}</p>
          </div>
          <div>
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.22em] text-faint">Jelajahi</h3>
            <ul className="mt-3.5 space-y-2.5 text-[13px]">
              <li><Link className="text-muted transition-colors hover:text-ink" to={`/s/${salon.slug}`}>Halaman salon</Link></li>
              <li><Link className="text-muted transition-colors hover:text-ink" to={bookLink}>Booking online</Link></li>
              {wa && <li><a className="text-muted transition-colors hover:text-ink" href={wa} target="_blank" rel="noreferrer">Chat WhatsApp</a></li>}
            </ul>
          </div>
          {contact && (
            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.22em] text-faint">Kontak</h3>
              <ul className="mt-3.5 space-y-2.5 text-[13px] text-muted">
                {salon.address && <li className="flex items-start gap-2"><MapPin className="mt-0.5 size-3.5 shrink-0" /><span>{salon.address}</span></li>}
                {salon.whatsapp && <li><a className="inline-flex items-center gap-2 hover:text-ink" href={waLink(salon.whatsapp, `Halo ${salon.name}, saya ingin bertanya.`)} target="_blank" rel="noreferrer"><MessageCircle className="size-3.5" />+{salon.whatsapp.replace(/\D/g, '')}</a></li>}
                {emailHref && <li><a className="hover:text-ink" href={emailHref}>{ps.email}</a></li>}
                {!salon.address && salon.branches.filter((b) => b.address || b.phone).slice(0, 2).map((b) => (
                  <li key={b.id} className="flex items-start gap-2">
                    {b.address
                      ? <><MapPin className="mt-0.5 size-3.5 shrink-0" /><span>{b.address}</span></>
                      : <><Phone className="mt-0.5 size-3.5 shrink-0" /><span>{b.phone}</span></>}
                  </li>
                ))}
                {(instagramHref || tiktokHref || facebookHref) && (
                  <li className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
                    {instagramHref && <a className="hover:text-ink" href={instagramHref} target="_blank" rel="noreferrer">Instagram</a>}
                    {tiktokHref && <a className="hover:text-ink" href={tiktokHref} target="_blank" rel="noreferrer">TikTok</a>}
                    {facebookHref && <a className="hover:text-ink" href={facebookHref} target="_blank" rel="noreferrer">Facebook</a>}
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col gap-1.5 px-4 pb-24 pt-5 text-[11px] text-faint sm:flex-row sm:items-center sm:justify-between sm:pb-5 md:px-6">
            <span>© {new Date().getFullYear()} {salon.name}</span>
            <span className="inline-flex items-center gap-1.5"><KrisnaMark size={14} />Didukung KRISNA SalonOS</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

function SectionHead({ eyebrow, title, href }: { eyebrow: string; title: string; href?: string }) {
  return (
    <div className="flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-muted">{eyebrow}</p>
        <h2 className="mt-2 text-3xl font-extrabold uppercase leading-[0.95] tracking-[-0.035em] md:text-[2.75rem]">{title}</h2>
      </div>
      {href && <LinkButton to={href} variant="outline" size="sm" className="w-fit rounded-full">Booking sekarang <ArrowRight className="size-3.5" /></LinkButton>}
    </div>
  )
}

function BranchCard({ branch, tz, today }: { branch: PublicSalon['branches'][number]; tz: string; today?: string }) {
  const st = openState(branch.open_hours, tz)
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold tracking-tight">{branch.name}</h3>
          {branch.address && <p className="mt-1 flex items-start gap-1.5 text-[13px] leading-relaxed text-muted"><MapPin className="mt-0.5 size-3.5 shrink-0" /><span>{branch.address}</span></p>}
        </div>
        {st && (
          <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold', st.open ? 'bg-oksoft text-ok' : 'bg-surface2 text-muted')}>
            <span className={cn('size-1.5 rounded-full', st.open ? 'bg-ok' : 'bg-faint')} />
            {st.open ? `Buka${st.until ? ` · s/d ${st.until}` : ''}` : 'Tutup'}
          </span>
        )}
      </div>
      {branch.phone && <a href={`tel:${branch.phone}`} className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-muted transition-colors hover:text-ink"><Phone className="size-3.5" />{branch.phone}</a>}
      <dl className="mt-4 divide-y divide-line border-t border-line text-[13px]">
        {DAYS.map(([k, label]) => {
          const h = branch.open_hours?.[k]; const isToday = k === today
          return (
            <div key={k} className={cn('flex items-center justify-between gap-3 py-2', isToday ? 'font-semibold text-ink' : 'text-muted')}>
              <dt className="flex items-center gap-2">{label}{isToday && <span className="rounded-full bg-brand px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-brandfg">Hari ini</span>}</dt>
              <dd className="tabular-nums">{h ? `${h[0]} – ${h[1]}` : 'Tutup'}</dd>
            </div>)
        })}
      </dl>
    </div>
  )
}

export function PublicSalonPage() {
  const { slug } = useParams(); const q = usePublicSalon(slug)
  const s = q.data
  useEffect(() => {
    if (!s) return
    const prev = document.title
    document.title = `${s.name} — Booking Online`
    return () => { document.title = prev }
  }, [s])

  if (q.isLoading) return <div className="grid min-h-dvh place-items-center"><Loading /></div>
  if (q.error) return <div className="mx-auto max-w-md p-6"><ErrorBox error={q.error} /></div>
  if (!s) return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="max-w-sm">
        <div className="mx-auto w-fit"><KrisnaMark size={36} /></div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">Salon tidak ditemukan</h1>
        <p className="mt-1.5 text-sm text-muted">Tautan mungkin salah atau salon sudah tidak aktif.</p>
        <LinkButton to="/" className="mt-5 rounded-full">Kembali ke beranda</LinkButton>
      </div>
    </div>
  )

  const ps = normalizePublicSettings(s.public_settings)
  const cover = publicUrl(s.cover_path)
  const heroImage = publicUrl(ps.hero_image_path)
  const bookLink = `/s/${s.slug}/book`
  const wa = s.whatsapp ? waLink(s.whatsapp, `Halo ${s.name}, saya ingin bertanya.`) : null
  const address = s.address ?? s.branches.find((b) => b.address)?.address ?? null
  const desc = s.description ?? 'Pilih layanan favorit Anda, tentukan jadwal yang tersedia, dan selesaikan booking online dalam beberapa langkah.'
  const heroEyebrow = ps.hero_eyebrow || s.tagline || 'Salon & perawatan'
  const heroTitle = ps.hero_title || s.name
  const heroSubtitle = ps.hero_subtitle || desc
  const heroCta = ps.hero_cta_label || 'Booking sekarang'
  const branchAddress = s.branches.find((b) => b.address?.trim())?.address?.trim() ?? null
  const addressIsLink = Boolean(s.address && /^https?:\/\//i.test(s.address.trim()))
  const placeQuery = (!addressIsLink && s.address?.trim()) || branchAddress || s.name
  const addressMapsLink = isGoogleMapsUrl(s.address) ? safeHttpUrl(s.address) : null
  const mapsHref = directionsUrl(ps.maps_url || addressMapsLink, placeQuery)
  const mapsEmbed = mapsEmbedUrl(ps.maps_url, placeQuery, s.name)
  const hoursTitle = ps.hours_title || (s.branches.length > 1 ? 'Cabang & jam buka' : 'Lokasi & jam buka')
  const ctaButton = ps.cta_button_label || 'Booking sekarang'
  const now = localNow(s.timezone)
  const waPhone = s.whatsapp?.replace(/\D/g, '')
  const groups = (s.categories.length ? s.categories : [{ id: '', name: 'Layanan', sort_order: 0 }])
    .map((c) => ({ ...c, items: s.services.filter((v) => (c.id ? v.category_id === c.id : true)) }))
    .filter((c) => c.items.length > 0)

  return (
    <PublicShell salon={s} showNav>
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:pb-16 md:px-6 md:pt-8">
        {/* Hero */}
        <section data-section className="relative isolate overflow-hidden rounded-[28px] bg-[#0b0c0f] text-white">
          {cover
            ? <img src={cover} alt="" className="absolute inset-0 size-full object-cover" />
            : <div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(120% 120% at 82% 8%, color-mix(in srgb, var(--brand) 80%, #000) 0%, color-mix(in srgb, var(--brand) 30%, #000) 36%, transparent 66%), radial-gradient(100% 100% at 0% 100%, color-mix(in srgb, var(--brand) 38%, #000) 0%, transparent 60%), #0b0c0f' }} />}
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />
          <span aria-hidden className="pointer-events-none absolute -right-3 -top-10 select-none font-black uppercase leading-none tracking-[-0.08em] text-white/[0.07]" style={{ fontSize: 'clamp(9rem, 26vw, 23rem)' }}>{initials(s.name)}</span>
          <div className={cn('relative flex min-h-[470px] flex-col justify-end px-6 pb-9 pt-24 md:min-h-[580px] md:px-12 md:pb-12', heroImage && 'md:grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:items-end md:gap-10')}>
            <div>
              <p className="flex items-center gap-2.5 text-[10px] font-semibold uppercase tracking-[0.28em] text-white/70">
                <span className="h-px w-7 bg-white/50" />{heroEyebrow}
              </p>
              <h1 className="mt-4 max-w-4xl text-balance font-extrabold uppercase leading-[0.9] tracking-[-0.045em]" style={{ fontSize: 'clamp(2.5rem, 7.5vw, 5.25rem)' }}>{heroTitle}</h1>
              <p className="mt-5 max-w-xl text-sm leading-relaxed text-white/80 md:text-[15px]">{heroSubtitle}</p>
              {address && <p className="mt-4 inline-flex items-start gap-1.5 text-[13px] leading-relaxed text-white/65"><MapPin className="mt-0.5 size-4 shrink-0" /><span>{address}</span></p>}
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <LinkButton to={bookLink} size="lg" className="rounded-full bg-white px-6 text-[#0b0c0f] hover:bg-white/90">{heroCta} <ArrowRight className="size-4" /></LinkButton>
                {wa && ps.hero_show_whatsapp && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-2 rounded-full border border-white/25 bg-white/5 px-6 text-sm font-medium text-white backdrop-blur transition hover:bg-white/15"><MessageCircle className="size-4" />WhatsApp</a>}
              </div>
            </div>
            {heroImage && (
              <figure className="relative mt-8 md:mt-0">
                <img src={heroImage} alt={ps.hero_image_caption || heroTitle} className="aspect-[4/5] max-h-[420px] w-full rounded-2xl object-cover shadow-2xl ring-1 ring-white/20" />
                {ps.hero_image_caption && <figcaption className="mt-2 text-right text-[10px] font-medium uppercase tracking-[0.18em] text-white/60">{ps.hero_image_caption}</figcaption>}
              </figure>
            )}
          </div>
        </section>

        {/* Booking steps */}
        {ps.show_steps && (
          <section data-section className="mt-6 md:mt-8">
            <div className="grid overflow-hidden rounded-2xl border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-line">
              {ps.steps.map((x, i) => (
                <div key={i} className={cn('px-5 py-4 md:px-6 md:py-5', i > 0 && 'border-t border-line sm:border-t-0')}>
                  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-faint"><span>{String(i + 1).padStart(2, '0')}</span><span className="h-px w-5 bg-line2" /></div>
                  <div className="mt-1.5 text-sm font-semibold">{x.title}</div>
                  <div className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{x.desc}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Services */}
        {ps.show_services && (
          <section data-section id="layanan" className="mt-16 scroll-mt-24 md:mt-24">
            <SectionHead eyebrow={ps.services_eyebrow || 'Daftar layanan'} title={ps.services_title || 'Layanan & harga'} href={s.services.length ? bookLink : undefined} />
            {!s.services.length && (
              <div className="mt-6 rounded-2xl border border-dashed border-line2 bg-surface p-6 text-sm text-muted">Salon ini belum mempublikasikan layanan. Hubungi salon untuk informasi harga.</div>
            )}
            {groups.map((c, ci) => (
              <div key={c.id || 'all'} className="mt-10 first-of-type:mt-8">
                <div className="flex items-baseline gap-3 border-b border-line pb-3">
                  <span className="text-[11px] font-semibold tabular-nums tracking-[0.18em] text-faint">{String(ci + 1).padStart(2, '0')} / {String(groups.length).padStart(2, '0')}</span>
                  <h3 className="text-xl font-bold uppercase tracking-[-0.02em] md:text-2xl">{c.name}</h3>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {c.items.map((v) => {
                    const photo = publicUrl(v.photo_path)
                    return (
                      <Link key={v.id} to={bookLink} aria-label={`Booking ${v.name}`} className="group flex items-start gap-4 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line2 hover:bg-surface2 md:p-5">
                        {photo
                          ? <img src={photo} alt="" loading="lazy" className="size-16 shrink-0 rounded-xl object-cover" />
                          : <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-brandsoft text-ink"><Sparkles className="size-5" /></span>}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <div className="font-semibold leading-snug">{v.name}</div>
                            <div className="shrink-0 font-semibold tabular-nums">{rupiah(v.price)}</div>
                          </div>
                          {v.description && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">{v.description}</p>}
                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-0.5 text-[11px] text-muted"><Clock className="size-3" />{durationLabel(v.duration_min)}</span>
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors group-hover:text-ink">Pilih <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
                          </div>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Therapists */}
        {s.therapists.length > 0 && (
          <section data-section id="tim" className="mt-16 scroll-mt-24 md:mt-24">
            <SectionHead eyebrow={ps.team_eyebrow || 'Tim kami'} title={ps.team_title || 'Terapis & staf'} />
            <div className="mt-8 grid grid-cols-2 gap-4 sm:flex sm:flex-wrap">
              {s.therapists.map((t) => {
                const photo = publicUrl(t.photo_path)
                return (
                  <div key={t.id} className="w-full rounded-2xl border border-line bg-surface p-3 sm:w-52">
                    <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-surface2">
                      {photo
                        ? <img src={photo} alt={t.full_name} loading="lazy" className="size-full object-cover" />
                        : <div className="grid size-full place-items-center bg-brandsoft"><span className="text-4xl font-extrabold tracking-tight text-ink">{initials(t.full_name)}</span></div>}
                    </div>
                    <div className="px-1 pb-1 pt-3">
                      <div className="truncate text-sm font-semibold">{t.full_name}</div>
                      <div className="text-xs text-muted">{t.position}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* Gallery */}
        {ps.show_gallery && ps.gallery_paths.length > 0 && (
          <section data-section id="galeri" className="mt-16 scroll-mt-24 md:mt-24">
            <SectionHead eyebrow={ps.gallery_eyebrow || 'Galeri'} title={ps.gallery_title || 'Suasana & hasil'} />
            <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
              {ps.gallery_paths.map((p, i) => {
                const url = publicUrl(p)
                return url ? (
                  <figure key={p} className="overflow-hidden rounded-2xl border border-line bg-surface2">
                    <img src={url} alt={`${s.name} — galeri ${i + 1}`} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 hover:scale-[1.03]" />
                  </figure>
                ) : null
              })}
            </div>
          </section>
        )}

        {/* Location & hours */}
        {ps.show_hours && s.branches.length > 0 && (
          <section data-section id="lokasi" className="mt-16 scroll-mt-24 md:mt-24">
            <SectionHead eyebrow={ps.hours_eyebrow || 'Kunjungi kami'} title={hoursTitle} />
            {(ps.hours_note || mapsHref) && (
              <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
                {ps.hours_note ? <p className="max-w-2xl text-sm leading-relaxed text-muted">{ps.hours_note}</p> : <span />}
                {mapsHref && <a href={mapsHref} target="_blank" rel="noreferrer" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line2 px-3.5 text-[13px] font-medium transition-colors hover:bg-surface2"><MapPin className="size-3.5" />Petunjuk arah</a>}
              </div>
            )}
            <div className={cn('mt-8 grid gap-4', mapsEmbed && s.branches.length === 1 && 'md:grid-cols-[1.2fr_1fr]')}>
              {mapsEmbed && (
                <div className="overflow-hidden rounded-2xl border border-line bg-surface2">
                  <iframe
                    src={mapsEmbed}
                    title={`Peta lokasi ${s.name}`}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    allowFullScreen
                    className="h-[320px] w-full border-0 md:h-full md:min-h-[360px]"
                  />
                </div>
              )}
              <div className={cn('grid gap-4', s.branches.length > 1 && 'md:grid-cols-2')}>
                {s.branches.map((b) => <BranchCard key={b.id} branch={b} tz={s.timezone} today={now?.day} />)}
              </div>
            </div>
          </section>
        )}

        {/* Closing CTA */}
        {ps.show_cta && (
          <section data-section className="mt-16 md:mt-24">
            <div className="relative overflow-hidden rounded-[28px] px-6 py-12 md:px-14 md:py-16" style={{ background: 'var(--brand)', color: 'var(--brand-fg)' }}>
              <span aria-hidden className="pointer-events-none absolute -bottom-10 -right-4 select-none font-black uppercase leading-none tracking-[-0.08em] opacity-[0.08]" style={{ fontSize: 'clamp(8rem, 22vw, 18rem)' }}>{initials(s.name)}</span>
              <div className="relative">
                <p className="text-[10px] font-semibold uppercase tracking-[0.26em] opacity-70">{ps.cta_eyebrow || 'Booking online'}</p>
                <h2 className="mt-3 max-w-2xl text-3xl font-extrabold uppercase leading-[0.95] tracking-[-0.035em] md:text-5xl">{ps.cta_title || 'Waktunya untuk Anda.'}</h2>
                <p className="mt-4 max-w-lg text-sm leading-relaxed opacity-80">{ps.cta_text || 'Pilih layanan dan jadwal yang Anda inginkan, lalu buat booking online. Salon akan mengonfirmasi jadwal kunjungan Anda.'}</p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <LinkButton to={bookLink} size="lg" className="rounded-full bg-[var(--brand-fg)] px-6 text-[var(--brand)] hover:opacity-90">{ctaButton} <ArrowRight className="size-4" /></LinkButton>
                  {wa && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-2 rounded-full border border-current/30 px-6 text-sm font-medium transition hover:bg-black/5"><MessageCircle className="size-4" />Tanya via WhatsApp</a>}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Mobile sticky CTA */}
      {ps.show_sticky_cta && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/90 px-4 pt-3 backdrop-blur-xl sm:hidden" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className="flex items-center gap-2">
            <LinkButton to={bookLink} size="lg" className="flex-1 rounded-full">{ctaButton}</LinkButton>
            {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${waPhone ? `+${waPhone}` : s.name}`} className="grid size-12 shrink-0 place-items-center rounded-full border border-line bg-surface text-ink"><MessageCircle className="size-5" /></a>}
          </div>
        </div>
      )}
    </PublicShell>
  )
}

export function PublicBookPage() {
  const { slug } = useParams(); const q = usePublicSalon(slug)
  if (q.isLoading) return <div className="grid min-h-dvh place-items-center"><Loading /></div>
  const s = q.data
  if (q.error || !s) return <div className="mx-auto max-w-md p-6"><ErrorBox error={q.error ?? new Error('Salon tidak ditemukan')} /></div>
  const ps = normalizePublicSettings(s.public_settings)
  return (
    <PublicShell salon={s}>
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-7 sm:pb-16 md:px-6 md:pt-10">
        <Link className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink" to={`/s/${s.slug}`}><ArrowLeft className="size-4" />{s.name}</Link>
        <div className="mb-7 mt-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-muted">Booking online</p>
          <h1 className="mt-2 text-3xl font-extrabold uppercase leading-[0.95] tracking-[-0.035em] md:text-4xl">{ps.booking_title || 'Booking treatment'}</h1>
          <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-muted">{ps.booking_desc || 'Pilih layanan, tentukan jadwal, lalu isi data Anda. Konfirmasi akan dikirim oleh salon.'}</p>
        </div>
        <BookingFlow salon={s} />
      </main>
    </PublicShell>
  )
}
