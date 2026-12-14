import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { callFunction } from '@/lib/supabase'
import { useRunner } from '@/hooks/useRunner'
import { Button, Card, Field, Input, Notice, PageHeader, Select } from '@/components/ui'
import { usePlans } from './data'

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
export default function NewSalon() {
  const nav = useNavigate(); const { run: act, busy } = useRunner(); const plans = usePlans()
  const [f, setF] = useState({ name: '', slug: '', owner_name: '', owner_email: '', plan_code: 'starter', brand_color: '#0f766e' }); const [touched, setTouched] = useState(false)
  const ok = f.name.trim().length >= 2 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug) && /^\S+@\S+\.\S+$/.test(f.owner_email)
  return (
    <div className="max-w-2xl"><PageHeader title="Tambah Salon" desc="Owner salon menerima email undangan untuk membuat kata sandinya sendiri. Anda tidak pernah memegang kata sandi owner." />
      <Card><div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama salon" required className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, slug: touched ? f.slug : slugify(e.target.value) })} /></Field>
        <Field label="Slug (URL publik)" required hint="huruf kecil, angka, tanda hubung"><Input value={f.slug} onChange={(e) => { setTouched(true); setF({ ...f, slug: slugify(e.target.value) }) }} /></Field>
        <Field label="Paket"><Select value={f.plan_code} onChange={(e) => setF({ ...f, plan_code: e.target.value })}>{(plans.data ?? []).filter((p) => p.is_active).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</Select></Field>
        <Field label="Nama owner"><Input value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} /></Field>
        <Field label="Email owner" required><Input type="email" value={f.owner_email} onChange={(e) => setF({ ...f, owner_email: e.target.value })} /></Field>
        <Field label="Warna brand"><input type="color" aria-label="Warna brand" value={f.brand_color} onChange={(e) => setF({ ...f, brand_color: e.target.value })} className="h-10 w-16 rounded border border-line2" /></Field></div>
        <Notice className="mt-4">Fungsi ini memanggil Edge Function <code>platform-create-salon</code> dan membutuhkan konfigurasi Supabase (lihat docs/SUPABASE_SETUP.md).</Notice>
        <div className="mt-4 flex gap-2"><Button variant="outline" onClick={() => nav('/platform/salons')}>Batal</Button><Button loading={busy} disabled={!ok} onClick={async () => { const r = await act(() => callFunction('platform-create-salon', { ...f }), { ok: 'Salon dibuat dan undangan dikirim ke owner', invalidate: ['platform'] }); if (r.ok) nav('/platform/salons') }}>Buat salon</Button></div></Card></div>
  )
}
