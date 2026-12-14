# Integrasi pihak ketiga (belum aktif)

Semua integrasi di bawah ini adalah **layanan berbayar eksternal**. Kode menyediakan struktur; **tidak ada yang diklaim berfungsi sebelum Anda mengonfigurasi dan mengujinya sendiri.**

## WhatsApp
- **Bawaan (aktif)**: tombol "WhatsApp" membuka tautan `https://wa.me/<nomor>?text=<pesan>` dari template salon. Staf menekan kirim sendiri. Ini **bukan** pengiriman otomatis.
- **WhatsApp Business API (tidak aktif)**: Edge Function `send-notification` hanya mengirim bila `WA_PROVIDER_URL` dan `WA_PROVIDER_TOKEN` diset; kalau tidak, ia mengembalikan 501. Anda perlu akun penyedia resmi, template pesan yang disetujui, dan penyesuaian adaptor sesuai API penyedia.

## OTP SMS (verifikasi nomor pelanggan)
- Fungsi `phone-otp` (action `send`/`verify`): kode 6 digit disimpan ter-hash (SHA-256 + salt), kedaluwarsa 10 menit, maksimal 5 percobaan, rate limit 1/menit.
- Pengiriman SMS memerlukan `OTP_PROVIDER=custom-webhook` + `OTP_WEBHOOK_URL` (+ `OTP_WEBHOOK_TOKEN`) atau adaptor provider yang Anda tambahkan di `deliver()`. Tanpa itu, UI menampilkan pesan jujur bahwa verifikasi belum tersedia.
- Verifikasi nomor bersifat opsional; booking dan akun tetap berfungsi tanpanya.
