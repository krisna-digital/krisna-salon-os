import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { durationLabel, rupiah } from '@/lib/format'
import { publicUrl } from '@/lib/storage'
import { Async, Avatar, Badge, Button, Card, CardHeader, Check, DataTable, Field, ImageUpload, Input, Modal, PageHeader, Select, Switch, Tabs, Textarea, ConfirmModal } from '@/components/ui'
import { useCategories, useEmployees, useServices, useSkills } from '@/features/shared/queries'
import type { Service } from '@/types/db'

const schema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120),
  description: z.string().max(1000).optional(),
  category_id: z.string().optional(),
  price: z.coerce.number().min(0, 'Harga tidak valid').max(1e10),
  duration_min: z.coerce.number().int().min(5, 'Minimal 5 menit').max(720),
  commission_type: z.enum(['none', 'percent', 'fixed']),
  commission_value: z.coerce.number().min(0).max(1e10),
})
type FormIn = z.input<typeof schema>; type FormOut = z.output<typeof schema>

/** Services referenced by bookings, treatment plans or scheduled/completed treatment sessions cannot be hard-deleted. */
async function usedServiceIds(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const rows = await Promise.all([
    run<{ service_id: string }[]>(supabase.from('appointment_items').select('service_id').in('service_id', ids)),
    run<{ service_id: string }[]>(supabase.from('treatment_plan_items').select('service_id').in('service_id', ids)),
    run<{ service_id: string }[]>(supabase.from('treatment_sessions').select('service_id').in('service_id', ids)),
  ])
  return new Set(rows.flat().map((r) => r.service_id))
}

