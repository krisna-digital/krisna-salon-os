import { describe, expect, it } from 'vitest'
import { addDays, dateKey, hhmm, rupiah, zonedToIso } from '../src/lib/format'
import { brandVars } from '../src/lib/brand'
import { fullSlotMessage, parseNext } from '../src/lib/slots'
import { normalizePhone, renderTemplate, waLink } from '../src/lib/whatsapp'

describe('timezone helpers', () => {
  it('converts salon wall-clock time (WITA, UTC+8) to UTC', () => {
    expect(zonedToIso('2026-12-20', '10:00', 'Asia/Makassar')).toBe('2026-12-20T02:00:00.000Z')
    expect(zonedToIso('2026-12-20', '10:00', 'Asia/Jakarta')).toBe('2026-12-20T03:00:00.000Z')
    expect(zonedToIso('2026-12-20', '00:30', 'Asia/Makassar')).toBe('2026-12-19T16:30:00.000Z')
  })
  it('derives the local day key and adds days across month ends', () => {
    expect(dateKey('2026-12-19T16:30:00Z', 'Asia/Makassar')).toBe('2026-12-20')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(hhmm(605)).toBe('10:05')
  })
})
describe('formatting', () => {
  it('formats rupiah', () => { expect(rupiah(150000).replace(/\s/g, ' ')).toMatch(/Rp\s?150\.000/) })
})
describe('brand palette', () => {
  it('picks a readable foreground for light and dark brand colors', () => {
    const fg = (c: string) => (brandVars(c) as Record<string, string>)['--brand-fg']
    expect(fg('#f070ec')).toBe('#111418') // light pink → dark ink
    expect(fg('#0f766e')).toBe('#ffffff') // dark teal → white
  })
})
describe('slots messages', () => {
  it('parses the DB wall-clock detail and renders the full-slot message', () => {
    expect(parseNext('2026-12-20T13:00', 'Asia/Makassar')).toEqual({ day: '2026-12-20', time: '13:00' })
    expect(fullSlotMessage('2026-12-20T13:00', 'Asia/Makassar', '2026-12-20')).toBe('Slot penuh! Seluruh bed sedang digunakan. Slot berikutnya diperkirakan tersedia pukul 13.00.')
    expect(fullSlotMessage(null, 'Asia/Makassar')).toContain('Belum ada slot kosong')
  })
})
describe('WhatsApp (wa.me only)', () => {
  it('normalizes Indonesian numbers and builds a wa.me link', () => {
    expect(normalizePhone('0812-3456-789')).toBe('628123456789')
    expect(normalizePhone('+62 812 3456 789')).toBe('628123456789')
    const url = waLink('08123456789', 'Halo & selamat')
    expect(url.startsWith('https://wa.me/628123456789?text=')).toBe(true)
    expect(url).toContain(encodeURIComponent('Halo & selamat'))
  })
  it('renders template variables', () => { expect(renderTemplate('Halo {nama} di {salon}', { nama: 'Ayu', salon: 'KRISNA' })).toBe('Halo Ayu di KRISNA') })
})
