import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Clock, Info, Sparkles } from 'lucide-react'
import { motion, AnimatePresence } from 'motion/react'
import { rpc } from '@/lib/supabase'
import { fmtTime, rupiah, durationLabel, todayKey, addDays, fmtDayLabel, zonedToIso, dateKey } from '@/lib/format'
import { fullSlotMessage, parseNext } from '@/lib/slots'
import { AppError } from '@/lib/errors'
import { cn } from '@/lib/cn'
import { useAuth } from '@/hooks/useAuth'
import { useRunner } from '@/hooks/useRunner'
import { publicUrl } from '@/lib/storage'
import { Button, Card, Field, Input, LinkButton, Loading, Notice, Textarea } from '@/components/ui'
import type { PublicSalon, SlotInfo } from '@/types/db'

interface SlotsRes { date: string; total_duration_min: number; open: boolean; slots: SlotInfo[] }
interface CheckRes { available: boolean; reason?: string; next_available_at?: string | null }

export default function BookingFlow({ salon }: { salon: PublicSalon }) {
  const tz = salon.timezone; const loc = useLocation()
  const { user, customerMemberships, refresh } = useAuth(); const { run, busy } = useRunner()
  const [ids, setIds] = useState<string[]>([])
  const bookable = salon.branches.filter((b) => b.allow_public_booking)
  const [branch, setBranch] = useState(bookable[0]?.id ?? '')
  const [date, setDate] = useState(todayKey(tz))
  const [picked, setPicked] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'warn' | 'danger' | 'info'; text: string; next?: string | null } | null>(null)
  const [notes, setNotes] = useState(''); const [done, setDone] = useState<string | null>(null)
  const [profile, setProfile] = useState({ full_name: '', phone: '' })
  const meta = (user?.user_metadata ?? {}) as { full_name?: string; phone?: string }
  const isCustomer = customerMemberships.some((m) => m.salons.slug === salon.slug)
  const needProfile = Boolean(user) && !isCustomer && !(meta.full_name && meta.phone)
  const chosen = salon.services.filter((s) => ids.includes(s.id))
  const totalMin = chosen.reduce((a, s) => a + s.duration_min, 0); const totalPrice = chosen.reduce((a, s) => a + Number(s.price), 0)

  const slotsQ = useQuery({
    queryKey: ['slots', salon.slug, branch, date, ids.join(',')], enabled: ids.length > 0 && Boolean(branch),
    queryFn: () => rpc<SlotsRes>('get_public_slots', { p_slug: salon.slug, p_branch: branch, p_date: date, p_service_ids: ids }),
  })
  useEffect(() => { setPicked(null); setNotice(null) }, [ids, branch, date])

  const toggle = (id: string) => setIds((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 3 ? cur : [...cur, id])

  async function clickSlot(s: SlotInfo) {
    setNotice(null)
    if (s.available) { setPicked(s.start); return }
    setPicked(null)
    if (s.reason === 'PAST') return setNotice({ tone: 'info', text: 'Waktu ini sudah lewat atau terlalu dekat. Pilih jam lain.' })
    if (s.reason === 'TOO_FAR') return setNotice({ tone: 'info', text: 'Tanggal ini di luar batas waktu booking salon.' })
    const r = await run(() => rpc<CheckRes>('check_public_slot', { p_slug: salon.slug, p_branch: branch, p_start: s.start, p_service_ids: ids }), { silent: true })
    if (!r.ok) return
    const c = r.data
    if (c.available) { setPicked(s.start); return }
    if (c.reason === 'FULL') setNotice({ tone: 'warn', text: fullSlotMessage(c.next_available_at, tz, date), next: c.next_available_at })
    else if (c.reason === 'CLOSED') setNotice({ tone: 'warn', text: 'Salon tutup pada waktu tersebut.', next: c.next_available_at })
    else setNotice({ tone: 'warn', text: `Tidak ada therapist yang tersedia untuk layanan pada jam tersebut.${c.next_available_at ? ` Jam terdekat yang tersedia: ${fmtTime(c.next_available_at, tz)}.` : ''}`, next: c.next_available_at })
  }
  const jumpNext = (next: string) => { const p = parseNext(next, tz); if (!p) return; setDate(p.day); setNotice(null); setTimeout(() => setPicked(zonedToIso(p.day, p.time, tz)), 400) }

  async function submit() {
    if (!picked) return
    const r = await run(async () => {
      if (!isCustomer) {
        await rpc('join_salon_as_customer', { p_slug: salon.slug, p_full_name: (meta.full_name ?? profile.full_name).trim(), p_phone: (meta.phone ?? profile.phone).trim(), p_email: user?.email ?? null })
        await refresh()
      }
      return rpc<string>('submit_public_booking', { p_slug: salon.slug, p_branch: branch, p_start: picked, p_service_ids: ids, p_notes: notes || null })
    }, { silent: true })
    if (r.ok) { setDone(r.data); return }
    const e = r.error as AppError
    if (e.code === 'SLOT_FULL') { setNotice({ tone: 'warn', text: fullSlotMessage(e.detail, tz, date), next: e.detail }); setPicked(null); void slotsQ.refetch() }
    else setNotice({ tone: 'danger', text: e.message })
  }

  if (done) return (
    <Card className="p-8 text-center">
      <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mx-auto grid size-14 place-items-center rounded-full bg-oksoft text-ok"><CheckCircle2 className="size-7" /></motion.div>
      <h2 className="mt-4 text-lg font-semibold">Permintaan booking terkirim</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">Booking Anda berstatus <b>menunggu konfirmasi</b>. Pihak salon akan mengonfirmasi dan dapat menyesuaikan durasi treatment. Anda dapat memantau statusnya di akun Anda.</p>
      <div className="mt-5 flex justify-center gap-2"><LinkButton to="/me/upcoming">Lihat jadwal saya</LinkButton><Button variant="outline" onClick={() => { setDone(null); setIds([]); setPicked(null) }}>Booking lagi</Button></div>
    </Card>)

  const slots = slotsQ.data?.slots ?? []
  const nextPath = encodeURIComponent(loc.pathname)

  return (
    <div className="space-y-5">
      <Card className="p-4 md:p-5">
        <StepTitle n={1} title="Pilih layanan" hint="Maksimal 3 layanan dalam satu booking" />
        {salon.services.length === 0 ? (
          <div className="mt-3"><Notice tone="warn">Salon ini belum menambahkan layanan, jadi booking online belum bisa dilakukan. Silakan hubungi salon untuk informasi layanan.</Notice></div>
        ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {salon.services.map((s) => {
            const on = ids.includes(s.id); const url = publicUrl(s.photo_path)
            return (
              <button key={s.id} onClick={() => toggle(s.id)} disabled={!on && ids.length >= 3} aria-pressed={on}
                className={cn('flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:opacity-50', on ? 'border-brand bg-brandsoft' : 'border-line hover:border-line2 hover:bg-surface2')}>
                {url && <img src={url} alt="" loading="lazy" className="size-12 shrink-0 rounded-md object-cover" />}
                <div className="min-w-0 flex-1"><div className="font-medium">{s.name}</div><div className="text-[13px] text-muted">{durationLabel(s.duration_min)} · {rupiah(s.price)}</div></div>
                <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[11px]', on ? 'border-brand bg-brand text-brandfg' : 'border-line2')}>{on ? ids.indexOf(s.id) + 1 : ''}</span>
              </button>)
          })}
        </div>
        )}
        {chosen.length > 0 && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface2 px-3 py-2 text-[13px]"><span>{chosen.length} layanan · estimasi {durationLabel(totalMin)}</span><b>{rupiah(totalPrice)}</b></div>}
      </Card>

      <Card className="p-4 md:p-5">
        <StepTitle n={2} title="Pilih tanggal dan jam" hint="Hanya slot tersedia yang dapat dipilih" />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {bookable.length > 1 && <Field label="Cabang"><select value={branch} onChange={(e) => setBranch(e.target.value)} className="h-10 w-full rounded-lg border border-line2 bg-surface px-3">{bookable.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
          <Field label="Tanggal"><Input type="date" value={date} min={todayKey(tz)} max={addDays(todayKey(tz), 90)} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
        </div>
        <div className="mt-4">
          {!ids.length ? <p className="text-[13px] text-muted">Pilih layanan terlebih dahulu.</p>
            : slotsQ.isLoading ? <Loading text="Memeriksa ketersediaan…" />
            : !slotsQ.data?.open ? <Notice tone="warn">Salon tutup pada {fmtDayLabel(date)}. Pilih tanggal lain.</Notice>
            : !slots.length ? <Notice tone="warn">Durasi layanan melebihi jam operasional pada hari ini.</Notice>
            : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6" role="listbox" aria-label="Slot waktu">
                {slots.map((s) => {
                  const sel = picked === s.start
                  return (
                    <button key={s.start} role="option" aria-selected={sel} onClick={() => void clickSlot(s)}
                      className={cn('h-10 rounded-lg border text-sm font-medium tabular-nums transition-colors', sel ? 'border-brand bg-brand text-brandfg' : s.available ? 'border-line2 hover:border-brand hover:bg-brandsoft' : 'border-dashed border-line text-faint line-through decoration-faint/60')}>
                      {fmtTime(s.start, tz)}
                    </button>)
                })}
              </div>)}
        </div>
        <AnimatePresence>
          {notice && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4">
              <Notice tone={notice.tone}><div className="flex items-start gap-2"><Info className="mt-0.5 size-4 shrink-0" /><div className="flex-1"><div className="font-medium">{notice.text}</div>
                {notice.next && parseNext(notice.next, tz) && <Button size="sm" variant="outline" className="mt-2" onClick={() => jumpNext(notice.next!)}><Clock className="size-4" />Pilih slot berikutnya ({parseNext(notice.next, tz)!.time.replace(':', '.')})</Button>}</div></div></Notice>
            </motion.div>)}
        </AnimatePresence>
      </Card>

      <Card className="p-4 md:p-5">
        <StepTitle n={3} title="Konfirmasi" />
        {picked && <div className="mt-3 flex items-center gap-2 rounded-lg bg-brandsoft px-3 py-2 text-sm"><Sparkles className="size-4 text-brand" /><span><b>{fmtDayLabel(dateKey(picked, tz))}</b>, pukul <b>{fmtTime(picked, tz).replace(':', '.')}</b> · {chosen.map((c) => c.name).join(' + ')}</span></div>}
        <div className="mt-3 space-y-3">
          <Field label="Catatan (opsional)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Keluhan, preferensi therapist, dll." /></Field>
          {!user ? (
            <Notice tone="info"><div className="font-medium">Masuk atau daftar untuk mengirim booking</div>
              <div className="mt-2 flex gap-2"><LinkButton size="sm" to={`/login?next=${nextPath}&salon=${salon.slug}`}>Masuk</LinkButton><LinkButton size="sm" variant="outline" to={`/register?next=${nextPath}&salon=${salon.slug}`}>Daftar</LinkButton></div></Notice>
          ) : (
            <>
              {needProfile && <div className="grid gap-3 sm:grid-cols-2"><Field label="Nama lengkap" required><Input value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} /></Field><Field label="Nomor HP" required><Input type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field></div>}
              <Button size="lg" className="w-full sm:w-auto" disabled={!picked || !ids.length || (needProfile && (profile.full_name.length < 2 || profile.phone.length < 8))} loading={busy} onClick={() => void submit()}>Kirim permintaan booking</Button>
              <p className="text-xs text-muted">Booking akan dikonfirmasi oleh pihak salon. Durasi final dapat disesuaikan saat konfirmasi.</p>
            </>)}
        </div>
      </Card>
      <p className="text-center text-xs text-muted">Butuh bantuan? {salon.whatsapp ? <a className="text-brand" href={`https://wa.me/${salon.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">Hubungi via WhatsApp</a> : <Link to={`/s/${salon.slug}`} className="text-brand">Lihat info salon</Link>}</p>
    </div>
  )
}
const StepTitle = ({ n, title, hint }: { n: number; title: string; hint?: string }) => (
  <div className="flex items-center gap-3"><span className="grid size-6 place-items-center rounded-full bg-brand text-xs font-semibold text-brandfg">{n}</span><div><h2 className="font-semibold leading-tight">{title}</h2>{hint && <p className="text-xs text-muted">{hint}</p>}</div></div>
)
