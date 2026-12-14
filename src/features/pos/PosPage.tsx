import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Banknote, Minus, Plus, Search, Trash2, Wallet } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { rupiah } from '@/lib/format'
import { Badge, Button, Card, CardHeader, Check, Field, Input, Modal, Notice, PageHeader, Select, Tabs } from '@/components/ui'
import { CustomerPicker } from '@/features/shared/parts'
import { useEmployees, useServices } from '@/features/shared/queries'
import { ReceiptModal, METHOD } from './Receipt'
import type { Appointment, Product } from '@/types/db'

interface Line { key: string; type: 'service' | 'product'; id: string; name: string; price: number; qty: number; discount: number; employee: string; apptItem?: string }
interface Pay { method: string; amount: string; reference: string }
interface CashSession { id: string; opened_at: string; opening_amount: number }
let seq = 0

function CashModal({ branchId, session, onClose }: { branchId: string; session: CashSession | null; onClose: () => void }) {
  const { salonId, can, isManager } = useSalon(); const { run: act, busy } = useRunner(); const [amt, setAmt] = useState(''); const [notes, setNotes] = useState(''); const [res, setRes] = useState<{ expected: number; difference: number } | null>(null)
  const allowed = isManager || can('manage_cash')
  return (
    <Modal open onClose={onClose} title={session ? 'Tutup sesi kasir' : 'Buka sesi kasir'} description={session ? 'Hitung uang tunai di laci dan masukkan jumlahnya.' : 'Masukkan modal awal (uang tunai di laci).'}
      footer={res ? <Button onClick={onClose}>Selesai</Button> : <><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={amt === '' || !allowed} onClick={async () => {
        const r = await act(() => session ? rpc<{ expected: number; difference: number }>('close_cash_session', { p_session: session.id, p_closing: Number(amt), p_notes: notes || null }) : rpc('open_cash_session', { p_salon: salonId, p_branch: branchId, p_opening: Number(amt) }), { ok: session ? 'Sesi kasir ditutup' : 'Sesi kasir dibuka', invalidate: ['cash-session'] })
        if (r.ok) { if (session) setRes(r.data as { expected: number; difference: number }); else onClose() }
      }}>{session ? 'Tutup sesi' : 'Buka sesi'}</Button></>}>
      {!allowed && <Notice tone="warn" className="mb-3">Akun Anda belum memiliki izin mengelola sesi kasir. Hubungi owner.</Notice>}
      {res ? <div className="space-y-1 text-sm"><div>Seharusnya di laci: <b>{rupiah(res.expected)}</b></div><div>Selisih: <b className={res.difference === 0 ? 'text-ok' : 'text-danger'}>{rupiah(res.difference)}</b></div></div> : <div className="space-y-3"><Field label={session ? 'Uang tunai di laci (Rp)' : 'Modal awal (Rp)'}><Input type="number" min={0} inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus /></Field>{session && <Field label="Catatan"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>}</div>}
    </Modal>
  )
}

