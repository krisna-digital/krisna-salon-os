import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine, ArrowUpFromLine, ClipboardEdit, Plus, Trash2 } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { fmtDateTime, num, rupiah } from '@/lib/format'
import { publicUrl } from '@/lib/storage'
import { Async, Avatar, Badge, Button, DataTable, Field, ImageUpload, Input, Modal, PageHeader, Select, Switch, Tabs } from '@/components/ui'
import type { Product } from '@/types/db'

interface Supplier { id: string; name: string }
const MOVE: Record<string, string> = { purchase_in: 'Barang masuk', sale_out: 'Penjualan', treatment_use: 'Pemakaian treatment', adjustment: 'Penyesuaian', return_in: 'Retur masuk', return_out: 'Barang keluar' }

function ProductModal({ p, suppliers, onClose }: { p?: Product; suppliers: Supplier[]; onClose: () => void }) {
  const { salonId } = useSalon(); const { run: act, busy } = useRunner()
  const [f, setF] = useState({ name: p?.name ?? '', sku: p?.sku ?? '', kind: p?.kind ?? 'retail', category: p?.category ?? '', unit: p?.unit ?? 'pcs', cost: String(p?.cost_price ?? 0), sell: String(p?.sell_price ?? 0), min: String(p?.min_stock ?? 0), supplier: p?.supplier_id ?? '', active: p?.is_active ?? true, photo: p?.photo_path ?? null })
  return (
    <Modal open onClose={onClose} wide title={p ? 'Ubah produk' : 'Produk baru'} footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={f.name.trim().length < 2} onClick={async () => {
      const row = { salon_id: salonId, name: f.name.trim(), sku: f.sku || null, kind: f.kind, category: f.category || null, unit: f.unit || 'pcs', cost_price: Number(f.cost) || 0, sell_price: f.kind === 'retail' ? Number(f.sell) || 0 : 0, min_stock: Number(f.min) || 0, supplier_id: f.supplier || null, is_active: f.active, photo_path: f.photo }
      const r = await act(() => run(p ? supabase.from('products').update(row).eq('id', p.id) : supabase.from('products').insert(row)), { ok: 'Produk disimpan', invalidate: ['products', 'inventory'] }); if (r.ok) onClose()
    }}>Simpan</Button></>}>
      <div className="space-y-3"><ImageUpload salonId={salonId} folder="products" value={f.photo} onChange={(x) => setF({ ...f, photo: x })} label="Foto produk" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama" required className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Jenis"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Product['kind'] })}><option value="retail">Barang jual (retail)</option><option value="treatment_material">Bahan treatment</option></Select></Field>
          <Field label="SKU"><Input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></Field>
          <Field label="Kategori"><Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></Field><Field label="Satuan"><Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
          <Field label="Harga beli (Rp)"><Input type="number" min={0} value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></Field>
          {f.kind === 'retail' && <Field label="Harga jual (Rp)"><Input type="number" min={0} value={f.sell} onChange={(e) => setF({ ...f, sell: e.target.value })} /></Field>}
          <Field label="Stok minimum"><Input type="number" min={0} step="any" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
          <Field label="Supplier"><Select value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })}><option value="">—</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        </div><Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label="Aktif" /></div>
    </Modal>
  )
}

function StockModal({ p, mode, branch, onClose }: { p: Product; mode: 'in' | 'out' | 'adjust'; branch: string; onClose: () => void }) {
  const { salonId } = useSalon(); const { run: act, busy } = useRunner(); const [qty, setQty] = useState(''); const [cost, setCost] = useState(String(p.cost_price || '')); const [note, setNote] = useState('')
  const title = { in: 'Barang masuk', out: 'Barang keluar', adjust: 'Penyesuaian stok (stok opname)' }[mode]
  return (
    <Modal open onClose={onClose} title={`${title}: ${p.name}`} footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={qty === '' || Number(qty) < 0 || (mode !== 'adjust' && Number(qty) <= 0) || (mode === 'adjust' && note.trim().length < 3)} onClick={async () => {
      const r = await act(() => mode === 'in' ? rpc('stock_receive', { p_salon: salonId, p_branch: branch, p_product: p.id, p_qty: Number(qty), p_unit_cost: cost === '' ? null : Number(cost), p_note: note || null })
        : mode === 'out' ? rpc('stock_issue', { p_salon: salonId, p_branch: branch, p_product: p.id, p_qty: Number(qty), p_note: note || null })
        : rpc('stock_adjust', { p_salon: salonId, p_branch: branch, p_product: p.id, p_new_quantity: Number(qty), p_note: note }), { ok: 'Stok diperbarui', invalidate: ['inventory', 'products', 'dashboard'] })
      if (r.ok) onClose()
    }}>Simpan</Button></>}>
      <div className="space-y-3"><Field label={mode === 'adjust' ? `Jumlah stok sebenarnya (${p.unit})` : `Jumlah (${p.unit})`}><Input type="number" min={0} step="any" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></Field>
        {mode === 'in' && <Field label="Harga beli per satuan (Rp)"><Input type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} /></Field>}
        <Field label={mode === 'adjust' ? 'Alasan penyesuaian' : 'Catatan'} required={mode === 'adjust'}><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
    </Modal>
  )
}

