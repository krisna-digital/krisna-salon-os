import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { Async, Badge, Button, DataTable, Field, Input, Modal, PageHeader, Switch } from '@/components/ui'

interface Supplier { id: string; name: string; phone: string | null; email: string | null; address: string | null; is_active: boolean }

export default function SuppliersPage() {
  const { salonId } = useSalon(); const { run: act, busy } = useRunner()
  const q = useQuery({ queryKey: ['suppliers', salonId, 'full'], queryFn: () => run<Supplier[]>(supabase.from('suppliers').select('*').eq('salon_id', salonId).order('name')) })
  const [edit, setEdit] = useState<Supplier | 'new' | null>(null); const [f, setF] = useState({ name: '', phone: '', email: '', address: '', active: true })
  const open = (s: Supplier | 'new') => { setEdit(s); setF(s === 'new' ? { name: '', phone: '', email: '', address: '', active: true } : { name: s.name, phone: s.phone ?? '', email: s.email ?? '', address: s.address ?? '', active: s.is_active }) }
  return (
    <div>
      <PageHeader title="Supplier" desc="Pemasok barang dan bahan" actions={<Button onClick={() => open('new')}><Plus className="size-4" />Supplier baru</Button>} />
      <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} onRow={open} cols={[
        { key: 'n', header: 'Nama', primary: true, cell: (r) => <b>{r.name}</b> }, { key: 'p', header: 'Telepon', cell: (r) => r.phone ?? '—' }, { key: 'e', header: 'Email', hideMobile: true, cell: (r) => r.email ?? '—' }, { key: 's', header: 'Status', cell: (r) => r.is_active ? <Badge tone="ok">Aktif</Badge> : <Badge>Nonaktif</Badge> },
      ]} />}</Async>
      {edit && <Modal open onClose={() => setEdit(null)} title={edit === 'new' ? 'Supplier baru' : 'Ubah supplier'} footer={<><Button variant="outline" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} disabled={f.name.trim().length < 2} onClick={async () => {
        const row = { salon_id: salonId, name: f.name.trim(), phone: f.phone || null, email: f.email || null, address: f.address || null, is_active: f.active }
        const r = await act(() => run(edit === 'new' ? supabase.from('suppliers').insert(row) : supabase.from('suppliers').update(row).eq('id', edit.id)), { ok: 'Supplier disimpan', invalidate: ['suppliers'] }); if (r.ok) setEdit(null)
      }}>Simpan</Button></>}>
        <div className="space-y-3"><Field label="Nama" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Telepon"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field><Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field><Field label="Alamat"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field><Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Aktif" /></div></Modal>}
    </div>
  )
}
