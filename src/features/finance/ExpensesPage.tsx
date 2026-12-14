import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { addDays, fmtDate, rupiah, todayKey } from '@/lib/format'
import { Async, Badge, Button, DataTable, Field, Input, Modal, PageHeader, Select, Stat } from '@/components/ui'
import { useDateRange } from '@/features/shared/range'

interface Exp { id: string; description: string; amount: number; spent_on: string; category_id: string | null; branch_id: string | null; source_type: string | null }

export default function ExpensesPage() {
  const { salonId, branchId, defaultBranchId, branches } = useSalon(); const { run: act, busy } = useRunner(); const { from, to, controls } = useDateRange(30)
  const cats = useQuery({ queryKey: ['expense_categories', salonId], queryFn: () => run<{ id: string; name: string }[]>(supabase.from('expense_categories').select('id, name').eq('salon_id', salonId).order('name')) })
  const q = useQuery({ queryKey: ['expenses', salonId, branchId, from, to], queryFn: () => { let b = supabase.from('expenses').select('*').eq('salon_id', salonId).gte('spent_on', from).lte('spent_on', to).order('spent_on', { ascending: false }).limit(500); if (branchId !== 'all') b = b.eq('branch_id', branchId); return run<Exp[]>(b) } })
  const [open, setOpen] = useState(false); const [f, setF] = useState({ description: '', amount: '', date: todayKey('Asia/Makassar'), category: '', branch: '' })
  const total = (q.data ?? []).reduce((s, e) => s + Number(e.amount), 0)
  return (
    <div>
      <PageHeader title="Pengeluaran" desc="Biaya operasional salon" actions={<Button onClick={() => { setF({ description: '', amount: '', date: addDays(todayKey('Asia/Makassar'), 0), category: '', branch: branchId === 'all' ? defaultBranchId : branchId }); setOpen(true) }}><Plus className="size-4" />Catat pengeluaran</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-3">{controls}<Stat label="Total periode" value={rupiah(total)} /></div>
      <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[
        { key: 'd', header: 'Tanggal', primary: true, cell: (r) => fmtDate(`${r.spent_on}T00:00:00Z`, 'UTC') }, { key: 'x', header: 'Keterangan', cell: (r) => <>{r.description}{r.source_type && <Badge className="ml-2">otomatis</Badge>}</> },
        { key: 'c', header: 'Kategori', hideMobile: true, cell: (r) => cats.data?.find((c) => c.id === r.category_id)?.name ?? '—' }, { key: 'a', header: 'Jumlah', cell: (r) => <b className="tabular-nums">{rupiah(r.amount)}</b> },
        { key: 'r', header: '', cell: (r) => !r.source_type ? <Button size="sm" variant="ghost" aria-label="Hapus" onClick={() => void act(() => run(supabase.from('expenses').delete().eq('id', r.id)), { ok: 'Pengeluaran dihapus', invalidate: ['expenses', 'dashboard'] })}><Trash2 className="size-4 text-danger" /></Button> : null },
      ]} />}</Async>
      {open && <Modal open onClose={() => setOpen(false)} title="Catat pengeluaran" footer={<><Button variant="outline" onClick={() => setOpen(false)}>Batal</Button><Button loading={busy} disabled={f.description.trim().length < 2 || !(Number(f.amount) > 0)} onClick={async () => {
        const r = await act(() => run(supabase.from('expenses').insert({ salon_id: salonId, branch_id: f.branch || null, category_id: f.category || null, description: f.description.trim(), amount: Number(f.amount), spent_on: f.date })), { ok: 'Pengeluaran dicatat', invalidate: ['expenses', 'dashboard'] }); if (r.ok) setOpen(false)
      }}>Simpan</Button></>}>
        <div className="space-y-3"><Field label="Keterangan" required><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Jumlah (Rp)" required><Input type="number" min={1} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field><Field label="Tanggal"><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field></div>
          <Field label="Kategori"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">—</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          {branches.length > 1 && <Field label="Cabang"><Select value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })}><option value="">Umum (semua cabang)</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}</div></Modal>}
    </div>
  )
}
