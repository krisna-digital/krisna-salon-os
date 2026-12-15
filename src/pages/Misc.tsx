import { Link, useRouteError } from 'react-router-dom'
import { Button, LinkButton } from '@/components/ui'
import { reloadFresh } from '@/lib/reload'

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

export function RouteError() {
  const err = useRouteError()
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Terjadi kesalahan tak terduga.'
  const staleBuild = /dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(message)
  return (
    <div className="grid min-h-dvh place-items-center px-4 text-center">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-card">
        <h1 className="text-lg font-semibold">{staleBuild ? 'Aplikasi baru saja diperbarui' : 'Terjadi kesalahan'}</h1>
        <p className="mt-2 text-sm text-muted">{staleBuild ? 'Halaman ini masih memakai berkas versi lama yang sudah diganti saat pembaruan. Muat ulang untuk melanjutkan.' : 'Silakan muat ulang halaman. Bila masalah berlanjut, hubungi admin.'}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button onClick={reloadFresh}>Muat ulang</Button>
          <LinkButton to="/" variant="outline">Beranda</LinkButton>
        </div>
        {!staleBuild && <p className="mt-3 break-words text-xs text-faint">{message}</p>}
      </div>
    </div>
  )
}
