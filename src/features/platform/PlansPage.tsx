import { useState } from 'react'
import { Plus } from 'lucide-react'
import { run, supabase } from '@/lib/supabase'
import { useRunner } from '@/hooks/useRunner'
import { rupiah } from '@/lib/format'
import { Async, Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Switch } from '@/components/ui'
import { usePlans, type PlanRow } from './data'

const lim = (n: number | null) => n === null ? 'Tanpa batas' : String(n)
export default function PlansPage() {
  const q = usePlans(); const { run: act, busy } = useRunner(); const [edit, setEdit] = useState<PlanRow | 'new' | null>(null)
  const [f, setF] = useState({ code: '', name: '', price: '0', br: '', em: '', cu: '', st: '', rep: true, inv: true, prog: true, active: true })
  const open = (p: PlanRow | 'new') => { setEdit(p); setF(p === 'new' ? { code: '', name: '', price: '0', br: '', em: '', cu: '', st: '', rep: true, inv: true, prog: true, active: true } : { code: p.code, name: p.name, price: String(p.price_idr), br: p.max_branches?.toString() ?? '', em: p.max_employees?.toString() ?? '', cu: p.max_customers?.toString() ?? '', st: p.max_storage_mb?.toString() ?? '', rep: p.feature_reports, inv: p.feature_inventory, prog: p.feature_treatment_programs, active: p.is_active }) }
  const n = (s: string) => s === '' ? null : Number(s)
  return (
    <div><PageHeader title="Paket Langganan" desc="Batas dan fitur setiap paket ditegakkan di database." actions={<Button onClick={() => open('new')}><Plus className="size-4" />Paket baru</Button>} />
      <Async q={q}>{(rows) => <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{rows.map((p) => <Card key={p.id} hover className="cursor-pointer" onClick={() => open(p)}><CardHeader title={p.name} action={p.is_active ? <Badge tone="ok">Aktif</Badge> : <Badge>Nonaktif</Badge>} /><div className="text-xl font-semibold">{rupiah(p.price_idr)}<span className="text-xs font-normal text-muted"> / bulan</span></div><ul className="mt-2 space-y-0.5 text-[13px] text-muted"><li>Cabang: {lim(p.max_branches)}</li><li>Karyawan: {lim(p.max_employees)}</li><li>Pelanggan: {lim(p.max_customers)}</li><li>Penyimpanan: {p.max_storage_mb === null ? 'Tanpa batas' : `${p.max_storage_mb} MB`}</li><li>Laporan: {p.feature_reports ? 'Ya' : 'Tidak'} · Inventaris: {p.feature_inventory ? 'Ya' : 'Tidak'}</li></ul></Card>)}</div>}</Async>
      {edit && <Modal open onClose={() => setEdit(null)} wide title={edit === 'new' ? 'Paket baru' : `Ubah ${edit.name}`} description="Kosongkan batas untuk tanpa batas." footer={<><Button variant="outline" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} disabled={f.name.trim().length < 2 || !/^[a-z0-9_-]+$/.test(f.code)} onClick={async () => {
        const row = { code: f.code, name: f.name.trim(), price_idr: Number(f.price) || 0, max_branches: n(f.br), max_employees: n(f.em), max_customers: n(f.cu), max_storage_mb: n(f.st), feature_reports: f.rep, feature_inventory: f.inv, feature_treatment_programs: f.prog, is_active: f.active }
        const r = await act(() => run(edit === 'new' ? supabase.from('plans').insert(row) : supabase.from('plans').update(row).eq('id', edit.id)), { ok: 'Paket disimpan', invalidate: ['platform'] }); if (r.ok) setEdit(null)
      }}>Simpan</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Kode" required hint="huruf kecil, angka, - atau _"><Input value={f.code} disabled={edit !== 'new'} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field><Field label="Nama" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Harga / bulan (Rp)"><Input type="number" min={0} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field><Field label="Maks. cabang"><Input type="number" min={1} value={f.br} onChange={(e) => setF({ ...f, br: e.target.value })} /></Field><Field label="Maks. karyawan"><Input type="number" min={1} value={f.em} onChange={(e) => setF({ ...f, em: e.target.value })} /></Field><Field label="Maks. pelanggan"><Input type="number" min={1} value={f.cu} onChange={(e) => setF({ ...f, cu: e.target.value })} /></Field><Field label="Penyimpanan (MB)"><Input type="number" min={1} value={f.st} onChange={(e) => setF({ ...f, st: e.target.value })} /></Field></div>
        <div className="mt-3 flex flex-wrap gap-5"><Switch checked={f.rep} onChange={(v) => setF({ ...f, rep: v })} label="Laporan keuangan" /><Switch checked={f.inv} onChange={(v) => setF({ ...f, inv: v })} label="Inventaris" /><Switch checked={f.prog} onChange={(v) => setF({ ...f, prog: v })} label="Program treatment" /><Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Paket aktif" /></div></Modal>}
    </div>
  )
}
