import { Link } from 'react-router-dom'
import { LinkButton } from '@/components/ui'

export function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div><div className="text-5xl font-semibold text-brand">404</div><p className="mt-2 text-muted">Halaman tidak ditemukan.</p><LinkButton to="/" className="mt-5">Kembali ke beranda</LinkButton></div>
    </div>
  )
}
export function SetupNeeded() {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-card">
        <h1 className="text-lg font-semibold">Konfigurasi Supabase diperlukan</h1>
        <p className="mt-2 text-sm text-muted">Aplikasi belum terhubung ke backend. Isi <code className="rounded bg-surface2 px-1">VITE_SUPABASE_URL</code> dan <code className="rounded bg-surface2 px-1">VITE_SUPABASE_ANON_KEY</code> (lihat <code className="rounded bg-surface2 px-1">.env.example</code>), lalu jalankan ulang.</p>
        <p className="mt-2 text-sm text-muted">Panduan lengkap: <code className="rounded bg-surface2 px-1">docs/SUPABASE_SETUP.md</code>. Untuk GitHub Pages, isi variabel repository <em>VITE_SUPABASE_URL</em> dan <em>VITE_SUPABASE_ANON_KEY</em> (Settings → Secrets and variables → Actions → Variables).</p>
        <Link to="/" className="mt-4 inline-block text-sm text-brand">Muat ulang</Link>
      </div>
    </div>
  )
}
