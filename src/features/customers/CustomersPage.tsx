import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Search, BadgeCheck } from 'lucide-react'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDate } from '@/lib/format'
import { Async, Badge, Button, Card, DataTable, Field, Input, Modal, PageHeader, Select, Textarea, type Col } from '@/components/ui'
import type { Customer } from '@/types/db'

type Row = Customer & { customer_tag_assignments: { tag_id: string }[] }
export const customerSchema = z.object({
  full_name: z.string().trim().min(2, 'Nama wajib diisi'), phone: z.string().trim().min(6, 'Nomor HP wajib diisi'),
  email: z.string().email('Email tidak valid').or(z.literal('')), birth_date: z.string(), gender: z.enum(['', 'female', 'male', 'other']), address: z.string(), preferences: z.string(),
})
export type CustomerForm = z.infer<typeof customerSchema>

export function CustomerFormModal({ initial, onClose, onSaved }: { initial?: Customer; onClose: () => void; onSaved?: (id: string) => void }) {
  const { salonId } = useSalon(); const { run: act } = useRunner()
  const f = useForm<CustomerForm>({ resolver: zodResolver(customerSchema), defaultValues: { full_name: initial?.full_name ?? '', phone: initial?.phone ?? '', email: initial?.email ?? '', birth_date: initial?.birth_date ?? '', gender: (initial?.gender as CustomerForm['gender']) ?? '', address: initial?.address ?? '', preferences: initial?.preferences ?? '' } })
  const e = f.formState.errors
  return (
    <Modal open onClose={onClose} wide title={initial ? 'Ubah pelanggan' : 'Pelanggan baru'}
      footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={f.formState.isSubmitting} onClick={f.handleSubmit(async (v) => {
        const body = { ...v, email: v.email || null, birth_date: v.birth_date || null, gender: v.gender || null, address: v.address || null, preferences: v.preferences || null }
        const r = await act(() => initial ? run<null>(supabase.from('customers').update(body).eq('id', initial.id)).then(() => initial.id) : run<{ id: string }>(supabase.from('customers').insert({ ...body, salon_id: salonId }).select('id').single()).then((x) => x.id),
          { ok: 'Pelanggan disimpan', invalidate: ['customers', 'customer'] })
        if (r.ok) { onSaved?.(r.data); onClose() }
      })}>Simpan</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama lengkap" error={e.full_name?.message} required className="sm:col-span-2"><Input {...f.register('full_name')} /></Field>
        <Field label="Nomor HP / WhatsApp" error={e.phone?.message} required><Input type="tel" inputMode="tel" {...f.register('phone')} /></Field>
        <Field label="Email" error={e.email?.message}><Input type="email" {...f.register('email')} /></Field>
        <Field label="Tanggal lahir"><Input type="date" {...f.register('birth_date')} /></Field>
        <Field label="Jenis kelamin"><Select {...f.register('gender')}><option value="">—</option><option value="female">Perempuan</option><option value="male">Laki-laki</option><option value="other">Lainnya</option></Select></Field>
        <Field label="Alamat" className="sm:col-span-2"><Input {...f.register('address')} /></Field>
        <Field label="Preferensi pelanggan" className="sm:col-span-2" hint="Mis. tekanan pijat, aroma, alergi ringan"><Textarea {...f.register('preferences')} /></Field>
      </div>
    </Modal>
  )
}

export default function CustomersPage() {
  const { salonId, isFrontdesk, tz } = useSalon(); const nav = useNavigate()
  const [term, setTerm] = useState(''); const [tag, setTag] = useState(''); const [add, setAdd] = useState(false)
  const tags = useQuery({ queryKey: ['customer-tags', salonId], queryFn: () => run<{ id: string; name: string }[]>(supabase.from('customer_tags').select('id, name').eq('salon_id', salonId).order('name')) })
  const q = useQuery({
    queryKey: ['customers', salonId, 'list', term], placeholderData: (p) => p,
    queryFn: () => {
      let b = supabase.from('customers').select('*, customer_tag_assignments(tag_id)').eq('salon_id', salonId).order('created_at', { ascending: false }).limit(300)
      const t = term.trim().replace(/[%,()]/g, ''); if (t) b = b.or(`full_name.ilike.%${t}%,phone.ilike.%${t}%,email.ilike.%${t}%`)
      return run<Row[]>(b)
    },
  })
  const cols: Col<Row>[] = [
    { key: 'n', header: 'Nama', primary: true, cell: (c) => <div className="flex items-center gap-2"><span className="font-medium">{c.full_name}</span>{c.user_id && <Badge tone="brand">Akun</Badge>}</div> },
    { key: 'p', header: 'Kontak', cell: (c) => <div className="text-[13px]">{c.phone}{c.phone_verified_at && <BadgeCheck className="ml-1 inline size-3.5 text-ok" aria-label="Terverifikasi" />}<div className="text-xs text-muted">{c.email}</div></div> },
    { key: 't', header: 'Tag', hideMobile: true, cell: (c) => <div className="flex flex-wrap gap-1">{c.customer_tag_assignments.map((a) => <Badge key={a.tag_id}>{tags.data?.find((t) => t.id === a.tag_id)?.name}</Badge>)}</div> },
    { key: 'd', header: 'Terdaftar', hideMobile: true, cell: (c) => fmtDate(c.created_at, tz) },
  ]
  return (
    <div>
      <PageHeader title="Pelanggan" desc="Data pelanggan, riwayat treatment, dan transaksi" actions={isFrontdesk ? <Button onClick={() => setAdd(true)}><Plus className="size-4" />Pelanggan baru</Button> : undefined} />
      <div className="mb-3 flex flex-col gap-2 sm:flex-row"><div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" /><Input className="pl-9" type="search" placeholder="Cari nama, nomor HP, atau email…" value={term} onChange={(e) => setTerm(e.target.value)} /></div>
        {(tags.data?.length ?? 0) > 0 && <Select className="sm:w-48" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter tag"><option value="">Semua tag</option>{tags.data!.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>}</div>
      <Card><Async q={q}>{(rows) => <DataTable cols={cols} rows={tag ? rows.filter((r) => r.customer_tag_assignments.some((a) => a.tag_id === tag)) : rows} rowKey={(c) => c.id} onRow={(c) => nav(`/app/customers/${c.id}`)} />}</Async></Card>
      {add && <CustomerFormModal onClose={() => setAdd(false)} onSaved={(id) => nav(`/app/customers/${id}`)} />}
    </div>
  )
}
