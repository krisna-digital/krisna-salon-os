export class AppError extends Error {
  code: string
  detail?: string
  constructor(code: string, message: string, detail?: string) { super(message); this.code = code; this.detail = detail }
}

const FRIENDLY: Record<string, string> = {
  SLOT_FULL: 'Slot penuh! Seluruh bed sedang digunakan.',
  OUTSIDE_HOURS: 'Waktu yang dipilih berada di luar jam operasional.',
  STAFF_UNAVAILABLE: 'Tidak ada karyawan yang tersedia atau sesuai keahlian pada waktu tersebut.',
  NOT_QUALIFIED: 'Karyawan tidak memiliki keahlian untuk layanan ini.',
  BED_UNAVAILABLE: 'Bed yang dipilih sedang digunakan.',
  ALTERNATIVE_UNAVAILABLE: 'Tidak ada fasilitas alternatif yang kosong.',
  CONFLICT: 'Jadwal bentrok dengan booking lain. Silakan pilih waktu lain.',
  FORBIDDEN: 'Anda tidak memiliki izin untuk tindakan ini.',
  OVERRIDE_REASON_REQUIRED: 'Alasan override wajib diisi.',
  INSUFFICIENT_STOCK: 'Stok produk tidak mencukupi.',
  PLAN_LIMIT_REACHED: 'Batas paket langganan tercapai.',
  SUBSCRIPTION_EXPIRED: 'Langganan salon tidak aktif. Hubungi KRISNA DIGITAL.',
  FEATURE_NOT_IN_PLAN: 'Fitur ini tidak termasuk dalam paket langganan salon.',
  AUTH_REQUIRED: 'Silakan masuk terlebih dahulu.',
  NOT_REGISTERED: 'Daftar sebagai pelanggan salon ini terlebih dahulu.',
  PHONE_ALREADY_REGISTERED: 'Nomor HP sudah terdaftar di salon ini. Hubungi salon untuk menautkan akun Anda.',
  OVERPAYMENT: 'Pembayaran melebihi total tagihan.',
  EMPTY_CART: 'Keranjang masih kosong.',
  PROVIDER_NOT_CONFIGURED: 'Layanan pengiriman belum dikonfigurasi oleh KRISNA DIGITAL.',
}

export function toAppError(e: { message: string; details?: string | null; code?: string }): AppError {
  const msg = e.message ?? 'Terjadi kesalahan'
  const m = /^([A-Z][A-Z0-9_]+)(?::\s*(.*))?$/s.exec(msg.trim())
  if (m) {
    const code = m[1]
    const text = FRIENDLY[code] ?? (m[2] ? capitalize(m[2]) : code)
    return new AppError(code, FRIENDLY[code] && m[2] && code !== 'SLOT_FULL' && !FRIENDLY[code].includes(m[2]) ? `${FRIENDLY[code]}` : text, e.details ?? undefined)
  }
  if (/row-level security|permission denied/i.test(msg)) return new AppError('FORBIDDEN', FRIENDLY.FORBIDDEN)
  if (/duplicate key|unique constraint/i.test(msg)) return new AppError('DUPLICATE', 'Data sudah ada (duplikat).')
  if (/violates foreign key/i.test(msg)) return new AppError('REFERENCE', 'Data masih terhubung dengan data lain.')
  if (/Invalid login credentials/i.test(msg)) return new AppError('BAD_LOGIN', 'Email atau kata sandi salah.')
  if (/Failed to fetch|NetworkError/i.test(msg)) return new AppError('NETWORK', 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.')
  return new AppError(e.code ?? 'ERROR', msg)
}
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : 'Terjadi kesalahan')
