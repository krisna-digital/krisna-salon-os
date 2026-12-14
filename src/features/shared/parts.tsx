import { useState } from 'react'
import { MessageCircle, Search, UserPlus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase, run as sbRun } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { useRunner } from '@/hooks/useRunner'
import { renderTemplate, waLink } from '@/lib/whatsapp'
import { Button, Field, Input, Modal, Notice, Select, Textarea, Check } from '@/components/ui'
import { useCustomerSearch, useResources, useTemplates } from './queries'

export function WhatsAppButton({ phone, code, vars, label = 'WhatsApp', size = 'sm' }: { phone?: string | null; code: string; vars: Record<string, string | number | null | undefined>; label?: string; size?: 'sm' | 'md' }) {
  const t = useTemplates()
  if (!phone) return null
  const body = t.data?.[code] ?? ''
  return (
    <a href={waLink(phone, renderTemplate(body, vars))} target="_blank" rel="noreferrer" aria-label={`Kirim WhatsApp: ${label}`}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-line2 bg-surface px-3 font-medium text-ok transition-colors hover:bg-oksoft ${size === 'sm' ? 'h-8 text-[13px]' : 'h-10 text-sm'}`}>
      <MessageCircle className="size-4" />{label}
    </a>
  )
}

export function CustomerPicker({ value, onChange, label = 'Pelanggan', allowNone }: { value: string | null; onChange: (id: string | null, c?: { full_name: string; phone: string }) => void; label?: string; allowNone?: boolean }) {
  const [term, setTerm] = useState(''); const q = useCustomerSearch(term); const [add, setAdd] = useState(false)
  const rows = q.data ?? []
  return (
    <div className="space-y-2">
      <Field label={label}>
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 size-4 text-faint" /><Input className="pl-9" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Cari nama atau nomor HP…" type="search" /></div>
      </Field>
      <div className="flex gap-2">
        <Select value={value ?? ''} onChange={(e) => { const c = rows.find((r) => r.id === e.target.value); onChange(e.target.value || null, c) }} aria-label="Pilih pelanggan">
          <option value="">{allowNone ? '— Tanpa pelanggan (umum) —' : '— Pilih pelanggan —'}</option>
          {rows.map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.phone}</option>)}
        </Select>
        <Button variant="outline" onClick={() => setAdd(true)} aria-label="Pelanggan baru"><UserPlus className="size-4" /></Button>
      </div>
      <QuickCustomer open={add} onClose={() => setAdd(false)} onCreated={(c) => { onChange(c.id, c); setTerm('') }} />
    </div>
  )
}

export function QuickCustomer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: { id: string; full_name: string; phone: string }) => void }) {
  const { salonId } = useSalon(); const { run, busy } = useRunner(); const qc = useQueryClient()
  const [f, setF] = useState({ full_name: '', phone: '', email: '' })
  return (
    <Modal open={open} onClose={onClose} title="Pelanggan baru" description="Data lengkap dapat dilengkapi di halaman Pelanggan."
      footer={<><Button variant="outline" onClick={onClose}>Batal</Button><Button loading={busy} disabled={f.full_name.trim().length < 2 || f.phone.trim().length < 6} onClick={async () => {
        const r = await run(() => sbRun<{ id: string; full_name: string; phone: string }>(supabase.from('customers').insert({ salon_id: salonId, full_name: f.full_name.trim(), phone: f.phone.trim(), email: f.email.trim() || null }).select('id, full_name, phone').single()), { ok: 'Pelanggan ditambahkan' })
        if (r.ok) { await qc.invalidateQueries({ queryKey: ['customers'] }); onCreated(r.data); setF({ full_name: '', phone: '', email: '' }); onClose() }
      }}>Simpan</Button></>}>
      <div className="space-y-3">
        <Field label="Nama lengkap" required><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <Field label="Nomor HP / WhatsApp" required><Input type="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Email (opsional)"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}

export interface OverrideState { enabled: boolean; kind: 'alternative_facility' | 'overbooking'; reason: string; alt: string }
export const initialOverride: OverrideState = { enabled: false, kind: 'alternative_facility', reason: '', alt: '' }
export const overridePayload = (o: OverrideState) => o.enabled ? { kind: o.kind, reason: o.reason.trim(), alt_resource_id: o.kind === 'alternative_facility' && o.alt ? o.alt : null } : null

/** Capacity override controls — shown only to users with the 'override' permission once a slot is full. */
export function OverridePanel({ value, onChange, message }: { value: OverrideState; onChange: (v: OverrideState) => void; message?: string }) {
  const { can, branchId, branches } = useSalon(); const res = useResources()
  if (!can('override')) return message ? <Notice tone="warn">{message}<div className="mt-1 text-xs opacity-80">Anda tidak memiliki izin override kapasitas. Minta owner/admin yang berwenang.</div></Notice> : null
  const alts = (res.data ?? []).filter((r) => r.kind === 'alternative' && r.is_active && (branchId === 'all' ? true : r.branch_id === branchId))
  return (
    <div className="space-y-3 rounded-lg border border-warn/30 bg-warnsoft p-3">
      {message && <div className="text-[13px] font-medium text-warn">{message}</div>}
      <Check checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} label={<span className="font-medium">Terima pelanggan tambahan (override kapasitas)</span>} />
      {value.enabled && (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {([['alternative_facility', 'Fasilitas alternatif', 'Kursi treatment / area khusus, tidak mengambil bed yang sedang dipakai.'], ['overbooking', 'Overbooking', 'Tambahan pelanggan melebihi kapasitas normal. Therapist tetap diperiksa.']] as const).map(([k, t, d]) => (
              <label key={k} className={`cursor-pointer rounded-lg border p-2.5 text-[13px] ${value.kind === k ? 'border-brand bg-surface' : 'border-line bg-surface/60'}`}>
                <input type="radio" className="mr-2 accent-[var(--brand)]" checked={value.kind === k} onChange={() => onChange({ ...value, kind: k })} /><b>{t}</b><div className="mt-0.5 text-muted">{d}</div></label>))}
          </div>
          {value.kind === 'alternative_facility' && <Field label="Fasilitas alternatif"><Select value={value.alt} onChange={(e) => onChange({ ...value, alt: e.target.value })}><option value="">Pilih otomatis (yang kosong)</option>{alts.map((a) => <option key={a.id} value={a.id}>{a.name}{branches.length > 1 ? ` — ${branches.find((b) => b.id === a.branch_id)?.name}` : ''}</option>)}</Select></Field>}
          <Field label="Alasan override" required hint="Tercatat bersama nama Anda dan waktu persetujuan"><Textarea value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} maxLength={300} /></Field>
        </div>)}
    </div>
  )
}
