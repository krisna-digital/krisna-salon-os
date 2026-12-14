import { Printer } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { fmtDateTime, rupiah } from '@/lib/format'
import { Async, Button, Modal } from '@/components/ui'
import type { Transaction } from '@/types/db'

export interface TxItem { id: string; name: string; quantity: number; unit_price: number; discount: number; line_total: number; item_type: string; employee_id: string | null }
export interface TxPay { id: string; method: string; amount: number; paid_at: string; reference: string | null }
export interface TxRefund { id: string; amount: number; reason: string; refunded_at: string; method: string }
export const METHOD: Record<string, string> = { cash: 'Tunai', bank_transfer: 'Transfer', qris: 'QRIS', other: 'Lainnya' }

export function useTxDetail(id: string | null) {
  return useQuery({
    queryKey: ['tx', id], enabled: Boolean(id),
    queryFn: async () => {
      const [tx, items, pays, refunds] = await Promise.all([
        run<Transaction>(supabase.from('transactions').select('*, customers(full_name, phone)').eq('id', id!).single()),
        run<TxItem[]>(supabase.from('transaction_items').select('*').eq('transaction_id', id!).order('created_at')),
        run<TxPay[]>(supabase.from('payments').select('*').eq('transaction_id', id!).order('paid_at')),
        run<TxRefund[]>(supabase.from('refunds').select('*').eq('transaction_id', id!).order('refunded_at')),
      ])
      return { tx, items, pays, refunds }
    },
  })
}

export function ReceiptModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { salon, tz, branches } = useSalon(); const q = useTxDetail(id)
  const settings = useQuery({ queryKey: ['salon_settings', salon.id], queryFn: () => run<{ receipt_footer: string | null }>(supabase.from('salon_settings').select('receipt_footer').eq('salon_id', salon.id).single()) })
  return (
    <Modal open onClose={onClose} title="Struk" footer={<><Button variant="outline" onClick={onClose}>Tutup</Button><Button onClick={() => window.print()}><Printer className="size-4" />Cetak</Button></>}>
      <Async q={q}>{({ tx, items, pays, refunds }) => (
        <div id="receipt-print" className="mx-auto max-w-[320px] rounded-lg border border-dashed border-line2 bg-white p-4 text-[12px] text-black">
          <div className="text-center"><div className="text-sm font-bold">{salon.name}</div><div>{branches.find((b) => b.id === tx.branch_id)?.name}</div>{salon.address && <div>{salon.address}</div>}</div>
          <hr className="my-2 border-dashed border-black/40" />
          <div className="flex justify-between"><span>{tx.number}</span><span>{fmtDateTime(tx.created_at, tz)}</span></div>
          {tx.customers && <div>Pelanggan: {tx.customers.full_name}</div>}
          <hr className="my-2 border-dashed border-black/40" />
          {items.map((i) => <div key={i.id} className="mb-1"><div>{i.name}</div><div className="flex justify-between"><span>{Number(i.quantity)} × {rupiah(i.unit_price)}{i.discount > 0 ? ` − ${rupiah(i.discount)}` : ''}</span><span>{rupiah(i.line_total)}</span></div></div>)}
          <hr className="my-2 border-dashed border-black/40" />
          <div className="flex justify-between"><span>Subtotal</span><span>{rupiah(tx.subtotal)}</span></div>
          {tx.discount > 0 && <div className="flex justify-between"><span>Diskon</span><span>−{rupiah(tx.discount)}</span></div>}
          {tx.tax > 0 && <div className="flex justify-between"><span>Pajak</span><span>{rupiah(tx.tax)}</span></div>}
          <div className="flex justify-between text-sm font-bold"><span>TOTAL</span><span>{rupiah(tx.total)}</span></div>
          {pays.map((p) => <div key={p.id} className="flex justify-between"><span>{METHOD[p.method]}</span><span>{rupiah(p.amount)}</span></div>)}
          {refunds.map((r) => <div key={r.id} className="flex justify-between"><span>Refund</span><span>−{rupiah(r.amount)}</span></div>)}
          {tx.total - tx.paid_amount > 0 && <div className="flex justify-between font-bold"><span>Sisa tagihan</span><span>{rupiah(tx.total - tx.paid_amount)}</span></div>}
          <div className="mt-2 text-center">{settings.data?.receipt_footer || 'Terima kasih atas kunjungan Anda'}</div>
        </div>)}</Async>
    </Modal>
  )
}
