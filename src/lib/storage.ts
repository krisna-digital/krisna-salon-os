import { supabase } from './supabase'
import { toAppError } from './errors'

export const publicUrl = (path?: string | null) => path ? supabase.storage.from('salon-public').getPublicUrl(path).data.publicUrl : null

export async function uploadPublic(salonId: string, file: File, folder = 'misc'): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran file maksimal 5 MB')
  const ext = (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
  const path = `${salonId}/${folder}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('salon-public').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type })
  if (error) throw toAppError(error)
  return path
}
export async function uploadPrivate(salonId: string, customerId: string, file: File): Promise<string> {
  if (file.size > 8 * 1024 * 1024) throw new Error('Ukuran file maksimal 8 MB')
  const ext = (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
  const path = `${salonId}/${customerId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('customer-private').upload(path, file, { upsert: false, contentType: file.type })
  if (error) throw toAppError(error)
  return path
}
export async function signedUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('customer-private').createSignedUrl(path, 600)
  return data?.signedUrl ?? null
}
