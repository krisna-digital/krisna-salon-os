import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Copy, ExternalLink, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { useToast } from '@/hooks/useToast'
import { MAX_GALLERY_IMAGES, normalizePublicSettings, type PublicSettings, type PublicStep } from '@/lib/publicPage'
import { Button, Card, Field, ImageUpload, Input, Notice, PageHeader, Select, Switch, Tabs, Textarea } from '@/components/ui'
import type { Branch } from '@/types/db'

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
const DAY_LABEL: Record<string, string> = { mon: 'Senin', tue: 'Selasa', wed: 'Rabu', thu: 'Kamis', fri: 'Jumat', sat: 'Sabtu', sun: 'Minggu' }
const TIMEZONES = [
  ['Asia/Jakarta', 'WIB — Jakarta, Jawa, Sumatera, Kalimantan Barat & Tengah'],
  ['Asia/Makassar', 'WITA — Bali, NTB, NTT, Sulawesi, Kalimantan Timur/Selatan/Utara'],
  ['Asia/Jayapura', 'WIT — Maluku & Papua'],
] as const

type Tab = 'profile' | 'header' | 'sections' | 'hours' | 'contact'
interface BranchDraft { id: string; name: string; address: string; phone: string; open_hours: Branch['open_hours'] }

function cloneHours(hours: Branch['open_hours']): Branch['open_hours'] {
  return Object.fromEntries(DAY_KEYS.map((k) => [k, hours?.[k] ? [hours[k]![0], hours[k]![1]] : null]))
}
function toBranchDrafts(branches: Branch[]): BranchDraft[] {
  return branches.map((b) => ({ id: b.id, name: b.name, address: b.address ?? '', phone: b.phone ?? '', open_hours: cloneHours(b.open_hours) }))
}

function Group({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {desc && <p className="mt-0.5 text-xs leading-relaxed text-muted">{desc}</p>}
      </div>
      {children}
    </section>
  )
}

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-line bg-surface2 px-3 py-2.5">
      <div className="min-w-0">
        <div className="text-[13px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-xs leading-relaxed text-muted">{hint}</div>}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  )
}

