import { useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { useToast } from '@/hooks/useToast'
import { Button, Card, CardHeader, Field, ImageUpload, Input, Notice, PageHeader, Switch, Textarea } from '@/components/ui'

export default function PublicPageSettings() {
  const { salon, salonId, isOwner, refreshSalon } = useSalon(); const { run: act, busy } = useRunner(); const toast = useToast()
  const [f, setF] = useState({ name: salon.name, tagline: salon.tagline ?? '', description: salon.description ?? '', address: salon.address ?? '', whatsapp: salon.whatsapp ?? '', brand: salon.brand_color, logo: salon.logo_path, cover: salon.cover_path, show: salon.show_therapists })
  const link = `${location.origin}${location.pathname}#/s/${salon.slug}`
  const okColor = /^#[0-9a-fA-F]{6}$/.test(f.brand)
  return (
    <div>
      <PageHeader title="Halaman Publik" desc="Tampilan salon untuk calon pelanggan dan booking online" actions={<a className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line2 px-3 text-sm font-medium hover:bg-surface2" href={link} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />Buka halaman</a>} />
      {!isOwner && <Notice tone="warn" className="mb-3">Hanya owner yang dapat mengubah halaman publik.</Notice>}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card><CardHeader title="Profil & tampilan" /><fieldset disabled={!isOwner} className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Logo"><ImageUpload salonId={salonId} folder="logo" value={f.logo} onChange={(p) => setF({ ...f, logo: p })} label="Unggah logo" /></Field><Field label="Foto sampul"><ImageUpload salonId={salonId} folder="cover" value={f.cover} onChange={(p) => setF({ ...f, cover: p })} label="Unggah sampul" /></Field></div>
          <Field label="Nama salon" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} /></Field>
          <Field label="Tagline"><Input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} maxLength={120} /></Field>
          <Field label="Deskripsi"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={1000} /></Field>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Alamat"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field><Field label="WhatsApp salon" hint="Format 08xx atau 628xx"><Input inputMode="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></Field></div>
          <Field label="Warna brand" error={okColor ? undefined : 'Gunakan format #RRGGBB'}><div className="flex items-center gap-2"><input aria-label="Pilih warna" type="color" value={okColor ? f.brand : '#0f766e'} onChange={(e) => setF({ ...f, brand: e.target.value })} className="h-10 w-12 rounded border border-line2" /><Input className="w-32" value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} /></div></Field>
          <Switch checked={f.show} onChange={(v) => setF({ ...f, show: v })} label="Tampilkan daftar therapist di halaman publik" />
          <Button loading={busy} disabled={!okColor || f.name.trim().length < 2} onClick={async () => { const r = await act(() => run(supabase.from('salons').update({ name: f.name.trim(), tagline: f.tagline || null, description: f.description || null, address: f.address || null, whatsapp: f.whatsapp || null, brand_color: f.brand, logo_path: f.logo, cover_path: f.cover, show_therapists: f.show }).eq('id', salonId)), { ok: 'Halaman publik diperbarui' }); if (r.ok) refreshSalon() }}>Simpan perubahan</Button></fieldset></Card>
        <Card className="h-fit"><CardHeader title="Tautan salon" /><p className="break-all rounded-lg bg-surface2 p-2.5 text-[13px]">{link}</p><Button className="mt-2" variant="outline" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.push('success', 'Tautan disalin'))}><Copy className="size-4" />Salin tautan</Button><p className="mt-3 text-xs text-muted">Halaman publik hanya menampilkan data yang sengaja dibuka (profil, layanan aktif, ketersediaan). Data pelanggan tidak pernah tampil.</p></Card>
      </div>
    </div>
  )
}