export default function PosPage() {
  const { salonId, branchId, defaultBranchId, branches, can, isManager } = useSalon(); const { run: act, busy } = useRunner(); const [sp] = useSearchParams()
  const branch = branchId === 'all' ? defaultBranchId : branchId
  const svcs = useServices(true); const emps = useEmployees(true)
  const prods = useQuery({ queryKey: ['products', salonId, 'retail'], queryFn: () => run<Product[]>(supabase.from('products').select('*').eq('salon_id', salonId).eq('kind', 'retail').eq('is_active', true).order('name')) })
  const stock = useQuery({ queryKey: ['inventory', salonId, branch], queryFn: () => run<{ product_id: string; quantity: number }[]>(supabase.from('inventory_balances').select('product_id, quantity').eq('branch_id', branch)) })
  const settings = useQuery({ queryKey: ['salon_settings', salonId], queryFn: () => run<{ tax_percent: number }>(supabase.from('salon_settings').select('tax_percent').eq('salon_id', salonId).single()) })
  const cash = useQuery({ queryKey: ['cash-session', salonId, branch], queryFn: async () => (await run<CashSession[]>(supabase.from('cash_sessions').select('id, opened_at, opening_amount').eq('branch_id', branch).is('closed_at', null).limit(1)))[0] ?? null })
  const [cust, setCust] = useState<string | null>(null); const [lines, setLines] = useState<Line[]>([]); const [disc, setDisc] = useState(''); const [tax, setTax] = useState(false); const [pays, setPays] = useState<Pay[]>([]); const [tab, setTab] = useState<'svc' | 'prod'>('svc'); const [term, setTerm] = useState('')
  const [apptId, setApptId] = useState<string | null>(null); const [done, setDone] = useState<string | null>(null); const [cashOpen, setCashOpen] = useState(false)
  const apptParam = sp.get('appointment')
  const appt = useQuery({ queryKey: ['appt-pos', apptParam], enabled: Boolean(apptParam), queryFn: () => run<Appointment>(supabase.from('appointments').select('*, customers(full_name, phone), appointment_items(*)').eq('id', apptParam!).single()) })
  useEffect(() => {
    const a = appt.data; if (!a || apptId === a.id) return
    setApptId(a.id); setCust(a.customer_id)
    setLines((a.appointment_items ?? []).filter((i) => i.status !== 'cancelled').map((i) => ({ key: `a${seq++}`, type: 'service', id: i.service_id, name: i.service_name, price: Number(i.price), qty: 1, discount: 0, employee: i.employee_id ?? '', apptItem: i.id })))
  }, [appt.data, apptId])
  const stockOf = (id: string) => Number(stock.data?.find((s) => s.product_id === id)?.quantity ?? 0)

  const sub = lines.reduce((s, l) => s + l.price * l.qty, 0); const ldisc = lines.reduce((s, l) => s + l.discount, 0); const d = Number(disc) || 0
  const taxPct = Number(settings.data?.tax_percent ?? 0); const taxAmt = tax && taxPct > 0 ? Math.round((sub - ldisc - d) * taxPct / 100) : 0
  const total = Math.max(0, sub - ldisc - d + taxAmt); const paid = pays.reduce((s, p) => s + (Number(p.amount) || 0), 0)
  const items = useMemo(() => {
    const t = term.trim().toLowerCase()
    return tab === 'svc' ? (svcs.data ?? []).filter((s) => !t || s.name.toLowerCase().includes(t)) : (prods.data ?? []).filter((s) => !t || s.name.toLowerCase().includes(t))
  }, [tab, term, svcs.data, prods.data])
  const add = (type: 'service' | 'product', id: string, name: string, price: number) => setLines((ls) => { const ex = type === 'product' ? ls.find((l) => l.type === type && l.id === id) : null; return ex ? ls.map((l) => l === ex ? { ...l, qty: l.qty + 1 } : l) : [...ls, { key: `n${seq++}`, type, id, name, price, qty: 1, discount: 0, employee: '' }] })
  const reset = () => { setLines([]); setPays([]); setDisc(''); setTax(false); setCust(null); setApptId(null) }
  const invalid = !lines.length || d > sub - ldisc || paid > total || lines.some((l) => l.type === 'product' && l.qty > stockOf(l.id))

  async function checkout() {
    const r = await act(() => rpc<string>('pos_checkout', {
      p_salon: salonId, p_branch: branch, p_customer: cust, p_appointment: apptId, p_discount: d, p_apply_tax: tax, p_note: null,
      p_lines: lines.map((l) => l.type === 'service' ? { type: 'service', service_id: l.id, employee_id: l.employee || null, quantity: l.qty, discount: l.discount, appointment_item_id: l.apptItem ?? null } : { type: 'product', product_id: l.id, quantity: l.qty, discount: l.discount }),
      p_payments: pays.filter((p) => Number(p.amount) > 0).map((p) => ({ method: p.method, amount: Number(p.amount), reference: p.reference || null })),
    }), { ok: 'Transaksi tersimpan', invalidate: ['transactions', 'dashboard', 'inventory', 'commissions', 'bookings', 'calendar'] })
    if (r.ok) { setDone(r.data); reset() }
  }
  const needsCash = pays.some((p) => p.method === 'cash') && !cash.data

  return (
    <div>
      <PageHeader title="POS / Kasir" desc={branches.find((b) => b.id === branch)?.name} actions={(isManager || can('manage_cash')) ? <Button variant="outline" onClick={() => setCashOpen(true)}><Wallet className="size-4" />{cash.data ? 'Tutup sesi kasir' : 'Buka sesi kasir'}</Button> : undefined} />
      {branchId === 'all' && branches.length > 1 && <Notice className="mb-3">Transaksi dicatat di cabang utama. Pilih cabang di bagian atas untuk mengganti.</Notice>}
      {!cash.data && <Notice tone="warn" className="mb-3">Belum ada sesi kasir terbuka. Pembayaran non-tunai tetap bisa dicatat; buka sesi kasir untuk mencatat uang tunai.</Notice>}
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <Card>
          <div className="mb-3 flex flex-wrap items-center gap-2"><Tabs value={tab} onChange={setTab} items={[{ id: 'svc', label: 'Layanan' }, { id: 'prod', label: 'Produk' }]} /><div className="relative min-w-40 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" /><Input className="pl-9" placeholder="Cari…" value={term} onChange={(e) => setTerm(e.target.value)} /></div></div>
          <div className="grid max-h-[60vh] gap-2 overflow-auto sm:grid-cols-2 xl:grid-cols-3">
            {items.map((i) => { const isP = tab === 'prod'; const p = i as Product; const out = isP && stockOf(i.id) <= 0
              return <button key={i.id} disabled={out} onClick={() => add(isP ? 'product' : 'service', i.id, i.name, isP ? Number(p.sell_price) : Number((i as { price: number }).price))} className="rounded-lg border border-line p-3 text-left transition-colors hover:border-brand hover:bg-brandsoft disabled:opacity-50"><div className="line-clamp-2 text-sm font-medium">{i.name}</div><div className="mt-1 flex items-center justify-between text-[13px]"><b className="tabular-nums">{rupiah(isP ? p.sell_price : (i as { price: number }).price)}</b>{isP && <span className={out ? 'text-danger' : 'text-muted'}>stok {stockOf(i.id)}</span>}</div></button> })}
            {!items.length && <p className="col-span-full py-6 text-center text-sm text-muted">Tidak ada item.</p>}
          </div>
        </Card>
        <Card className="h-fit">
          <CardHeader title="Keranjang" action={lines.length ? <Button size="sm" variant="ghost" onClick={reset}>Kosongkan</Button> : undefined} />
          {apptId && <Notice className="mb-3">Tagihan dari booking. Harga diambil dari daftar layanan.</Notice>}
          <CustomerPicker value={cust} onChange={(id) => setCust(id)} allowNone />
          <ul className="my-3 divide-y divide-line">
            {lines.map((l) => <li key={l.key} className="space-y-1.5 py-2.5">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0 text-sm font-medium">{l.name}<div className="text-xs font-normal text-muted">{rupiah(l.price)}</div></div>
                <div className="flex items-center gap-1">{!l.apptItem && <><Button size="sm" variant="ghost" aria-label="Kurangi" onClick={() => setLines(lines.map((x) => x === l ? { ...x, qty: Math.max(1, x.qty - 1) } : x))}><Minus className="size-4" /></Button><span className="w-5 text-center text-sm tabular-nums">{l.qty}</span><Button size="sm" variant="ghost" aria-label="Tambah" onClick={() => setLines(lines.map((x) => x === l ? { ...x, qty: x.qty + 1 } : x))}><Plus className="size-4" /></Button></>}<Button size="sm" variant="ghost" aria-label="Hapus" onClick={() => setLines(lines.filter((x) => x !== l))}><Trash2 className="size-4 text-danger" /></Button></div></div>
              <div className="flex gap-2">{l.type === 'service' && <Select aria-label="Therapist" value={l.employee} onChange={(e) => setLines(lines.map((x) => x === l ? { ...x, employee: e.target.value } : x))}><option value="">Tanpa therapist</option>{emps.data?.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</Select>}<Input aria-label="Diskon baris" className="w-28" type="number" min={0} placeholder="Diskon" value={l.discount || ''} onChange={(e) => setLines(lines.map((x) => x === l ? { ...x, discount: Number(e.target.value) || 0 } : x))} /></div>
              {l.type === 'product' && l.qty > stockOf(l.id) && <p className="text-xs text-danger">Stok tidak cukup (tersedia {stockOf(l.id)}).</p>}
            </li>)}
            {!lines.length && <li className="py-6 text-center text-sm text-muted">Pilih layanan atau produk.</li>}
          </ul>
          <div className="space-y-2 border-t border-line pt-3 text-sm">
            <div className="flex items-center justify-between gap-2"><span>Diskon total</span><Input className="w-32" type="number" min={0} value={disc} onChange={(e) => setDisc(e.target.value)} /></div>
            {taxPct > 0 && <Check label={`Terapkan pajak ${taxPct}%`} checked={tax} onChange={(e) => setTax(e.target.checked)} />}
            <div className="flex justify-between"><span className="text-muted">Subtotal</span><span className="tabular-nums">{rupiah(sub - ldisc)}</span></div>
            {taxAmt > 0 && <div className="flex justify-between"><span className="text-muted">Pajak</span><span className="tabular-nums">{rupiah(taxAmt)}</span></div>}
            <div className="flex justify-between text-base font-semibold"><span>Total</span><span className="tabular-nums">{rupiah(total)}</span></div>
          </div>
          <div className="mt-3 space-y-2">
            {pays.map((p, i) => <div key={i} className="flex gap-2"><Select className="w-32" aria-label="Metode" value={p.method} onChange={(e) => setPays(pays.map((x, j) => j === i ? { ...x, method: e.target.value } : x))}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><Input type="number" min={0} aria-label="Jumlah" value={p.amount} onChange={(e) => setPays(pays.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} /><Button size="sm" variant="ghost" aria-label="Hapus pembayaran" onClick={() => setPays(pays.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button></div>)}
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={!lines.length} onClick={() => setPays([...pays, { method: 'cash', amount: String(Math.max(0, total - paid)), reference: '' }])}><Banknote className="size-4" />Tambah pembayaran</Button>{total > 0 && paid < total && pays.length > 0 && <Badge tone="warn">Sisa {rupiah(total - paid)} (pembayaran sebagian)</Badge>}{paid > total && <Badge tone="danger">Melebihi total</Badge>}</div>
          </div>
          {needsCash && <Notice tone="warn" className="mt-3">Buka sesi kasir untuk mencatat pembayaran tunai.</Notice>}
          <Button className="mt-4 w-full" size="lg" loading={busy} disabled={invalid || needsCash} onClick={() => void checkout()}>{paid >= total && total > 0 ? 'Bayar & simpan' : pays.length ? 'Simpan (bayar sebagian)' : 'Simpan sebagai belum dibayar'}</Button>
        </Card>
      </div>
      {done && <ReceiptModal id={done} onClose={() => setDone(null)} />}
      {cashOpen && <CashModal branchId={branch} session={cash.data ?? null} onClose={() => setCashOpen(false)} />}
    </div>
  )
}
