# KRISNA SalonOS

Sistem manajemen salon **multi-tenant** (SaaS) oleh **KRISNA DIGITAL**: booking, kalender, program treatment multi-sesi, CRM, komisi, inventaris, POS, keuangan, halaman publik salon, langganan SaaS dan audit log.

- **Frontend**: React + Vite + TypeScript + Tailwind, komponen gaya shadcn/ui, Lucide, React Router (hash routing), TanStack Query, React Hook Form + Zod, Recharts, GSAP, Motion, Lenis
- **Backend**: Supabase (PostgreSQL, Auth, Storage, Edge Functions, RPC, RLS)
- **Hosting**: GitHub Pages — `https://krisna-digital.github.io/krisna-salon-os/`

## Mulai cepat

```bash
npm ci
cp .env.example .env.local        # isi URL + anon key Supabase Anda (JANGAN commit)
npm run dev
```

Tanpa `.env.local`, aplikasi menampilkan layar "Konfigurasi Supabase diperlukan" — itu normal.

| Perintah | Fungsi |
|---|---|
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Tes terhadap PostgreSQL sungguhan (PGlite) + utilitas |
| `npm run build` | Build produksi (base path `/krisna-salon-os/`, `404.html`, `.nojekyll`) |
| `npm run check` | Semua di atas |

## Dokumentasi

- [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md) — setup backend langkah demi langkah
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — GitHub Pages + GitHub Actions
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — panduan per peran
- [docs/DATABASE.md](docs/DATABASE.md) — skema, relasi, fungsi RPC
- [docs/SECURITY.md](docs/SECURITY.md) — model keamanan
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) — OTP SMS & WhatsApp (belum aktif secara bawaan)

## Peran

Platform Owner · Salon Owner · Admin · Kasir · Therapist/Stylist · Customer. Izin ditegakkan di **RLS dan fungsi RPC**, bukan hanya di UI. Platform Owner hanya melihat angka agregat, bukan data pribadi pelanggan.

## Yang perlu dikonfigurasi di luar kode

Edge Functions harus di-deploy dan diberi secret; penyedia OTP SMS dan WhatsApp Business API adalah layanan berbayar pihak ketiga dan **tidak aktif** sampai Anda mengonfigurasinya. Pengiriman WhatsApp di aplikasi memakai tautan `wa.me` yang dikirim manual oleh staf — bukan pengiriman otomatis.

Lisensi: proprietary © KRISNA DIGITAL.
