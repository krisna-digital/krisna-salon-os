import { useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import { run, callFunction, supabase } from '@/lib/supabase'
import { useRunner } from '@/hooks/useRunner'
import { useAuth } from '@/hooks/useAuth'
import { Async, Badge, Button, Card, CardHeader, Field, Input, Notice, PageHeader } from '@/components/ui'
import { errMsg } from '@/lib/errors'
import { CUST_KEYS, useMe } from './data'
import type { Customer } from '@/types/db'

function Form({ me }: { me: Customer }) {
  const { run: act, busy } = useRunner(); const { signOut } = useAuth()
  const [f, setF] = useState({ full_name: me.full_name, phone: me.phone, address: me.address ?? '', preferences: me.preferences ?? '' })
  const [otp, setOtp] = useState<{ sent: boolean; code: string; msg: string | null }>({ sent: false, code: '', msg: null })
  return (
    <div className="grid max-w-3xl gap-4">
      <Card><CardHeader title="Data diri" />
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Nama lengkap"><Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field><Field label="Nomor WhatsApp / HP"><Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field><Field label="Alamat" className="sm:col-span-2"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field><Field label="Preferensi / alergi" className="sm:col-span-2"><Input value={f.preferences} onChange={(e) => setF({ ...f, preferences: e.target.value })} /></Field></div>
        <Button className="mt-3" loading={busy} disabled={f.full_name.trim().length < 2 || f.phone.trim().length < 8} onClick={() => void act(() => run(supabase.from('customers').update({ full_name: f.full_name.trim(), phone: f.phone.trim(), address: f.address || null, preferences: f.preferences || null }).eq('id', me.id)), { ok: 'Profil disimpan', invalidate: CUST_KEYS })}>Simpan</Button></Card>
      <Card><CardHeader title="Verifikasi nomor telepon" action={me.phone_verified_at ? <Badge tone="ok"><BadgeCheck className="mr-1 inline size-3.5" />Terverifikasi</Badge> : <Badge>Belum diverifikasi</Badge>} />
        <p className="text-[13px] text-muted">Verifikasi lewat kode OTP SMS bersifat opsional dan hanya tersedia jika penyedia SMS telah dikonfigurasi oleh KRISNA DIGITAL.</p>
        {otp.msg && <Notice tone="warn" className="mt-3">{otp.msg}</Notice>}
        {!me.phone_verified_at && <div className="mt-3 flex flex-wrap items-end gap-2"><Button variant="outline" loading={busy} onClick={async () => { const r = await act(() => callFunction('phone-otp', { action: 'send', phone: f.phone }), { silent: true }); if (r.ok) setOtp({ sent: true, code: '', msg: 'Kode dikirim. Masukkan kode 6 digit.' }); else setOtp({ ...otp, msg: errMsg(r.error).includes('belum dikonfigurasi') || /501|PROVIDER/.test(errMsg(r.error)) ? 'Pengiriman OTP belum dikonfigurasi di salon/platform ini, sehingga verifikasi belum tersedia.' : errMsg(r.error) }) }}>Kirim kode OTP</Button>
          {otp.sent && <><Input className="w-32" inputMode="numeric" maxLength={6} placeholder="Kode OTP" value={otp.code} onChange={(e) => setOtp({ ...otp, code: e.target.value.replace(/\D/g, '') })} /><Button loading={busy} disabled={otp.code.length !== 6} onClick={() => void act(() => callFunction('phone-otp', { action: 'verify', code: otp.code }), { ok: 'Nomor terverifikasi', invalidate: CUST_KEYS })}>Verifikasi</Button></>}</div>}</Card>
      <div><Button variant="outline" onClick={() => void signOut()}>Keluar</Button></div>
    </div>
  )
}
export default function Profile() { const q = useMe(); return (<div><PageHeader title="Profil" /><Async q={q}>{(me) => me ? <Form me={me} /> : <Notice>Data pelanggan tidak ditemukan.</Notice>}</Async></div>) }
