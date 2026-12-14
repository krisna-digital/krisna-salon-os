# Deployment ke GitHub Pages

1. Buat repo `krisna-digital/krisna-salon-os` dan push kode ke `main`.
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions → **Variables**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (nilai publik; bukan service role).
4. Push ke `main`. Workflow `.github/workflows/deploy.yml` menjalankan install → typecheck → lint → test → build → deploy.
5. Situs: `https://krisna-digital.github.io/krisna-salon-os/`.

## Routing & refresh
Aplikasi memakai **hash routing** (`/#/app/...`), sehingga refresh di halaman mana pun tidak menghasilkan 404. `scripts/postbuild.mjs` juga menyalin `index.html` ke `404.html` dan menulis `.nojekyll` sebagai cadangan. Vite `base` = `/krisna-salon-os/` (ubah dengan `VITE_BASE_PATH` bila memakai domain kustom di root).

## Domain kustom
Set `VITE_BASE_PATH=/`, tambahkan domain di Settings → Pages, dan perbarui Site URL/Redirect URLs di Supabase serta secret `ALLOWED_ORIGINS`.