export default function PublicPageSettings() {
  const { salon, salonId, isOwner, branches, refreshSalon } = useSalon()
  const { run: act, busy } = useRunner()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('profile')
  const [f, setF] = useState(() => ({
    name: salon.name,
    tagline: salon.tagline ?? '',
    description: salon.description ?? '',
    address: salon.address ?? '',
    whatsapp: salon.whatsapp ?? '',
    brand: salon.brand_color,
    logo: salon.logo_path,
    cover: salon.cover_path,
    showTherapists: salon.show_therapists,
    timezone: salon.timezone,
    settings: normalizePublicSettings(salon.public_settings),
  }))
  const [drafts, setDrafts] = useState<BranchDraft[]>(() => toBranchDrafts(branches))

  const link = `${location.origin}${location.pathname}#/s/${salon.slug}`
  const okColor = /^#[0-9a-fA-F]{6}$/.test(f.brand)
  const s = f.settings
  const setS = <K extends keyof PublicSettings>(key: K, value: PublicSettings[K]) =>
    setF((prev) => ({ ...prev, settings: { ...prev.settings, [key]: value } }))
  const setStep = (i: number, key: keyof PublicStep, value: string) =>
    setF((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        steps: prev.settings.steps.map((st, idx): PublicStep => (idx === i ? { ...st, [key]: value } : st)),
      },
    }))
  const updateGallery = (index: number, path: string | null) =>
    setF((prev) => {
      const next = [...prev.settings.gallery_paths]
      if (path) next[index] = path
      else next.splice(index, 1)
      return { ...prev, settings: { ...prev.settings, gallery_paths: next } }
    })
  const appendGallery = (path: string | null) => {
    if (!path) return
    setF((prev) => prev.settings.gallery_paths.length >= MAX_GALLERY_IMAGES
      ? prev
      : { ...prev, settings: { ...prev.settings, gallery_paths: [...prev.settings.gallery_paths, path] } })
  }

  const updateDraft = (id: string, patch: Partial<BranchDraft>) =>
    setDrafts((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const updateHours = (id: string, day: string, value: [string, string] | null) =>
    setDrafts((rows) => rows.map((r) => (r.id === id ? { ...r, open_hours: { ...r.open_hours, [day]: value } } : r)))

  const saveMain = async () => {
    const settings = normalizePublicSettings(s)
    const r = await act(() => run(supabase.from('salons').update({
      name: f.name.trim(),
      tagline: f.tagline.trim() || null,
      description: f.description.trim() || null,
      address: f.address.trim() || null,
      whatsapp: f.whatsapp.trim() || null,
      brand_color: f.brand,
      logo_path: f.logo,
      cover_path: f.cover,
      show_therapists: f.showTherapists,
      timezone: f.timezone,
      public_settings: settings,
    }).eq('id', salonId)), { ok: 'Halaman publik diperbarui' })
    if (r.ok) {
      setF((prev) => ({ ...prev, settings }))
      refreshSalon()
    }
  }

  const saveBranch = async (draft: BranchDraft) => {
    const r = await act(() => run(supabase.from('branches').update({
      name: draft.name.trim(),
      address: draft.address.trim() || null,
      phone: draft.phone.trim() || null,
      open_hours: draft.open_hours,
    }).eq('id', draft.id)), { ok: 'Cabang & jam buka disimpan' })
    if (r.ok) refreshSalon()
  }

  const canSaveMain = isOwner && okColor && f.name.trim().length >= 2

  return (
    <div>
      <PageHeader
        title="Halaman Publik"
        desc="Kustomisasi seluruh tampilan halaman salon untuk calon pelanggan dan booking online"
        actions={<a className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line2 px-3 text-sm font-medium hover:bg-surface2" href={link} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />Buka halaman</a>}
      />
      {!isOwner && <Notice tone="warn" className="mb-3">Hanya owner yang dapat mengubah halaman publik.</Notice>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <div className="p-4 md:p-5">
            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                { id: 'profile', label: 'Profil & gambar' },
                { id: 'header', label: 'Header & hero' },
                { id: 'sections', label: 'Bagian halaman' },
                { id: 'hours', label: 'Lokasi & jam' },
                { id: 'contact', label: 'Kontak & sosial' },
              ]}
            />
            <fieldset disabled={!isOwner} className="space-y-5">
              {tab === 'profile' && (
                <>
                  <Group title="Identitas salon" desc="Nama, tagline, dan deskripsi tampil di bagian atas halaman publik.">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Nama salon" required>
                        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} />
                      </Field>
                      <Field label="Tagline" hint="Tampil di bawah nama salon dan sebagai eyebrow hero bila kolom hero dikosongkan.">
                        <Input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} maxLength={120} />
                      </Field>
                    </div>
                    <Field label="Deskripsi" hint="Tampil di hero dan ringkasan halaman publik.">
                      <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={1000} rows={3} />
                    </Field>
                  </Group>

                  <Group title="Gambar & visual" desc="Maksimal 5 MB per gambar (JPG, PNG, WEBP, SVG).">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Logo salon">
                        <ImageUpload salonId={salonId} folder="logo" value={f.logo} onChange={(p) => setF({ ...f, logo: p })} label="Unggah logo" round />
                      </Field>
                      <Field label="Foto sampul (latar hero)">
                        <ImageUpload salonId={salonId} folder="cover" value={f.cover} onChange={(p) => setF({ ...f, cover: p })} label="Unggah sampul" />
                      </Field>
                    </div>
                    <Field label="Gambar hero / gambar tagline" hint="Tampil sebagai panel gambar di sisi kanan hero. Cocok untuk foto unggulan atau promo.">
                      <ImageUpload salonId={salonId} folder="hero" value={s.hero_image_path} onChange={(p) => setS('hero_image_path', p)} label="Unggah gambar hero" />
                    </Field>
                    <Field label="Keterangan gambar hero">
                      <Input value={s.hero_image_caption} onChange={(e) => setS('hero_image_caption', e.target.value)} maxLength={120} placeholder="Contoh: Signature treatment bulan ini" />
                    </Field>
                  </Group>

                  <Group title="Tema & zona waktu">
                    <Field label="Warna brand" error={okColor ? undefined : 'Gunakan format #RRGGBB'}>
                      <div className="flex items-center gap-2">
                        <input aria-label="Pilih warna" type="color" value={okColor ? f.brand : '#0f766e'} onChange={(e) => setF({ ...f, brand: e.target.value })} className="h-10 w-12 rounded border border-line2" />
                        <Input className="w-32" value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} />
                      </div>
                    </Field>
                    <Field label="Zona waktu salon" hint="Dipakai untuk badge buka/tutup otomatis dan slot jadwal booking.">
                      <Select value={f.timezone} onChange={(e) => setF({ ...f, timezone: e.target.value })}>
                        {TIMEZONES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                      </Select>
                    </Field>
                  </Group>
                </>
              )}

              {tab === 'header' && (
                <>
                  <Group title="Header & navigasi" desc="Atur teks kecil di bawah logo, pengumuman, serta tombol yang tampil di header.">
                    <Field label="Label brand di header" hint="Kosongkan untuk memakai bawaan: Salon & perawatan.">
                      <Input value={s.brand_label} onChange={(e) => setS('brand_label', e.target.value)} maxLength={60} placeholder="Salon & perawatan" />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Teks pengumuman" hint="Tampil sebagai strip di paling atas halaman. Kosongkan untuk menyembunyikan.">
                        <Input value={s.announcement} onChange={(e) => setS('announcement', e.target.value)} maxLength={160} placeholder="Contoh: Promo facial 20% sampai akhir bulan" />
                      </Field>
                      <Field label="Tautan pengumuman" hint="Opsional, harus diawali https://">
                        <Input value={s.announcement_url} onChange={(e) => setS('announcement_url', e.target.value)} maxLength={300} placeholder="https://..." />
                      </Field>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <ToggleRow label="Tombol tema" hint="Terang / gelap" checked={s.show_theme_toggle} onChange={(v) => setS('show_theme_toggle', v)} />
                      <ToggleRow label="Tombol masuk / akun" checked={s.show_login} onChange={(v) => setS('show_login', v)} />
                      <ToggleRow label="Tombol booking di header" checked={s.show_header_cta} onChange={(v) => setS('show_header_cta', v)} />
                    </div>
                  </Group>

                  <Group title="Hero / banner utama" desc="Kosongkan kolom teks untuk memakai data bawaan salon.">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Eyebrow hero" hint="Teks kecil di atas judul utama.">
                        <Input value={s.hero_eyebrow} onChange={(e) => setS('hero_eyebrow', e.target.value)} maxLength={80} placeholder={f.tagline.trim() || 'Salon & perawatan'} />
                      </Field>
                      <Field label="Label tombol utama">
                        <Input value={s.hero_cta_label} onChange={(e) => setS('hero_cta_label', e.target.value)} maxLength={60} placeholder="Booking sekarang" />
                      </Field>
                    </div>
                    <Field label="Judul hero">
                      <Input value={s.hero_title} onChange={(e) => setS('hero_title', e.target.value)} maxLength={120} placeholder={f.name || 'Nama salon'} />
                    </Field>
                    <Field label="Subjudul / deskripsi hero">
                      <Textarea value={s.hero_subtitle} onChange={(e) => setS('hero_subtitle', e.target.value)} maxLength={500} rows={3} placeholder="Pilih layanan favorit Anda, tentukan jadwal yang tersedia, dan selesaikan booking online." />
                    </Field>
                    <ToggleRow label="Tampilkan tombol WhatsApp di hero" checked={s.hero_show_whatsapp} onChange={(v) => setS('hero_show_whatsapp', v)} />
                  </Group>

                  <Group title="Halaman booking" desc="Judul dan keterangan di halaman pemilihan jadwal booking.">
                    <Field label="Judul halaman booking">
                      <Input value={s.booking_title} onChange={(e) => setS('booking_title', e.target.value)} maxLength={120} placeholder="Booking treatment" />
                    </Field>
                    <Field label="Keterangan halaman booking">
                      <Textarea value={s.booking_desc} onChange={(e) => setS('booking_desc', e.target.value)} maxLength={500} rows={2} placeholder="Pilih layanan, tentukan jadwal, lalu isi data Anda. Konfirmasi akan dikirim oleh salon." />
                    </Field>
                  </Group>
                </>
              )}

              {tab === 'sections' && (
                <>
                  <Group title="Tampilkan bagian" desc="Matikan bagian yang belum ingin ditampilkan di halaman publik.">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <ToggleRow label="Langkah booking (3 langkah)" checked={s.show_steps} onChange={(v) => setS('show_steps', v)} />
                      <ToggleRow label="Daftar layanan & harga" checked={s.show_services} onChange={(v) => setS('show_services', v)} />
                      <ToggleRow label="Daftar terapis / tim" hint="Data terapis hanya diambil dari database jika aktif." checked={f.showTherapists} onChange={(v) => setF((prev) => ({ ...prev, showTherapists: v }))} />
                      <ToggleRow label="Galeri foto" hint="Tampil jika ada minimal 1 gambar galeri." checked={s.show_gallery} onChange={(v) => setS('show_gallery', v)} />
                      <ToggleRow label="Lokasi & jam buka" checked={s.show_hours} onChange={(v) => setS('show_hours', v)} />
                      <ToggleRow label="Bagian ajakan booking (CTA)" checked={s.show_cta} onChange={(v) => setS('show_cta', v)} />
                      <ToggleRow label="Tombol booking sticky di mobile" checked={s.show_sticky_cta} onChange={(v) => setS('show_sticky_cta', v)} />
                    </div>
                  </Group>

                  {s.show_steps && (
                    <Group title="Teks 3 langkah booking">
                      <div className="space-y-2">
                        {s.steps.map((st, i) => (
                          <div key={i} className="grid gap-2 rounded-lg border border-line bg-surface2 p-3 sm:grid-cols-[110px_1fr]">
                            <div className="pt-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted">Langkah {i + 1}</div>
                            <div className="grid gap-2 sm:grid-cols-2">
                              <Field label="Judul"><Input value={st.title} onChange={(e) => setStep(i, 'title', e.target.value)} maxLength={80} /></Field>
                              <Field label="Keterangan"><Input value={st.desc} onChange={(e) => setStep(i, 'desc', e.target.value)} maxLength={240} /></Field>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Group>
                  )}

                  {s.show_services && (
                    <Group title="Judul bagian layanan">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Eyebrow" hint="Kosongkan untuk bawaan."><Input value={s.services_eyebrow} onChange={(e) => setS('services_eyebrow', e.target.value)} maxLength={80} placeholder="Daftar layanan" /></Field>
                        <Field label="Judul"><Input value={s.services_title} onChange={(e) => setS('services_title', e.target.value)} maxLength={120} placeholder="Layanan & harga" /></Field>
                      </div>
                    </Group>
                  )}

                  <Group title="Judul bagian tim">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Eyebrow"><Input value={s.team_eyebrow} onChange={(e) => setS('team_eyebrow', e.target.value)} maxLength={80} placeholder="Tim kami" /></Field>
                      <Field label="Judul"><Input value={s.team_title} onChange={(e) => setS('team_title', e.target.value)} maxLength={120} placeholder="Terapis & staf" /></Field>
                    </div>
                  </Group>

                  {s.show_gallery && (
                    <Group title="Galeri foto" desc={`Unggah hingga ${MAX_GALLERY_IMAGES} gambar. Tampil sebagai grid galeri di halaman publik.`}>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Eyebrow"><Input value={s.gallery_eyebrow} onChange={(e) => setS('gallery_eyebrow', e.target.value)} maxLength={80} placeholder="Galeri" /></Field>
                        <Field label="Judul"><Input value={s.gallery_title} onChange={(e) => setS('gallery_title', e.target.value)} maxLength={120} placeholder="Suasana & hasil" /></Field>
                      </div>
                      <div className="space-y-3">
                        {s.gallery_paths.map((p, i) => (
                          <ImageUpload key={p} salonId={salonId} folder="gallery" value={p} onChange={(next) => updateGallery(i, next)} label={`Gambar ${i + 1}`} />
                        ))}
                        {s.gallery_paths.length < MAX_GALLERY_IMAGES && (
                          <div className="flex items-center gap-3">
                            <ImageUpload salonId={salonId} folder="gallery" value={null} onChange={appendGallery} label="Tambah gambar galeri" />
                            <span className="text-xs text-muted">{s.gallery_paths.length}/{MAX_GALLERY_IMAGES} gambar</span>
                          </div>
                        )}
                      </div>
                    </Group>
                  )}

                  <Group title="Judul bagian lokasi">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Eyebrow"><Input value={s.hours_eyebrow} onChange={(e) => setS('hours_eyebrow', e.target.value)} maxLength={80} placeholder="Kunjungi kami" /></Field>
                      <Field label="Judul" hint="Kosongkan untuk otomatis: Lokasi & jam buka / Cabang & jam buka."><Input value={s.hours_title} onChange={(e) => setS('hours_title', e.target.value)} maxLength={120} placeholder="Otomatis" /></Field>
                    </div>
                    <Field label="Catatan lokasi / jam buka" hint="Tampil di bawah judul bagian lokasi, misalnya info parkir atau hari libur.">
                      <Textarea value={s.hours_note} onChange={(e) => setS('hours_note', e.target.value)} maxLength={500} rows={2} placeholder="Contoh: Parkir tersedia di basement. Libur nasional tutup." />
                    </Field>
                  </Group>

                  {s.show_cta && (
                    <Group title="Teks ajakan booking (CTA)">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Eyebrow"><Input value={s.cta_eyebrow} onChange={(e) => setS('cta_eyebrow', e.target.value)} maxLength={80} placeholder="Booking online" /></Field>
                        <Field label="Label tombol"><Input value={s.cta_button_label} onChange={(e) => setS('cta_button_label', e.target.value)} maxLength={60} placeholder="Booking sekarang" /></Field>
                      </div>
                      <Field label="Judul"><Input value={s.cta_title} onChange={(e) => setS('cta_title', e.target.value)} maxLength={120} placeholder="Waktunya untuk Anda." /></Field>
                      <Field label="Deskripsi"><Textarea value={s.cta_text} onChange={(e) => setS('cta_text', e.target.value)} maxLength={500} rows={2} placeholder="Pilih layanan dan jadwal yang Anda inginkan, lalu buat booking online." /></Field>
                    </Group>
                  )}

                  <Group title="Footer">
                    <Field label="Teks deskripsi footer" hint="Tampil di kolom pertama footer.">
                      <Textarea value={s.footer_text} onChange={(e) => setS('footer_text', e.target.value)} maxLength={500} rows={2} placeholder="Pilih layanan dan jadwal yang Anda inginkan, lalu selesaikan booking online." />
                    </Field>
                  </Group>
                </>
              )}

              {tab === 'hours' && (
                <>
                  <Group title="Lokasi utama & peta" desc="Alamat utama tampil di hero dan footer. Detail tiap cabang diatur di bawah.">
                    <Field label="Alamat utama salon">
                      <Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} maxLength={300} placeholder="Alamat lengkap salon" />
                    </Field>
                    <Field label="Tautan Google Maps / petunjuk arah" hint="Tempel tautan Google Maps (mis. https://www.google.com/maps/place/... atau https://maps.google.com/?q=alamat). Peta lokasi otomatis tampil di halaman publik dan tombol Petunjuk arah memakai tautan ini. Bila tautan pendek (maps.app.goo.gl), peta memakai alamat salon/cabang.">
                      <Input value={s.maps_url} onChange={(e) => setS('maps_url', e.target.value)} maxLength={300} placeholder="https://www.google.com/maps/place/..." />
                    </Field>
                  </Group>

                  <Group title="Cabang & jam buka" desc="Atur nama, alamat, telepon, dan jam operasional tiap cabang. Jam ini juga dipakai mesin booking.">
                    {!drafts.length && <Notice tone="info">Belum ada cabang aktif. Tambahkan cabang melalui menu Cabang.</Notice>}
                    {drafts.map((d) => (
                      <div key={d.id} className="rounded-xl border border-line bg-surface2 p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-semibold">{d.name.trim() || 'Cabang tanpa nama'}</div>
                          <Button size="sm" loading={busy} disabled={d.name.trim().length < 2} onClick={() => void saveBranch(d)}>Simpan cabang</Button>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Nama cabang" required><Input value={d.name} onChange={(e) => updateDraft(d.id, { name: e.target.value })} maxLength={80} /></Field>
                          <Field label="Telepon cabang"><Input inputMode="tel" value={d.phone} onChange={(e) => updateDraft(d.id, { phone: e.target.value })} maxLength={30} /></Field>
                        </div>
                        <Field label="Alamat cabang" className="mt-3"><Input value={d.address} onChange={(e) => updateDraft(d.id, { address: e.target.value })} maxLength={300} /></Field>
                        <div className="mt-3">
                          <div className="mb-1.5 text-[13px] font-medium">Jam buka mingguan</div>
                          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
                            {DAY_KEYS.map((k) => {
                              const h = d.open_hours?.[k] ?? null
                              return (
                                <li key={k} className="flex flex-wrap items-center gap-2 px-3 py-2">
                                  <span className="w-16 text-[13px]">{DAY_LABEL[k]}</span>
                                  <Switch checked={Boolean(h)} onChange={(v) => updateHours(d.id, k, v ? ['09:00', '20:00'] : null)} label={`${DAY_LABEL[k]} buka`} />
                                  <span className="w-12 text-xs text-muted">{h ? 'Buka' : 'Tutup'}</span>
                                  {h && (
                                    <>
                                      <Input aria-label={`${DAY_LABEL[k]} jam buka`} className="h-9 w-28" type="time" value={h[0]} onChange={(e) => updateHours(d.id, k, [e.target.value, h[1]])} />
                                      <span className="text-muted">–</span>
                                      <Input aria-label={`${DAY_LABEL[k]} jam tutup`} className="h-9 w-28" type="time" value={h[1]} onChange={(e) => updateHours(d.id, k, [h[0], e.target.value])} />
                                    </>
                                  )}
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      </div>
                    ))}
                    <p className="text-xs text-muted">Butuh menambah cabang, bed, aturan booking, atau memblokir jadwal? Buka menu <Link to="/app/branches" className="font-medium text-brand hover:underline">Cabang</Link>.</p>
                  </Group>
                </>
              )}

              {tab === 'contact' && (
                <>
                  <Group title="Kontak utama" desc="Dipakai untuk tombol WhatsApp, tautan kontak di footer, dan area kontak.">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="WhatsApp salon" hint="Format 08xx atau 628xx.">
                        <Input inputMode="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} maxLength={30} />
                      </Field>
                      <Field label="Email salon" hint="Opsional, tampil sebagai tautan email di footer.">
                        <Input type="email" value={s.email} onChange={(e) => setS('email', e.target.value)} maxLength={160} placeholder="halo@salon.com" />
                      </Field>
                    </div>
                  </Group>

                  <Group title="Media sosial" desc="Opsional. Tautan tampil di footer bila formatnya URL http(s) yang valid.">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Instagram"><Input value={s.instagram} onChange={(e) => setS('instagram', e.target.value)} maxLength={300} placeholder="https://instagram.com/namasalon" /></Field>
                      <Field label="TikTok"><Input value={s.tiktok} onChange={(e) => setS('tiktok', e.target.value)} maxLength={300} placeholder="https://tiktok.com/@namasalon" /></Field>
                      <Field label="Facebook"><Input value={s.facebook} onChange={(e) => setS('facebook', e.target.value)} maxLength={300} placeholder="https://facebook.com/namasalon" /></Field>
                    </div>
                  </Group>

                  <Group title="Halaman lain">
                    <p className="text-[13px] leading-relaxed text-muted">Daftar layanan, foto layanan, kategori, harga, dan daftar terapis diatur dari menu <Link to="/app/services" className="font-medium text-brand hover:underline">Layanan</Link> dan <Link to="/app/employees" className="font-medium text-brand hover:underline">Karyawan</Link>. Semua data aktif tersebut otomatis tampil di halaman publik.</p>
                  </Group>
                </>
              )}
            </fieldset>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <span className="text-xs text-muted">Perubahan di semua tab tersimpan sekaligus. Cabang disimpan per kartu.</span>
              <Button loading={busy} disabled={!canSaveMain} onClick={() => void saveMain()}>Simpan perubahan</Button>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="h-fit p-4">
            <h3 className="text-sm font-semibold">Tautan salon</h3>
            <p className="mt-3 break-all rounded-lg bg-surface2 p-2.5 text-[13px]">{link}</p>
            <Button className="mt-2" variant="outline" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.push('success', 'Tautan disalin'))}><Copy className="size-4" />Salin tautan</Button>
            <a className="mt-2 flex h-10 items-center justify-center gap-1.5 rounded-lg border border-line2 px-3 text-sm font-medium hover:bg-surface2" href={`${link}/book`} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />Buka halaman booking</a>
          </Card>
          <Card className="h-fit p-4">
            <h3 className="text-sm font-semibold">Tips kustomisasi</h3>
            <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-muted">
              <li className="flex gap-2"><ImagePlus className="mt-0.5 size-4 shrink-0 text-brand" />Logo, sampul hero, gambar hero/tagline, dan galeri bisa diunggah langsung.</li>
              <li className="flex gap-2"><Plus className="mt-0.5 size-4 shrink-0 text-brand" />Kosongkan teks judul/eyebrow untuk memakai teks bawaan otomatis.</li>
              <li className="flex gap-2"><Trash2 className="mt-0.5 size-4 shrink-0 text-brand" />Matikan bagian yang belum siap lewat tab Bagian halaman.</li>
            </ul>
            <p className="mt-3 text-xs text-muted">Halaman publik hanya menampilkan data yang sengaja dibuka. Data pelanggan tidak pernah tampil.</p>
          </Card>
        </div>
      </div>
    </div>
  )
}
