/** wa.me opens WhatsApp with a prepared message. It is a manual send by the user — NOT an automated delivery system. */
export function normalizePhone(phone: string): string {
  let p = phone.replace(/[^\d+]/g, '')
  if (p.startsWith('+')) p = p.slice(1)
  else if (p.startsWith('0')) p = '62' + p.slice(1)
  else if (p.startsWith('8')) p = '62' + p
  return p
}
export const waLink = (phone: string, message: string) => `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(message)}`
export const renderTemplate = (body: string, vars: Record<string, string | number | null | undefined>) =>
  body.replace(/\{(\w+)\}/g, (_, k: string) => (vars[k] ?? `{${k}}`).toString())

export const DEFAULT_TEMPLATES: Record<string, string> = {
  booking_received: 'Halo {nama}, permintaan booking Anda di {salon} untuk {layanan} pada {tanggal} pukul {jam} telah kami terima dan menunggu konfirmasi. Terima kasih.',
  booking_confirmed: 'Halo {nama}, booking Anda di {salon} telah DIKONFIRMASI: {layanan}, {tanggal} pukul {jam}. Sampai jumpa!',
  reminder: 'Halo {nama}, pengingat treatment di {salon} pada {tanggal} pukul {jam} ({layanan}). Mohon hadir tepat waktu.',
  next_session: 'Halo {nama}, sesi berikutnya program {program} (sesi {sesi}) telah dijadwalkan oleh {salon} pada {tanggal} pukul {jam}. Mohon konfirmasi kehadiran Anda.',
  schedule_changed: 'Halo {nama}, jadwal Anda di {salon} diubah menjadi {tanggal} pukul {jam} ({layanan}). Mohon maaf atas perubahan ini.',
  cancelled: 'Halo {nama}, booking Anda di {salon} untuk {tanggal} pukul {jam} telah dibatalkan. Hubungi kami untuk menjadwalkan ulang.',
  payment: 'Halo {nama}, pembayaran sebesar {total} di {salon} telah kami terima. Terima kasih atas kunjungan Anda.',
}
export const TEMPLATE_LABELS: Record<string, string> = {
  booking_received: 'Booking diterima', booking_confirmed: 'Booking dikonfirmasi', reminder: 'Pengingat treatment',
  next_session: 'Jadwal sesi berikutnya', schedule_changed: 'Perubahan jadwal', cancelled: 'Pembatalan', payment: 'Pembayaran',
}
