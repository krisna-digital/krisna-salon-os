import { Card, CardHeader, Notice, PageHeader } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { isConfigured } from '@/lib/supabase'

export default function PlatformSettings() {
  const { user } = useAuth()
  return (
    <div className="max-w-2xl"><PageHeader title="Pengaturan Platform" />
      <Card><CardHeader title="Akun" /><p className="text-sm">Masuk sebagai <b>{user?.email}</b></p></Card>
      <Card className="mt-4"><CardHeader title="Status konfigurasi" /><ul className="space-y-1 text-sm"><li>Supabase (frontend): {isConfigured ? 'terkonfigurasi' : 'belum dikonfigurasi'}</li><li>Edge Function <code>create-staff</code> / <code>platform-create-salon</code>: perlu di-deploy (docs/SUPABASE_SETUP.md)</li><li>Pengiriman OTP SMS dan WhatsApp Business API: tidak aktif sampai penyedia dikonfigurasi (docs/INTEGRATIONS.md)</li></ul></Card>
      <Notice className="mt-4">Kunci rahasia (service role) hanya disimpan sebagai secret Edge Function di Supabase dan tidak pernah ada di aplikasi web ini.</Notice></div>
  )
}
