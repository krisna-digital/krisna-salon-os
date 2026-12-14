# Keamanan

## Rahasia
- Frontend hanya memakai **URL Supabase** dan **anon/publishable key**. `SUPABASE_SERVICE_ROLE_KEY` hanya dibaca oleh Edge Functions dari environment Supabase dan **tidak pernah** ada di kode frontend, repo, ZIP, atau GitHub Variables.
- Tidak ada kredensial, password, atau akun produksi yang di-hardcode. Data demo ditandai `is_demo = true` dan pengguna demo tidak memiliki password yang dapat dipakai.
- `.env.local` tidak disertakan dan di-ignore oleh git. Kredensial infrastruktur tidak pernah diberikan kepada owner salon.

## Isolasi tenant & peran
- RLS aktif di setiap tabel (deny by default). Akses ditentukan oleh fungsi `SECURITY DEFINER` (`is_member`, `is_staff`, `is_manager`, `is_owner`, `is_frontdesk`, `has_perm`, …) dengan `search_path` tetap, yang membaca `auth.uid()` — bukan `salon_id`/peran kiriman klien.
- Pelanggan hanya melihat barisnya sendiri; therapist hanya melihat pelanggan/booking/program yang ditugaskan dan **tidak** dapat membaca data keuangan.
- **Platform owner tidak otomatis melihat data pribadi pelanggan**: ia hanya memanggil RPC agregat (`platform_salon_overview`, `platform_stats`) dan membaca audit `platform.%`.
- Salon yang dinonaktifkan kehilangan akses (`has_role`/`is_member` memeriksa `salons.is_active`) tetapi datanya tetap tersimpan.

## Fungsi SECURITY DEFINER
Setiap fungsi: `set search_path` tetap, memvalidasi pemanggil (`auth.uid()`), memeriksa izin, `EXECUTE` dicabut dari `public` lalu diberikan hanya ke peran yang perlu. Fungsi `provision_staff` hanya untuk `service_role`.

## Halaman publik
Tidak membaca tabel langsung: hanya RPC `get_public_salon`, `get_public_slots`, `check_public_slot` yang mengembalikan data yang sengaja dibuka (profil, layanan aktif, slot) tanpa data pelanggan.

## Storage
`salon-public` (publik; tulis hanya manajer salon terkait, path `<salon_id>/…`) dan `customer-private` (privat, `<salon_id>/<customer_id>/…`; hanya staf berwenang salon itu dan pelanggan bersangkutan; URL bertanda tangan berumur pendek).

## Integritas data
Harga selalu dihitung di database; double-booking dicegah exclusion constraint; override kapasitas dan perubahan penting ditulis ke `audit_logs`; batas paket (cabang/karyawan/pelanggan) ditegakkan trigger.

## Batasan yang diketahui
- Verifikasi di sini dilakukan pada PostgreSQL nyata (PGlite) dengan stub `auth`/`storage`; perilaku Supabase hosted (Auth email, Storage policy, Edge Function di Deno) belum diuji end-to-end dan harus diperiksa pada proyek Anda sendiri (lihat checklist di README/laporan).
- OTP SMS dan WhatsApp Business API tidak aktif sampai dikonfigurasi.
- Lakukan review keamanan independen sebelum dipakai untuk data pelanggan sungguhan.
