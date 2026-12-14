# Setup Supabase

Satu proyek Supabase dipakai bersama semua salon; isolasi tenant memakai `salon_id` + RLS.

## 1. Buat proyek
Buat proyek di supabase.com. Catat **Project URL** dan **anon/publishable key** (Settings → API). *Service role key tidak boleh masuk frontend, repo, atau GitHub Variables.*

## 2. Jalankan migrasi (berurutan)
Dengan Supabase CLI: `supabase link --project-ref <ref>` lalu `supabase db push`.
Tanpa CLI: buka SQL Editor dan jalankan berurutan isi `supabase/migrations/*.sql` (000001 → 000006).
Ekstensi yang dibutuhkan (`btree_gist`, `pgcrypto`) dibuat oleh migrasi.

## 3. Auth
Authentication → URL Configuration:
- **Site URL**: `https://krisna-digital.github.io/krisna-salon-os/`
- **Redirect URLs**: tambahkan URL yang sama dan `http://localhost:5173/`
Aktifkan Email provider. Atur SMTP sendiri untuk produksi (SMTP bawaan Supabase dibatasi).

## 4. Edge Functions
```bash
supabase functions deploy create-staff
supabase functions deploy platform-create-salon
supabase functions deploy phone-otp
supabase functions deploy send-notification
supabase secrets set SITE_URL=https://krisna-digital.github.io/krisna-salon-os/ \
  ALLOWED_ORIGINS=https://krisna-digital.github.io
```
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` disediakan otomatis oleh platform Edge Functions; jangan diset di tempat lain.
`phone-otp` dan `send-notification` mengembalikan `501 PROVIDER_NOT_CONFIGURED` sampai provider diatur (lihat INTEGRATIONS.md).

## 5. Platform owner pertama
Daftar/buat akun Anda sendiri (Authentication → Users), lalu edit email di `supabase/setup_platform_owner.sql` dan jalankan sekali di SQL Editor.

## 6. Data demo (opsional)
`supabase/seed.sql` membuat satu salon `salon-demo` dengan `is_demo = true` dan 7 pengguna demo **tanpa password**. Atur password dari Dashboard → Authentication → Users bila ingin login. Jangan jalankan di proyek produksi yang ingin bersih dari data contoh.

## 7. Storage
Bucket `salon-public` (publik, logo/foto layanan) dan `customer-private` (foto sebelum/sesudah) dibuat oleh migrasi 000006 beserta policy per-tenant (`<salon_id>/...`).

## 8. Frontend
Isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` di `.env.local` (lokal) atau GitHub → Settings → Secrets and variables → Actions → **Variables** (deploy).

## Verifikasi
Login sebagai owner salon demo, buka Dashboard, lalu coba booking dari halaman publik `#/s/salon-demo`.
