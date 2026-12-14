import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Banknote, Printer, RotateCcw } from 'lucide-react'
import { run, rpc, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { useDateRange } from '@/features/shared/range'
import { fmtDateTime, rupiah } from '@/lib/format'
import { downloadCsv } from '@/lib/csv'
import { Async, Badge, Button, DataTable, Field, Input, Modal, PageHeader, Select } from '@/components/ui'
import { ReceiptModal, METHOD, useTxDetail } from './Receipt'
import type { Transaction } from '@/types/db'

const PS: Record<string, { label: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' }> = { paid: { label: 'Lunas', tone: 'ok' }, partial: { label: 'Sebagian', tone: 'warn' }, unpaid: { label: 'Belum dibayar', tone: 'danger' }, refunded: { label: 'Refund', tone: 'neutral' }, void: { label: 'Batal', tone: 'neutral' } }

function TxModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { tz, isManager, can } = useSalon(); const { run: act, busy } = useRunner(); const q = useTxDetail(id)
  const [mode, setMode] = useState<'pay' | 'refund' | null>(null); const [method, setMethod] = useState('cash'); const [amt, setAmt] = useState(''); const [reason, setReason] = useState(''); const [rcpt, setRcpt] = useState(false)
  return (
    <Modal open onClose={onClose} wide title="Detail transaksi" footer={<Button variant="outline" onClick={() => setRcpt(true)}><Printer className="size-4" />Struk</Button>}>
      <Async q={q}>{({ tx, items, pays, refunds }) => {
        const due = tx.total - tx.paid_amount; const refundable = tx.paid_amount - tx.refunded_amount; const canRefund = (isManager || can('refund')) && refundable > 0 && !['void', 'refunded'].includes(tx.payment_status)
        return <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="font-semibold">{tx.number}</div><div className="text-[13px] text-muted">{fmtDateTime(tx.created_at, tz)} · {tx.customers?.full_name ?? 'Tanpa pelanggan'}</div></div><Badge tone={PS[tx.payment_status]?.tone}>{PS[tx.payment_status]?.label}</Badge></div>
          <ul className="divide-y divide-line rounded-lg border border-line">{items.map((i) => <li key={i.id} className="flex justify-between gap-2 px-3 py-2 text-sm"><span>{i.name} <span className="text-muted">× {Number(i.quantity)}</span></span><b className="tabular-nums">{rupiah(i.line_total)}</b></li>)}</ul>
          <dl className="grid grid-cols-2 gap-1 text-sm"><dt className="text-muted">Subtotal</dt><dd className="text-right tabular-nums">{rupiah(tx.subtotal)}</dd><dt className="text-muted">Diskon</dt><dd className="text-right tabular-nums">{rupiah(tx.discount)}</dd><dt className="text-muted">Pajak</dt><dd className="text-right tabular-nums">{rupiah(tx.tax)}</dd><dt className="font-semibold">Total</dt><dd className="text-right font-semibold tabular-nums">{rupiah(tx.total)}</dd><dt className="text-muted">Dibayar</dt><dd className="text-right tabular-nums">{rupiah(tx.paid_amount)}</dd>{tx.refunded_amount > 0 && <><dt className="text-muted">Refund</dt><dd className="text-right tabular-nums">{rupiah(tx.refunded_amount)}</dd></>}{due > 0 && !['void', 'refunded'].includes(tx.payment_status) && <><dt className="font-medium text-danger">Sisa tagihan</dt><dd className="text-right font-semibold tabular-nums text-danger">{rupiah(due)}</dd></>}</dl>
          {(pays.length > 0 || refunds.length > 0) && <div><div className="mb-1 text-[13px] font-medium">Pembayaran</div><ul className="space-y-1 text-[13px] text-muted">{pays.map((p) => <li key={p.id}>{fmtDateTime(p.paid_at, tz)} · {METHOD[p.method]} · {rupiah(p.amount)}</li>)}{refunds.map((r) => <li key={r.id} className="text-danger">{fmtDateTime(r.refunded_at, tz)} · Refund {rupiah(r.amount)} — {r.reason}</li>)}</ul></div>}
          {mode === null && <div className="flex flex-wrap gap-2">{due > 0 && !['void', 'refunded'].includes(tx.payment_status) && <Button onClick={() => { setMode('pay'); setAmt(String(due)) }}><Banknote className="size-4" />Tambah pembayaran</Button>}{canRefund && <Button variant="outline" onClick={() => { setMode('refund'); setAmt(String(refundable)) }}><RotateCcw className="size-4" />Refund</Button>}</div>}
          {mode && <div className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2"><Field label="Metode"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Jumlah (Rp)"><Input type="number" min={1} max={mode === 'pay' ? due : refundable} value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
            {mode === 'refund' && <Field label="Alasan refund" required className="sm:col-span-2"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
            <div className="flex gap-2 sm:col-span-2"><Button variant="outline" onClick={() => setMode(null)}>Batal</Button><Button loading={busy} disabled={!Number(amt) || (mode === 'refund' && reason.trim().length < 3)} onClick={async () => {
              const r = await act(() => mode === 'pay' ? rpc('pos_add_payment', { p_transaction: id, p_payments: [{ method, amount: Number(amt) }] }) : rpc('pos_refund', { p_transaction: id, p_amount: Number(amt), p_reason: reason.trim(), p_method: method }), { ok: mode === 'pay' ? 'Pembayaran dicatat' : 'Refund diproses', invalidate: ['transactions', 'tx', 'dashboard', 'commissions'] })
              if (r.ok) setMode(null)
            }}>{mode === 'pay' ? 'Simpan pembayaran' : 'Proses refund'}</Button></div></div>}
        </div>
      }}</Async>
      {rcpt && <ReceiptModal id={id} onClose={() => setRcpt(false)} />}
    </Modal>
  )
}

export default function TransactionsPage() {
  const { salonId, branchId, tz } = useSalon(); const { start, end, controls } = useDateRange(30); const [status, setStatus] = useState('all'); const [sel, setSel] = useState<string | null>(null)
  const q = useQuery({
    queryKey: ['transactions', salonId, branchId, start, end, status],
    queryFn: () => { let b = supabase.from('transactions').select('*, customers(full_name, phone)').eq('salon_id', salonId).gte('created_at', start).lt('created_at', end).order('created_at', { ascending: false }).limit(500); if (branchId !== 'all') b = b.eq('branch_id', branchId); if (status !== 'all') b = b.eq('payment_status', status); return run<Transaction[]>(b) },
  })
  return (
    <div>
      <PageHeader title="Transaksi" desc="Riwayat penjualan, pembayaran dan refund" actions={<Button variant="outline" disabled={!q.data?.length} onClick={() => downloadCsv('transaksi.csv', [['Nomor', 'Waktu', 'Pelanggan', 'Total', 'Dibayar', 'Refund', 'Status'], ...(q.data ?? []).map((t) => [t.number, fmtDateTime(t.created_at, tz), t.customers?.full_name ?? '', t.total, t.paid_amount, t.refunded_amount, t.payment_status])])}>Ekspor CSV</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">{controls}<Select className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">Semua status</option>{Object.entries(PS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
      <Async q={q} empty={(r) => !r.length}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} onRow={(r) => setSel(r.id)} cols={[
        { key: 'n', header: 'Nomor', primary: true, cell: (r) => <b>{r.number}</b> }, { key: 't', header: 'Waktu', cell: (r) => fmtDateTime(r.created_at, tz) }, { key: 'c', header: 'Pelanggan', cell: (r) => r.customers?.full_name ?? '—' },
        { key: 'a', header: 'Total', cell: (r) => <b className="tabular-nums">{rupiah(r.total)}</b> }, { key: 's', header: 'Status', cell: (r) => <Badge tone={PS[r.payment_status]?.tone}>{PS[r.payment_status]?.label}</Badge> },
      ]} />}</Async>
      {sel && <TxModal id={sel} onClose={() => setSel(null)} />}
    </div>
  )
}