function ServiceModal({ svc, onClose }: { svc?: Service; onClose: () => void }) {
  const { salonId, isManager } = useSalon(); const { run: act, busy } = useRunner()
  const cats = useCategories(); const emps = useEmployees(true); const skills = useSkills()
  const rules = useQuery({ queryKey: ['commission_rules', salonId], queryFn: () => run<{ id: string; service_id: string | null; employee_id: string | null; type: 'percent' | 'fixed'; value: number }[]>(supabase.from('commission_rules').select('*').eq('salon_id', salonId)) })
  const mats = useQuery({ queryKey: ['service_materials', svc?.id], enabled: Boolean(svc), queryFn: () => run<{ id: string; product_id: string; quantity: number }[]>(supabase.from('service_materials').select('*').eq('service_id', svc!.id)) })
  const prods = useQuery({ queryKey: ['products', salonId, 'material'], queryFn: () => run<{ id: string; name: string; unit: string }[]>(supabase.from('products').select('id, name, unit').eq('salon_id', salonId).eq('kind', 'treatment_material').eq('is_active', true).order('name')) })
  const rule = rules.data?.find((r) => r.service_id === svc?.id && !r.employee_id)
  const [photo, setPhoto] = useState<string | null>(svc?.photo_path ?? null)
  const [who, setWho] = useState<string[] | null>(null); const [m, setM] = useState<Record<string, string> | null>(null)
  const f = useForm<FormIn, unknown, FormOut>({ resolver: zodResolver(schema), defaultValues: { name: svc?.name ?? '', description: svc?.description ?? '', category_id: svc?.category_id ?? '', price: svc?.price ?? 0, duration_min: svc?.duration_min ?? 60, commission_type: rule?.type ?? 'none', commission_value: rule?.value ?? 0 } })
  const curWho = who ?? (svc ? skills.data?.bySvc[svc.id] ?? [] : [])
  const curM = m ?? Object.fromEntries((mats.data ?? []).map((x) => [x.product_id, String(x.quantity)]))
  const save = f.handleSubmit(async (v) => {
    const r = await act(async () => {
      const row = { salon_id: salonId, name: v.name, description: v.description || null, category_id: v.category_id || null, price: v.price, duration_min: v.duration_min, photo_path: photo }
      const { id } = svc ? (await run(supabase.from('services').update(row).eq('id', svc.id).select('id').single()) as { id: string }) : (await run(supabase.from('services').insert(row).select('id').single()) as { id: string })
      await run(supabase.from('employee_services').delete().eq('service_id', id))
      if (curWho.length) await run(supabase.from('employee_services').insert(curWho.map((e) => ({ salon_id: salonId, service_id: id, employee_id: e }))))
      if (isManager) {
        await run(supabase.from('commission_rules').delete().eq('service_id', id).is('employee_id', null))
        if (v.commission_type !== 'none') await run(supabase.from('commission_rules').insert({ salon_id: salonId, service_id: id, type: v.commission_type, value: v.commission_value }))
        await run(supabase.from('service_materials').delete().eq('service_id', id))
        const rows = Object.entries(curM).filter(([, q]) => Number(q) > 0).map(([product_id, q]) => ({ salon_id: salonId, service_id: id, product_id, quantity: Number(q) }))
        if (rows.length) await run(supabase.from('service_materials').insert(rows))
      }
    }, { ok: 'Layanan disimpan', invalidate: ['services', 'skills', 'commission_rules', 'service_materials'] })
    if (r.ok) onClose()
  })
  return (
    <Modal open onClose={onClose} wide title={svc ? 'Ubah layanan' : 'Layanan baru'} footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} onClick={() => void save()}>Simpan</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); void save() }} className="space-y-4">
        <ImageUpload salonId={salonId} folder="services" value={photo} onChange={setPhoto} label="Foto layanan" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama layanan" required error={f.formState.errors.name?.message} className="sm:col-span-2"><Input {...f.register('name')} /></Field>
          <Field label="Kategori"><Select {...f.register('category_id')}><option value="">Tanpa kategori</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Harga (Rp)" required error={f.formState.errors.price?.message}><Input type="number" inputMode="numeric" min={0} {...f.register('price')} /></Field>
          <Field label="Durasi standar (menit)" required error={f.formState.errors.duration_min?.message} hint="Durasi final ditetapkan staf saat konfirmasi booking"><Input type="number" min={5} step={5} {...f.register('duration_min')} /></Field>
          <Field label="Deskripsi" className="sm:col-span-2"><Textarea {...f.register('description')} /></Field>
        </div>
        {isManager && <div className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2">
          <Field label="Komisi default layanan"><Select {...f.register('commission_type')}><option value="none">Tidak ada</option><option value="percent">Persentase (%)</option><option value="fixed">Nominal tetap (Rp)</option></Select></Field>
          <Field label="Nilai komisi"><Input type="number" min={0} step="any" {...f.register('commission_value')} /></Field>
          <p className="text-xs text-muted sm:col-span-2">Aturan komisi per karyawan dapat diatur di menu Komisi dan akan didahulukan. Nilai komisi disimpan sebagai snapshot saat transaksi.</p>
        </div>}
        <div><div className="mb-1.5 text-[13px] font-medium">Therapist yang bisa melakukan layanan ini</div>
          <div className="grid gap-1.5 sm:grid-cols-2">{emps.data?.map((e) => <Check key={e.id} label={e.full_name} checked={curWho.includes(e.id)} onChange={(ev) => setWho(ev.target.checked ? [...curWho, e.id] : curWho.filter((x) => x !== e.id))} />)}</div></div>
        {isManager && <div><div className="mb-1.5 text-[13px] font-medium">Bahan treatment (dikurangi dari stok saat layanan selesai)</div>
          {!prods.data?.length ? <p className="text-xs text-muted">Belum ada produk bertipe bahan treatment di Inventaris.</p> :
            <div className="grid gap-2 sm:grid-cols-2">{prods.data.map((p) => <div key={p.id} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm">{p.name}</span><Input className="w-24" type="number" min={0} step="any" placeholder="0" value={curM[p.id] ?? ''} onChange={(e) => setM({ ...curM, [p.id]: e.target.value })} /><span className="w-10 text-xs text-muted">{p.unit}</span></div>)}</div>}</div>}
      </form>
    </Modal>
  )
}

export default function ServicesPage() {
  const { salonId, isManager } = useSalon(); const { run: act, busy } = useRunner()
  const q = useServices(); const cats = useCategories(); const [edit, setEdit] = useState<Service | 'new' | null>(null); const [tab, setTab] = useState<'svc' | 'cat'>('svc')
  const [cat, setCat] = useState(''); const [del, setDel] = useState<{ id: string; name: string; count: number } | null>(null); const [delSvc, setDelSvc] = useState<Service | null>(null)
  const svcInCat = (categoryId: string) => q.data?.filter((s) => s.category_id === categoryId) ?? []
  return (
    <div>
      <PageHeader title="Layanan" desc="Katalog layanan, harga, durasi, therapist dan bahan" actions={isManager ? <Button onClick={() => setEdit('new')}><Plus className="size-4" />Layanan baru</Button> : undefined} />
      <Tabs value={tab} onChange={setTab} items={[{ id: 'svc', label: 'Layanan', count: q.data?.length }, { id: 'cat', label: 'Kategori', count: cats.data?.length }]} />
      {tab === 'svc' ? (
        <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} onRow={isManager ? setEdit : undefined} cols={[
          { key: 'n', header: 'Layanan', primary: true, cell: (r) => <div className="flex items-center gap-2.5"><Avatar name={r.name} src={publicUrl(r.photo_path)} /><div className="min-w-0"><div className="truncate font-medium">{r.name}</div><div className="truncate text-xs text-muted">{cats.data?.find((c) => c.id === r.category_id)?.name ?? 'Tanpa kategori'}</div></div></div> },
          { key: 'd', header: 'Durasi', cell: (r) => durationLabel(r.duration_min) }, { key: 'p', header: 'Harga', cell: (r) => <b className="tabular-nums">{rupiah(r.price)}</b> },
          { key: 's', header: 'Status', cell: (r) => r.is_active ? <Badge tone="ok">Aktif</Badge> : <Badge>Nonaktif</Badge> },
          ...(isManager ? [{ key: 'a', header: '', cell: (r: Service) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}><Switch checked={r.is_active} onChange={(v) => void act(() => run(supabase.from('services').update({ is_active: v }).eq('id', r.id)), { invalidate: ['services'] })} label="Aktif" /><Button size="sm" variant="ghost" aria-label="Ubah" onClick={() => setEdit(r)}><Pencil className="size-4" /></Button><Button size="sm" variant="ghost" aria-label="Hapus layanan" onClick={() => setDelSvc(r)}><Trash2 className="size-4 text-danger" /></Button></div> }] : []),
        ]} />}</Async>
      ) : (
        <Card><CardHeader title="Kategori layanan" />
          {isManager && <form className="mb-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!cat.trim()) return; const r = await act(() => run(supabase.from('service_categories').insert({ salon_id: salonId, name: cat.trim() })), { ok: 'Kategori ditambahkan', invalidate: ['categories'] }); if (r.ok) setCat('') }}><Input value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Nama kategori baru" maxLength={60} /><Button type="submit" loading={busy}>Tambah</Button></form>}
          <ul className="divide-y divide-line">{cats.data?.map((c) => <li key={c.id} className="flex items-center justify-between py-2 text-sm"><span>{c.name} <span className="text-xs text-muted">· {svcInCat(c.id).length} layanan</span></span>{isManager && <Button size="sm" variant="ghost" aria-label="Hapus kategori" onClick={() => setDel({ id: c.id, name: c.name, count: svcInCat(c.id).length })}><Trash2 className="size-4 text-danger" /></Button>}</li>)}</ul>
        </Card>
      )}
      {edit && <ServiceModal svc={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
      <ConfirmModal open={Boolean(delSvc)} onClose={() => setDelSvc(null)} danger busy={busy} title={`Hapus layanan "${delSvc?.name}"?`} text="Layanan akan dihapus permanen beserta relasi therapist, komisi, dan bahan treatmentnya. Tindakan ini tidak dapat dibatalkan." confirmLabel="Hapus layanan" onConfirm={async () => {
        if (!delSvc) return
        const r = await act(async () => {
          const used = await usedServiceIds([delSvc.id])
          if (used.has(delSvc.id)) throw new Error(`Layanan "${delSvc.name}" sudah pernah dipakai pada booking, program treatment, atau sesi sehingga tidak bisa dihapus. Nonaktifkan layanan ini lewat tombol status Aktif.`)
          await run(supabase.from('services').delete().eq('id', delSvc.id))
        }, { ok: 'Layanan dihapus', invalidate: ['services', 'skills', 'commission_rules', 'service_materials'] })
        if (r.ok) setDelSvc(null)
      }} />
      <ConfirmModal open={Boolean(del)} onClose={() => setDel(null)} danger busy={busy} title={`Hapus kategori "${del?.name}"?`} text={del && del.count > 0 ? `Kategori beserta ${del.count} layanan di dalamnya akan dihapus permanen. Layanan yang sudah pernah dipakai booking, program treatment, atau sesi tidak dapat dihapus — nonaktifkan layanan tersebut terlebih dahulu.` : 'Kategori akan dihapus permanen.'} confirmLabel="Hapus kategori" onConfirm={async () => {
        if (!del) return
        const r = await act(async () => {
          const svcs = svcInCat(del.id)
          const used = await usedServiceIds(svcs.map((s) => s.id))
          if (used.size) {
            const names = svcs.filter((s) => used.has(s.id)).map((s) => s.name).join(', ')
            throw new Error(`Kategori tidak dapat dihapus karena layanan berikut sudah pernah dipakai: ${names}. Nonaktifkan layanan tersebut terlebih dahulu.`)
          }
          await run(supabase.from('service_categories').delete().eq('id', del.id))
        }, { ok: del.count > 0 ? 'Kategori dan layanannya dihapus' : 'Kategori dihapus', invalidate: ['categories', 'services', 'skills', 'commission_rules', 'service_materials'] })
        if (r.ok) setDel(null)
      }} />
    </div>
  )
}
