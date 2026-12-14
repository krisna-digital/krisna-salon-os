import { useQuery } from '@tanstack/react-query'
import { run, supabase } from '@/lib/supabase'
import { useSalon } from '@/hooks/useSalon'
import { DEFAULT_TEMPLATES } from '@/lib/whatsapp'
import type { Customer, Employee, Resource, Service, Category } from '@/types/db'

export function useEmployees(onlyBookable = false) {
  const { salonId } = useSalon()
  return useQuery({
    queryKey: ['employees', salonId, onlyBookable],
    queryFn: () => run<Employee[]>(supabase.from('employees').select('*').eq('salon_id', salonId).order('full_name').match(onlyBookable ? { is_bookable: true, is_active: true } : {})),
  })
}
export function useServices(activeOnly = false) {
  const { salonId } = useSalon()
  return useQuery({
    queryKey: ['services', salonId, activeOnly],
    queryFn: () => run<Service[]>(supabase.from('services').select('*').eq('salon_id', salonId).order('name').match(activeOnly ? { is_active: true } : {})),
  })
}
export function useCategories() {
  const { salonId } = useSalon()
  return useQuery({ queryKey: ['categories', salonId], queryFn: () => run<Category[]>(supabase.from('service_categories').select('*').eq('salon_id', salonId).order('sort_order').order('name')) })
}
export function useResources() {
  const { salonId } = useSalon()
  return useQuery({ queryKey: ['resources', salonId], queryFn: () => run<Resource[]>(supabase.from('salon_resources').select('*').eq('salon_id', salonId).order('name')) })
}
/** employee_id → service ids they can perform */
export function useSkills() {
  const { salonId } = useSalon()
  return useQuery({
    queryKey: ['skills', salonId],
    queryFn: async () => {
      const rows = await run<{ employee_id: string; service_id: string }[]>(supabase.from('employee_services').select('employee_id, service_id').eq('salon_id', salonId))
      const bySvc: Record<string, string[]> = {}; const byEmp: Record<string, string[]> = {}
      for (const r of rows) { (bySvc[r.service_id] ??= []).push(r.employee_id); (byEmp[r.employee_id] ??= []).push(r.service_id) }
      return { bySvc, byEmp }
    },
  })
}
export function useCustomerSearch(term: string) {
  const { salonId } = useSalon()
  return useQuery({
    queryKey: ['customers', salonId, 'search', term], placeholderData: (p) => p,
    queryFn: () => {
      let q = supabase.from('customers').select('id, full_name, phone, user_id, email, is_active').eq('salon_id', salonId).order('full_name').limit(30)
      const t = term.trim().replace(/[%,()]/g, '')
      if (t) q = q.or(`full_name.ilike.%${t}%,phone.ilike.%${t}%`)
      return run<Pick<Customer, 'id' | 'full_name' | 'phone' | 'user_id' | 'email' | 'is_active'>[]>(q)
    },
  })
}
export function useTemplates() {
  const { salonId } = useSalon()
  return useQuery({
    queryKey: ['templates', salonId], staleTime: 60_000,
    queryFn: async () => {
      const rows = await run<{ salon_id: string | null; code: string; body: string }[]>(supabase.from('notification_templates').select('salon_id, code, body').eq('channel', 'whatsapp'))
      const out: Record<string, string> = { ...DEFAULT_TEMPLATES }
      for (const r of rows.filter((x) => !x.salon_id)) out[r.code] = r.body
      for (const r of rows.filter((x) => x.salon_id === salonId)) out[r.code] = r.body
      return out
    },
  })
}