function PurchaseOrders({ branch, suppliers }: { branch: string; suppliers: Supplier[] }) {
  const { salonId, tz } = useSalon(); const { run: act, busy } = useRunner()
  const prods = useQuery({ queryKey: ['products', salonId, 'all'], queryFn: () => run<Product[]>(supabase.from('products').select('*').eq('salon_id', salonId).eq('is_active', true).order('name')) })
  const pos = useQuery({ queryKey: ['po', salonId], queryFn: () => run<{ id: string; po_number: string; status: string; total: number; ordered_on: string; supplier_id: string | null }[]>(supabase.from('purchase_orders').select('*').eq('salon_id', salonId).order('created_at', { ascending: false }).limit(100)) })
  const [open, setOpen] = useState(false); const [sup, setSup] = useState(''); const [rows, setRows] = useState<{ product: string; qty: string; cost: string }[]>([{ product: '', qty: '1', cost: '' }])
  const valid = rows.every((r) => r.product && Number(r.qty) > 0 && r.cost !== '')
  return (
    <div>
      <div className="mb-3 flex justify-end"><Button onClick={() => setOpen(true)}><Plus className="size-4" />Purchase order</Button></div>
      <Async q={pos} empty={(r) => !r.length}>{(list) => <DataTable rows={list} rowKey={(r) => r.id} cols={[
        { key: 'n', header: 'No. PO', primary: true, cell: (r) => <b>{r.po_number}</b> }, { key: 's', header: 'Supplier', cell: (r) => suppliers.find((s) => s.id === r.supplier_id)?.name ?? '—' }, { key: 't', header: 'Total', cell: (r) => rupiah(r.total) },
        { key: 'st', header: 'Status', cell: (r) => <Badge tone={r.status === 'received' ? 'ok' : 'warn'}>{{ draft: 'Draft', ordered: 'Dipesan', received: 'Diterima', cancelled: 'Batal' }[r.status]}</Badge> },
        { key: 'a', header: '', cell: (r) => r.status !== 'received' && r.status !== 'cancelled' ? <Button size="sm" loading={busy} onClick={() => void act(() => rpc('receive_purchase_order', { p_po: r.id, p_paid: true }), { ok: 'PO diterima, stok bertambah', invalidate: ['po', 'inventory', 'expenses'] })}>Terima barang</Button> : null },
      ]} />}</Async>
      {open && <Modal open onClose={() => setOpen(false)} wide title="Purchase order baru" description="Saat barang diterima, stok bertambah dan pembelian dicatat sebagai pengeluaran." footer={<><Button variant="outline" onClick={() => setOpen(false)}>Batal</Button><Button loading={busy} disabled={!valid} onClick={async () => {
        const r = await act(async () => {
          const n = `PO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
          const total = rows.reduce((s, x) => s + Number(x.qty) * Number(x.cost), 0)
          const po = await run<{ id: string }>(supabase.from('purchase_orders').insert({ salon_id: salonId, branch_id: branch, supplier_id: sup || null, po_number: n, status: 'ordered', total }).select('id').single())
          await run(supabase.from('purchase_order_items').insert(rows.map((x) => ({ salon_id: salonId, purchase_order_id: po.id, product_id: x.product, quantity: Number(x.qty), unit_cost: Number(x.cost) }))))
        }, { ok: 'PO dibuat', invalidate: ['po'] }); if (r.ok) { setOpen(false); setRows([{ product: '', qty: '1', cost: '' }]) }
      }}>Buat PO</Button></>}>
        <div className="space-y-3"><Field label="Supplier"><Select value={sup} onChange={(e) => setSup(e.target.value)}><option value="">—</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          {rows.map((r, i) => <div key={i} className="flex flex-wrap gap-2"><Select className="min-w-40 flex-1" aria-label="Produk" value={r.product} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, product: e.target.value, cost: x.cost || String(prods.data?.find((p) => p.id === e.target.value)?.cost_price ?? '') } : x))}><option value="">Pilih produk</option>{prods.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select><Input className="w-24" type="number" min={0} step="any" aria-label="Jumlah" value={r.qty} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, qty: e.target.value } : x))} /><Input className="w-32" type="number" min={0} aria-label="Harga satuan" value={r.cost} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, cost: e.target.value } : x))} />{rows.length > 1 && <Button size="sm" variant="ghost" aria-label="Hapus baris" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>}</div>)}
          <Button size="sm" variant="outline" onClick={() => setRows([...rows, { product: '', qty: '1', cost: '' }])}><Plus className="size-4" />Tambah baris</Button></div></Modal>}
      <span className="sr-only">{tz}</span>
    </div>
  )
}

export default function InventoryPage() {
  const { salonId, branchId, defaultBranchId, branches, tz } = useSalon(); const branch = branchId === 'all' ? defaultBranchId : branchId
  const [tab, setTab] = useState<'stock' | 'moves' | 'po'>('stock'); const [edit, setEdit] = useState<Product | 'new' | null>(null); const [stock, setStock] = useState<{ p: Product; mode: 'in' | 'out' | 'adjust' } | null>(null)
  const prods = useQuery({ queryKey: ['products', salonId], queryFn: () => run<Product[]>(supabase.from('products').select('*').eq('salon_id', salonId).order('name')) })
  const bal = useQuery({ queryKey: ['inventory', salonId, branch, 'bal'], queryFn: () => run<{ product_id: string; quantity: number }[]>(supabase.from('inventory_balances').select('product_id, quantity').eq('branch_id', branch)) })
  const moves = useQuery({ queryKey: ['inventory', salonId, branch, 'moves'], enabled: tab === 'moves', queryFn: () => run<{ id: string; product_id: string; movement_type: string; quantity: number; note: string | null; created_at: string }[]>(supabase.from('inventory_movements').select('*').eq('branch_id', branch).order('created_at', { ascending: false }).limit(200)) })
  const sup = useQuery({ queryKey: ['suppliers', salonId], queryFn: () => run<Supplier[]>(supabase.from('suppliers').select('id, name').eq('salon_id', salonId).order('name')) })
  const qty = (id: string) => Number(bal.data?.find((b) => b.product_id === id)?.quantity ?? 0)
  return (
    <div>
      <PageHeader title="Inventaris" desc={`Stok per cabang: ${branches.find((b) => b.id === branch)?.name ?? ''}`} actions={<Button onClick={() => setEdit('new')}><Plus className="size-4" />Produk baru</Button>} />
      <Tabs value={tab} onChange={setTab} items={[{ id: 'stock', label: 'Stok' }, { id: 'moves', label: 'Riwayat mutasi' }, { id: 'po', label: 'Purchase order' }]} />
      {tab === 'stock' && <Async q={prods} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[
        { key: 'n', header: 'Produk', primary: true, cell: (r) => <div className="flex items-center gap-2.5"><Avatar name={r.name} src={publicUrl(r.photo_path)} /><div className="min-w-0"><div className="truncate font-medium">{r.name}</div><div className="text-xs text-muted">{r.kind === 'retail' ? 'Retail' : 'Bahan treatment'}{r.sku ? ` · ${r.sku}` : ''}</div></div></div> },
        { key: 'q', header: 'Stok', cell: (r) => { const q = qty(r.id); return <span className={`tabular-nums ${q <= r.min_stock ? 'font-semibold text-danger' : ''}`}>{num(q, 3)} {r.unit}{q <= r.min_stock && <Badge tone="danger" className="ml-2">Menipis</Badge>}</span> } },
        { key: 'p', header: 'Harga jual', hideMobile: true, cell: (r) => r.kind === 'retail' ? rupiah(r.sell_price) : '—' },
        { key: 'a', header: '', cell: (r) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}><Button size="sm" variant="outline" aria-label="Barang masuk" onClick={() => setStock({ p: r, mode: 'in' })}><ArrowDownToLine className="size-4" /></Button><Button size="sm" variant="outline" aria-label="Barang keluar" onClick={() => setStock({ p: r, mode: 'out' })}><ArrowUpFromLine className="size-4" /></Button><Button size="sm" variant="outline" aria-label="Penyesuaian" onClick={() => setStock({ p: r, mode: 'adjust' })}><ClipboardEdit className="size-4" /></Button></div> },
      ]} onRow={setEdit} />}</Async>}
      {tab === 'moves' && <Async q={moves} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} cols={[
        { key: 'd', header: 'Waktu', primary: true, cell: (r) => fmtDateTime(r.created_at, tz) }, { key: 'p', header: 'Produk', cell: (r) => prods.data?.find((p) => p.id === r.product_id)?.name ?? '—' }, { key: 't', header: 'Jenis', cell: (r) => MOVE[r.movement_type] },
        { key: 'q', header: 'Jumlah', cell: (r) => <b className={`tabular-nums ${r.quantity < 0 ? 'text-danger' : 'text-ok'}`}>{r.quantity > 0 ? '+' : ''}{num(r.quantity, 3)}</b> }, { key: 'n', header: 'Catatan', hideMobile: true, cell: (r) => r.note ?? '' },
      ]} />}</Async>}
      {tab === 'po' && <PurchaseOrders branch={branch} suppliers={sup.data ?? []} />}
      {edit && <ProductModal p={edit === 'new' ? undefined : edit} suppliers={sup.data ?? []} onClose={() => setEdit(null)} />}
      {stock && <StockModal p={stock.p} mode={stock.mode} branch={branch} onClose={() => setStock(null)} />}
    </div>
  )
}
