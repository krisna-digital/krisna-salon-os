import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { DEFAULT_TEMPLATES, TEMPLATE_LABELS } from '@/lib/whatsapp'
import { Async, Button, Card, CardHeader, Field, Input, Notice, PageHeader, Textarea } from '@/components/ui'

const NAMES = TEMPLATE_LABELS

export default function SettingsPage() {
  const { salonId, isOwner, salon } = useSalon(); const { run: act, busy } = useRunner()
  const q = useQuery({ queryKey: ['salon_settings', salonId, 'full'], queryFn: () => run<{ tax_percent: number; receipt_footer: string | null; wa_templates: Record<string, string> }>(supabase.from('salon_settings').select('tax_percent, receipt_footer, wa_templates').eq('salon_id', salonId).single()) })
  const [tax, setTax] = useState<string | null>(null); const [foot, setFoot] = useState<string | null>(null); const [wa, setWa] = useState<Record<string, string>>({})
  return (
    <div>
      <PageHeader title="Pengaturan" desc={salon.name} />
      {!isOwner && <Notice tone="warn" className="mb-3">Admin dapat melihat pengaturan; perubahan memerlukan izin database sesuai peran.</Notice>}
      <Async q={q}>{(s) => <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Kasir" />
          <div className="space-y-3"><Field label="Pajak (%)" hint="Opsional, diterapkan per transaksi jika dicentang di kasir"><Input type="number" min={0} max={100} step="0.01" value={tax ?? s.tax_percent} onChange={(e) => setTax(e.target.value)} /></Field>
            <Field label="Teks kaki struk"><Input value={foot ?? s.receipt_footer ?? ''} onChange={(e) => setFoot(e.target.value)} maxLength={200} /></Field>
            <Button loading={busy} onClick={() => void act(() => run(supabase.from('salon_settings').update({ tax_percent: Number(tax ?? s.tax_percent), receipt_footer: foot ?? s.receipt_footer }).eq('salon_id', salonId)), { ok: 'Pengaturan kasir disimpan', invalidate: ['salon_settings'] })}>Simpan</Button></div></Card>
        <Card><CardHeader title="Template WhatsApp" desc="Pesan dibuka lewat tautan wa.me dan dikirim manual oleh staf — bukan pengiriman otomatis. Variabel: {nama} {salon} {layanan} {tanggal} {jam} {program} {sesi} {total}" />
          <div className="space-y-3">{Object.keys(NAMES).map((k) => <Field key={k} label={NAMES[k]}><Textarea rows={3} value={wa[k] ?? s.wa_templates[k] ?? DEFAULT_TEMPLATES[k] ?? ''} onChange={(e) => setWa({ ...wa, [k]: e.target.value })} maxLength={600} /></Field>)}
            <div className="flex gap-2"><Button loading={busy} onClick={() => void act(() => run(supabase.from('salon_settings').update({ wa_templates: { ...s.wa_templates, ...wa } }).eq('salon_id', salonId)), { ok: 'Template disimpan', invalidate: ['templates', 'salon_settings'] })}>Simpan template</Button><Button variant="ghost" onClick={() => setWa(Object.fromEntries(Object.keys(NAMES).map((k) => [k, DEFAULT_TEMPLATES[k] ?? ''])))}>Kembalikan bawaan</Button></div></div></Card>
      </div>}</Async>
    </div>
  )
}
